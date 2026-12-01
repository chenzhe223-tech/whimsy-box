from __future__ import annotations

import asyncio
from urllib.parse import quote

import feedparser
import httpx

from app.collectors.base import DEFAULT_HEADERS, clean_html, make_item_hash, utc_now_iso
from app.core.config import settings
from app.db.database import Database, db
from app.models.deep import LiveProviderStatus, LiveSearchResponse
from app.models.item import RawItemCreate


async def _search_bing_news_rss(
    client: httpx.AsyncClient,
    query: str,
    limit: int = 15,
) -> list[RawItemCreate]:
    url = f"https://www.bing.com/news/search?q={quote(query)}&format=rss&mkt=zh-CN"
    resp = await client.get(url)
    resp.raise_for_status()
    parsed = feedparser.parse(resp.text)
    now = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, entry in enumerate(parsed.entries[:limit], start=1):
        title = (entry.get("title") or "").strip()
        if not title:
            continue
        link = (entry.get("link") or "").strip()
        summary = clean_html(entry.get("summary") or entry.get("description") or "")
        items.append(
            RawItemCreate(
                item_hash=make_item_hash("live_news", title, link),
                source_id="live_bing_news",
                platform="live_news",
                category="联网实时新闻",
                title=title,
                summary=summary,
                url=link,
                author=(entry.get("source", {}).get("title") or "Bing News").strip()
                if isinstance(entry.get("source"), dict)
                else "Bing News",
                rank=idx,
                hot_score=round(max(40.0, 82.0 - idx * 2.0), 2),
                metrics={"query": query},
                fetched_at=now,
            )
        )
    return items


async def _search_tavily(
    client: httpx.AsyncClient,
    query: str,
    limit: int = 10,
) -> list[RawItemCreate]:
    if not settings.tavily_api_key:
        return []
    resp = await client.post(
        "https://api.tavily.com/search",
        json={
            "api_key": settings.tavily_api_key,
            "query": query,
            "search_depth": "basic",
            "max_results": limit,
        },
    )
    resp.raise_for_status()
    data = resp.json()
    now = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, row in enumerate(data.get("results", [])[:limit], start=1):
        title = (row.get("title") or "").strip()
        if not title:
            continue
        link = (row.get("url") or "").strip()
        items.append(
            RawItemCreate(
                item_hash=make_item_hash("live_web", title, link),
                source_id="live_tavily",
                platform="live_web",
                category="联网深度资讯",
                title=title,
                summary=clean_html(row.get("content") or ""),
                url=link,
                author="Tavily",
                rank=idx,
                hot_score=round(min(95.0, float(row.get("score") or 0.7) * 100.0), 2),
                metrics={"query": query},
                fetched_at=now,
            )
        )
    return items


async def _search_tikhub_social(
    client: httpx.AsyncClient,
    query: str,
    platform: str,
    limit: int = 10,
) -> list[RawItemCreate]:
    """可选商业 API 适配器（配置 TIKHUB_API_KEY 后激活抖音/小红书/微信实时检索）。"""
    if not settings.tikhub_api_key:
        return []

    endpoint_map = {
        "douyin": "/api/v1/douyin/web/fetch_general_search_result",
        "xiaohongshu": "/api/v1/xiaohongshu/web/search_notes",
        "wechat_mp": "/api/v1/wechat/mp/search_articles",
    }
    path = endpoint_map.get(platform)
    if not path:
        return []

    url = f"{settings.tikhub_api_base.rstrip('/')}{path}"
    resp = await client.get(
        url,
        params={"keyword": query, "count": limit},
        headers={"Authorization": f"Bearer {settings.tikhub_api_key}"},
    )
    resp.raise_for_status()
    payload = resp.json()
    rows = payload.get("data", [])
    if isinstance(rows, dict):
        rows = rows.get("items") or rows.get("data") or []
    now = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, row in enumerate(rows[:limit], start=1):
        if not isinstance(row, dict):
            continue
        title = (row.get("title") or row.get("desc") or "").strip()[:120]
        if not title:
            continue
        link = (row.get("url") or row.get("share_url") or "").strip()
        items.append(
            RawItemCreate(
                item_hash=make_item_hash(platform, title, link),
                source_id=f"live_tikhub_{platform}",
                platform=platform,
                category="社媒实时检索",
                title=title,
                summary=clean_html(row.get("desc") or row.get("summary") or ""),
                url=link,
                author=(row.get("author") or "").strip(),
                rank=idx,
                hot_score=round(max(55.0, 90.0 - idx * 2.5), 2),
                metrics={"provider": "tikhub", "query": query},
                fetched_at=now,
            )
        )
    return items


async def run_federated_live_search(
    query: str,
    platforms: list[str] | None = None,
    limit: int = 30,
    database: Database = db,
) -> LiveSearchResponse:
    """双轨实时搜索：本地 FTS5/LIKE + 外部联网并发补全并去重入库。"""
    cleaned = query.strip()
    local_total, _ = database.search_items(query=cleaned, limit=limit)

    provider_statuses: list[LiveProviderStatus] = []
    live_items: list[RawItemCreate] = []

    async with httpx.AsyncClient(
        timeout=httpx.Timeout(settings.http_timeout_seconds),
        headers=DEFAULT_HEADERS,
        follow_redirects=True,
    ) as client:
        tasks: list[tuple[str, asyncio.Future | asyncio.Task]] = [
            ("bing_news_rss", asyncio.create_task(_search_bing_news_rss(client, cleaned, limit=min(15, limit)))),
        ]
        if settings.tavily_api_key:
            tasks.append(("tavily_web", asyncio.create_task(_search_tavily(client, cleaned, limit=10))))
        if settings.tikhub_api_key:
            target_plats = platforms or ["douyin", "xiaohongshu", "wechat_mp"]
            for plat in target_plats:
                if plat in ("douyin", "xiaohongshu", "wechat_mp"):
                    tasks.append(
                        (f"tikhub_{plat}", asyncio.create_task(_search_tikhub_social(client, cleaned, plat, limit=10)))
                    )

        for name, task in tasks:
            try:
                rows = await task
                live_items.extend(rows)
                provider_statuses.append(
                    LiveProviderStatus(provider=name, status="ok", count=len(rows))
                )
            except Exception as exc:
                provider_statuses.append(
                    LiveProviderStatus(
                        provider=name,
                        status="error",
                        count=0,
                        error=f"{type(exc).__name__}: {exc}",
                    )
                )

    inserted = database.upsert_items(live_items)
    _, merged_items = database.search_items(query=cleaned, limit=limit)

    return LiveSearchResponse(
        query=cleaned,
        local_count=local_total,
        live_fetched_count=len(live_items),
        live_inserted_count=inserted,
        providers=provider_statuses,
        items=merged_items,
    )
