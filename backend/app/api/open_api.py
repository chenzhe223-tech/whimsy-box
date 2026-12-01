from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query

from app.collectors.ai_radar import AI_SOURCE_IDS
from app.collectors.horizon_sources import HORIZON_SOURCE_IDS
from app.collectors.registry import registry
from app.core.config import settings
from app.db.database import db
from app.engine.horizon_digest import build_daily_digest

open_router = APIRouter(prefix="/api/v1", tags=["davylab-open-api"])


def _verify_open_api_key(x_api_key: str | None = Header(default=None)) -> None:
    expected = settings.open_api_key.strip()
    if expected and x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")


@open_router.get("/manifest")
async def get_api_manifest() -> dict[str, Any]:
    """供其他 DAVYLAB 应用自动发现 Whimsy-Box 雷达开放接口与数据结构。"""
    return {
        "brand": "DAVYLAB",
        "service": "whimsy-box-radar",
        "version": "1.0.0",
        "auth": "optional X-API-Key header (enabled when WHIMSY_OPEN_API_KEY is set)",
        "endpoints": {
            "radar": "/api/v1/radar",
            "digest": "/api/v1/digest?min_signal=6.5&limit=20",
            "items": "/api/v1/items?category=&region=&sub_sector=&q=&limit=50",
            "ai": "/api/v1/ai?sub_sector=&hours=72&limit=30",
            "clusters": "/api/v1/clusters?window_stage=&min_platforms=&limit=30",
            "briefs": "/api/v1/briefs?limit=20",
        },
        "static_cdn_endpoints": {
            "radar": "https://chenzhe223-tech.github.io/whimsy-box/api/v1/radar.json",
            "digest": "https://chenzhe223-tech.github.io/whimsy-box/api/v1/digest.json",
            "items": "https://chenzhe223-tech.github.io/whimsy-box/api/v1/items.json",
            "ai": "https://chenzhe223-tech.github.io/whimsy-box/api/v1/ai.json",
            "clusters": "https://chenzhe223-tech.github.io/whimsy-box/api/v1/clusters.json",
        },
    }


@open_router.get("/radar", dependencies=[Depends(_verify_open_api_key)])
async def get_open_radar(
    limit: int = Query(default=40, ge=1, le=120),
) -> dict[str, Any]:
    """一站式聚合雷达成果：统计、信源、Top 热点、全球/中美 AI 专栏、五维趋势簇。"""
    sources = registry.list_sources(database=db)
    ai_sources = [s for s in sources if s.source_id in AI_SOURCE_IDS]
    stats = db.get_stats()
    total_items, items = db.list_items(sort_by="hot_score", limit=limit)
    ai_overview = db.get_ai_overview(ai_sources=ai_sources, limit=25)
    total_clusters, clusters = db.list_clusters(limit=25)

    return {
        "schema": "davylab.whimsybox.radar.v1",
        "brand": "DAVYLAB",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "stats": stats.model_dump(),
        "sources": [s.model_dump() for s in sources],
        "items": {"total": total_items, "items": [i.model_dump() for i in items]},
        "ai": ai_overview.model_dump(),
        "clusters": {"total": total_clusters, "clusters": [c.model_dump() for c in clusters]},
    }


@open_router.get("/items", dependencies=[Depends(_verify_open_api_key)])
async def get_open_items(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    platform: str | None = Query(default=None),
    region: str | None = Query(default=None, description="US / CN / GLOBAL"),
    sub_sector: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    if q and q.strip():
        total, items = db.search_items(query=q.strip(), platform=platform, category=category, limit=limit)
    else:
        total, items = db.list_items(platform=platform, category=category, sort_by="hot_score", limit=limit)

    if region:
        items = [i for i in items if i.region.upper() == region.upper()]
        total = len(items)
    if sub_sector:
        items = [i for i in items if i.sub_sector == sub_sector]
        total = len(items)

    return {
        "schema": "davylab.whimsybox.items.v1",
        "brand": "DAVYLAB",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total": total,
        "items": [i.model_dump() for i in items],
    }


@open_router.get("/ai", dependencies=[Depends(_verify_open_api_key)])
async def get_open_ai(
    sub_sector: str | None = Query(default=None),
    hours: int | None = Query(default=None, ge=1, le=720),
    limit: int = Query(default=30, ge=1, le=100),
) -> dict[str, Any]:
    sources = registry.list_sources(database=db)
    ai_sources = [s for s in sources if s.source_id in AI_SOURCE_IDS]
    overview = db.get_ai_overview(ai_sources=ai_sources, sub_sector=sub_sector, hours=hours, limit=limit)
    return {
        "schema": "davylab.whimsybox.ai.v1",
        "brand": "DAVYLAB",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        **overview.model_dump(),
    }


@open_router.get("/clusters", dependencies=[Depends(_verify_open_api_key)])
async def get_open_clusters(
    category: str | None = Query(default=None),
    window_stage: str | None = Query(default=None),
    min_platforms: int | None = Query(default=None, ge=1, le=20),
    limit: int = Query(default=30, ge=1, le=100),
) -> dict[str, Any]:
    total, clusters = db.list_clusters(
        category=category,
        window_stage=window_stage,
        min_platforms=min_platforms,
        limit=limit,
    )
    return {
        "schema": "davylab.whimsybox.clusters.v1",
        "brand": "DAVYLAB",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total": total,
        "clusters": [c.model_dump() for c in clusters],
    }


@open_router.get("/briefs", dependencies=[Depends(_verify_open_api_key)])
async def get_open_briefs(
    limit: int = Query(default=15, ge=1, le=50),
) -> dict[str, Any]:
    summaries = db.list_topic_briefs(limit=limit)
    full_briefs = []
    for s in summaries:
        detail = db.get_topic_brief(s.id)
        if detail:
            full_briefs.append(detail.model_dump())
    return {
        "schema": "davylab.whimsybox.briefs.v1",
        "brand": "DAVYLAB",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total": len(full_briefs),
        "briefs": full_briefs,
    }


@open_router.get("/digest", dependencies=[Depends(_verify_open_api_key)])
async def get_open_digest(
    min_signal: float = Query(default=6.5, ge=1.0, le=10.0),
    limit: int = Query(default=20, ge=1, le=50),
) -> dict[str, Any]:
    """Horizon 风格每日高信号（0-10 降噪评分）精编简报。"""
    return build_daily_digest(database=db, min_signal=min_signal, limit=limit)
