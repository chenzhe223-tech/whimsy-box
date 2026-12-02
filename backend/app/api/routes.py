from __future__ import annotations

import sqlite3
import time

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.collectors.ai_radar import AI_SOURCE_IDS
from app.collectors.horizon_sources import HORIZON_SOURCE_IDS
from app.collectors.registry import registry
from app.collectors.rss_news import RSSCollector
from app.collectors.search_federated import run_federated_live_search
from app.collectors.social_deep import deep_fetch_item
from app.db.database import db
from app.engine.deep_thinker import generate_deep_brief
from app.engine.horizon_digest import build_daily_digest, push_digest_webhook
from app.engine.scorer import rebuild_topic_clusters
from app.models.brief import DeepThinkRequest, TopicBriefOut, TopicBriefSummary
from app.models.cluster import (
    ClusterDetailOut,
    ClusterListResponse,
    ClusterRebuildResponse,
)
from app.models.deep import (
    CustomFeedCreate,
    CustomFeedOut,
    DeepFetchRequest,
    DeepNoteOut,
    LiveSearchRequest,
    LiveSearchResponse,
)
from app.models.item import (
    AiOverviewResponse,
    FetchResult,
    ItemListResponse,
    SearchResponse,
    SourceMeta,
    StatsResponse,
)

router = APIRouter(prefix="/api", tags=["whimsy-box"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "whimsy-box-backend"}


@router.get("/sources", response_model=list[SourceMeta])
async def list_sources() -> list[SourceMeta]:
    return registry.list_sources(database=db)


@router.get("/items", response_model=ItemListResponse)
async def list_items(
    platform: str | None = Query(default=None, description="按平台过滤，如 weibo/douyin/36kr"),
    category: str | None = Query(default=None, description="按分类过滤，如 社会新闻/财经资讯/娱乐综艺"),
    source_id: str | None = Query(default=None, description="按采集源 ID 过滤"),
    hours: int | None = Query(default=None, ge=1, le=720, description="仅看最近 N 小时数据"),
    sort_by: str = Query(default="fetched_at", pattern="^(fetched_at|hot_score)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> ItemListResponse:
    total, items = db.list_items(
        platform=platform,
        category=category,
        source_id=source_id,
        hours=hours,
        sort_by=sort_by,
        limit=limit,
        offset=offset,
    )
    return ItemListResponse(total=total, items=items)


@router.get("/search", response_model=SearchResponse)
async def search_items(
    q: str = Query(default="", description="搜索关键词，支持空格分隔多词"),
    platform: str | None = Query(default=None),
    category: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> SearchResponse:
    total, items = db.search_items(
        query=q,
        platform=platform,
        category=category,
        limit=limit,
    )
    return SearchResponse(query=q, total=total, items=items)


@router.post("/collect/run", response_model=list[FetchResult])
async def trigger_collect(
    source_id: str | None = Query(default=None, description="指定单个信源 ID；留空则全量采集"),
) -> list[FetchResult]:
    if source_id:
        if registry.get(source_id) is None:
            raise HTTPException(status_code=404, detail=f"未知采集源: {source_id}")
        results = [await registry.run_one(source_id, database=db)]
    else:
        results = await registry.run_all(database=db)
    rebuild_topic_clusters(database=db)
    return results


@router.get("/stats", response_model=StatsResponse)
async def get_stats() -> StatsResponse:
    return db.get_stats()


@router.post("/clusters/rebuild", response_model=ClusterRebuildResponse)
async def rebuild_clusters(
    hours: int = Query(default=48, ge=1, le=168, description="参与聚类的时间窗口（小时）"),
    similarity_threshold: float = Query(default=0.20, ge=0.1, le=0.9),
) -> ClusterRebuildResponse:
    return rebuild_topic_clusters(
        database=db,
        hours=hours,
        similarity_threshold=similarity_threshold,
    )


@router.get("/clusters", response_model=ClusterListResponse)
async def list_clusters(
    category: str | None = Query(default=None),
    window_stage: str | None = Query(default=None, description="萌芽期 / 黄金窗口 / 峰值内卷 / 长尾衰退"),
    min_platforms: int | None = Query(default=None, ge=1, le=20),
    limit: int = Query(default=50, ge=1, le=200),
) -> ClusterListResponse:
    total, clusters = db.list_clusters(
        category=category,
        window_stage=window_stage,
        min_platforms=min_platforms,
        limit=limit,
    )
    return ClusterListResponse(total=total, clusters=clusters)


@router.get("/clusters/{cluster_id}", response_model=ClusterDetailOut)
async def get_cluster_detail(cluster_id: int) -> ClusterDetailOut:
    detail = db.get_cluster_detail(cluster_id)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"话题簇不存在: {cluster_id}")
    return detail


# ---------- L2 封闭生态桥接（公众号标杆号 / 视频号 / 小红书自定义订阅源） ----------


@router.get("/feeds", response_model=list[CustomFeedOut])
async def list_custom_feeds() -> list[CustomFeedOut]:
    return db.list_custom_feeds()


@router.post("/feeds", response_model=CustomFeedOut)
async def add_custom_feed(payload: CustomFeedCreate) -> CustomFeedOut:
    try:
        return db.add_custom_feed(payload)
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="该订阅源 URL 已存在")


@router.delete("/feeds/{feed_id}")
async def delete_custom_feed(feed_id: int) -> dict[str, bool]:
    deleted = db.delete_custom_feed(feed_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"订阅源不存在: {feed_id}")
    return {"deleted": True}


@router.post("/feeds/collect", response_model=list[FetchResult])
async def collect_custom_feeds() -> list[FetchResult]:
    feeds = db.list_custom_feeds(only_enabled=True)
    results: list[FetchResult] = []
    for feed in feeds:
        start = time.perf_counter()
        collector = RSSCollector(
            source_id=f"custom_feed_{feed.id}",
            name=feed.name,
            platform=feed.platform,
            category=feed.category,
            feed_url=feed.feed_url,
        )
        collector.tier = feed.tier
        try:
            items = await collector.collect()
            inserted = db.upsert_items(items)
            res = FetchResult(
                source_id=collector.source_id,
                platform=feed.platform,
                status="ok",
                fetched_count=len(items),
                inserted_count=inserted,
                duration_ms=int((time.perf_counter() - start) * 1000),
            )
        except Exception as exc:
            res = FetchResult(
                source_id=collector.source_id,
                platform=feed.platform,
                status="error",
                error_message=f"{type(exc).__name__}: {exc}",
                duration_ms=int((time.perf_counter() - start) * 1000),
            )
        db.record_fetch_log(res)
        results.append(res)

    if results:
        rebuild_topic_clusters(database=db)
    return results


# ---------- L3 双轨联邦实时搜索与按需正文/评论深挖 ----------


@router.post("/search/live", response_model=LiveSearchResponse)
async def live_federated_search(payload: LiveSearchRequest) -> LiveSearchResponse:
    return await run_federated_live_search(
        query=payload.query,
        platforms=payload.platforms,
        limit=payload.limit,
        database=db,
    )


@router.post("/deep/fetch", response_model=DeepNoteOut)
async def fetch_deep_note(payload: DeepFetchRequest) -> DeepNoteOut:
    return await deep_fetch_item(
        item_hash=payload.item_hash,
        url=payload.url,
        platform=payload.platform,
        title=payload.title,
        database=db,
    )


@router.get("/deep/{item_hash}", response_model=DeepNoteOut)
async def get_deep_note(item_hash: str) -> DeepNoteOut:
    note = db.get_deep_note(item_hash)
    if note is None:
        raise HTTPException(status_code=404, detail="尚未对该条目执行深度抓取")
    return note


# ---------- Step 5 四角色多智能体深度思考与双端选题工坊 ----------


@router.post("/think/generate", response_model=TopicBriefOut)
async def create_deep_brief(payload: DeepThinkRequest) -> TopicBriefOut:
    if payload.cluster_id is None and not payload.item_hashes and not payload.custom_topic.strip():
        raise HTTPException(status_code=400, detail="请至少提供 cluster_id、item_hashes 或 custom_topic 之一")
    return await generate_deep_brief(payload, database=db)


@router.get("/think/briefs", response_model=list[TopicBriefSummary])
async def list_deep_briefs(limit: int = Query(default=30, ge=1, le=100)) -> list[TopicBriefSummary]:
    return db.list_topic_briefs(limit=limit)


@router.get("/think/briefs/{brief_id}", response_model=TopicBriefOut)
async def get_deep_brief(brief_id: int) -> TopicBriefOut:
    brief = db.get_topic_brief(brief_id)
    if brief is None:
        raise HTTPException(status_code=404, detail=f"选题包不存在: {brief_id}")
    return brief


# ---------- AI 与具身智能全球/中美分列情报专栏 ----------


@router.get("/ai/overview", response_model=AiOverviewResponse)
async def get_ai_overview(
    sub_sector: str | None = Query(default=None, description="按细分产业过滤，如 具身智能与机器人 / 大模型与Agent / 算力芯片与产业"),
    hours: int | None = Query(default=None, ge=1, le=720),
    limit: int = Query(default=30, ge=1, le=100),
) -> AiOverviewResponse:
    all_sources = registry.list_sources(database=db)
    target_ids = set(AI_SOURCE_IDS) | set(HORIZON_SOURCE_IDS)
    ai_sources = [s for s in all_sources if s.source_id in target_ids]
    return db.get_ai_overview(
        ai_sources=ai_sources,
        sub_sector=sub_sector,
        hours=hours,
        limit=limit,
    )


@router.post("/ai/collect", response_model=list[FetchResult])
async def collect_ai_sources() -> list[FetchResult]:
    results = await registry.run_all(source_ids=[*AI_SOURCE_IDS, *HORIZON_SOURCE_IDS], database=db)
    rebuild_topic_clusters(database=db)
    return results


@router.post("/digest/push")
async def push_daily_digest(payload: dict[str, str]) -> dict[str, object]:
    webhook_url = (payload.get("webhook_url") or "").strip()
    channel_type = (payload.get("channel_type") or "feishu").strip()
    if not webhook_url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="请提供合法的 http/https Webhook 地址")
    digest = build_daily_digest(database=db)
    return await push_digest_webhook(webhook_url, channel_type, digest)


@router.post("/tts/synthesize")
async def synthesize_tts_voiceover(payload: dict[str, str]) -> Response:
    """使用免费开源 edge-tts 生成高拟真神经网络配音 MP3，供前端直接混音烧录进 MP4/WebM。"""
    text = (payload.get("text") or "").strip()
    voice = (payload.get("voice") or "zh-CN-YunxiNeural").strip()
    rate = (payload.get("rate") or "+0%").strip()
    if not text:
        raise HTTPException(status_code=400, detail="旁白文本不能为空")
    try:
        import edge_tts

        communicate = edge_tts.Communicate(text[:1200], voice=voice, rate=rate)
        audio_chunks = bytearray()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_chunks.extend(chunk["data"])
        if not audio_chunks:
            raise HTTPException(status_code=502, detail="语音合成返回为空")
        return Response(content=bytes(audio_chunks), media_type="audio/mpeg")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"AI 语音合成失败: {exc}")


@router.delete("/think/briefs/{brief_id}")
async def delete_deep_brief(brief_id: int) -> dict[str, bool]:
    deleted = db.delete_topic_brief(brief_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"选题包不存在: {brief_id}")
    return {"deleted": True}
