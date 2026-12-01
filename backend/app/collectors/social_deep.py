from __future__ import annotations

import re

import httpx

from app.collectors.base import DEFAULT_HEADERS, utc_now_iso
from app.core.config import settings
from app.db.database import Database, db
from app.models.deep import DeepComment, DeepNoteOut


CLOSED_ECOSYSTEM_PLATFORMS = {"douyin", "xiaohongshu", "wechat_video"}


def extract_readable_text(html: str, max_len: int = 3200) -> str:
    """从公开网页 HTML 提取可读正文片段，自动去除 script/style/导航噪音。"""
    if not html:
        return ""
    cleaned = re.sub(r"(?is)<(script|style|noscript|svg|header|footer|nav)[^>]*>.*?</\1>", " ", html)
    # 优先提取 <p> / <article> 段落文本
    paragraphs = re.findall(r"(?is)<p[^>]*>(.*?)</p>", cleaned)
    if paragraphs:
        parts = [re.sub(r"<[^>]+>", "", p).strip() for p in paragraphs]
        parts = [re.sub(r"\s+", " ", p) for p in parts if len(p.strip()) >= 12]
        text = "\n\n".join(parts)
    else:
        text = re.sub(r"<[^>]+>", " ", cleaned)
        text = re.sub(r"\s+", " ", text).strip()

    if len(text) > max_len:
        return text[: max_len - 1] + "…"
    return text


async def _fetch_via_tikhub_comments(
    client: httpx.AsyncClient,
    platform: str,
    url: str,
) -> tuple[str, list[DeepComment]]:
    """当配置了 TIKHUB_API_KEY 时，通过合规商业 API 获取社媒正文与高赞评论。"""
    base = settings.tikhub_api_base.rstrip("/")
    headers = {"Authorization": f"Bearer {settings.tikhub_api_key}"}
    resp = await client.get(
        f"{base}/api/v1/{platform}/web/fetch_post_detail",
        params={"url": url},
        headers=headers,
    )
    resp.raise_for_status()
    data = resp.json().get("data", {})
    full_text = (data.get("desc") or data.get("content") or "").strip()
    raw_comments = data.get("comments") or []
    comments: list[DeepComment] = []
    for c in raw_comments[:20]:
        if isinstance(c, dict) and c.get("text"):
            comments.append(
                DeepComment(
                    author=str(c.get("author") or ""),
                    text=str(c.get("text")).strip(),
                    likes=int(c.get("likes") or 0),
                )
            )
    return full_text, comments


async def deep_fetch_item(
    item_hash: str,
    url: str = "",
    platform: str = "",
    title: str = "",
    database: Database = db,
) -> DeepNoteOut:
    """L3 按需深挖：仅在用户点击或高优话题触发时提取正文与评论区，不做全量高频爬取。"""
    existing_item = database.get_item_by_hash(item_hash)
    target_url = url or (existing_item.url if existing_item else "")
    target_platform = platform or (existing_item.platform if existing_item else "unknown")
    target_title = title or (existing_item.title if existing_item else "")
    now = utc_now_iso()

    if not target_url:
        note = DeepNoteOut(
            item_hash=item_hash,
            platform=target_platform,
            source_url="",
            full_text=existing_item.summary if existing_item else target_title,
            top_comments=[],
            provider="local_fallback",
            status="partial",
            note="该条目缺少原始链接，已保留标题与摘要作为深思输入。",
            fetched_at=now,
        )
        return database.save_deep_note(note)

    # 若属于强封闭社媒且未配置商业 API，直接友好提示而不尝试绕过反爬/验证码
    if target_platform in CLOSED_ECOSYSTEM_PLATFORMS and not settings.tikhub_api_key:
        note = DeepNoteOut(
            item_hash=item_hash,
            platform=target_platform,
            source_url=target_url,
            full_text=existing_item.summary if existing_item else target_title,
            top_comments=[],
            provider="policy_guard",
            status="needs_api_key",
            note=(
                f"{target_platform} 属于强风控封闭生态，请在 backend/.env 中配置 "
                "TIKHUB_API_KEY 或通过 L2 订阅源接入，以合规获取正文与高赞评论。"
            ),
            fetched_at=now,
        )
        return database.save_deep_note(note)

    async with httpx.AsyncClient(
        timeout=httpx.Timeout(settings.http_timeout_seconds),
        headers=DEFAULT_HEADERS,
        follow_redirects=True,
    ) as client:
        if settings.tikhub_api_key and target_platform in (*CLOSED_ECOSYSTEM_PLATFORMS, "weibo", "wechat_mp"):
            try:
                full_text, comments = await _fetch_via_tikhub_comments(client, target_platform, target_url)
                note = DeepNoteOut(
                    item_hash=item_hash,
                    platform=target_platform,
                    source_url=target_url,
                    full_text=full_text or (existing_item.summary if existing_item else ""),
                    top_comments=comments,
                    provider="tikhub_api",
                    status="ok",
                    note=f"已通过 TikHub API 提取正文与 {len(comments)} 条高赞评论。",
                    fetched_at=now,
                )
                return database.save_deep_note(note)
            except Exception as exc:
                fallback_note = f"TikHub 调用失败（{type(exc).__name__}），已降级为公开网页抽取。"
        else:
            fallback_note = ""

        try:
            resp = await client.get(target_url)
            resp.raise_for_status()
            extracted = extract_readable_text(resp.text)
            note = DeepNoteOut(
                item_hash=item_hash,
                platform=target_platform,
                source_url=target_url,
                full_text=extracted or (existing_item.summary if existing_item else target_title),
                top_comments=[],
                provider="html_extract",
                status="ok" if extracted else "partial",
                note=fallback_note or ("已成功抽取公开正文内容。" if extracted else "正文较短或需登录查看，已回退摘要。"),
                fetched_at=now,
            )
        except Exception as exc:
            note = DeepNoteOut(
                item_hash=item_hash,
                platform=target_platform,
                source_url=target_url,
                full_text=existing_item.summary if existing_item else target_title,
                top_comments=[],
                provider="html_extract",
                status="error",
                note=f"抓取正文失败（{type(exc).__name__}: {exc}），已保留本地摘要。",
                fetched_at=now,
            )

    return database.save_deep_note(note)
