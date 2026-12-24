from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import re
from typing import Any

from app.core.config import settings
from app.db.database import Database, db
from app.engine.clusterer import RawCluster, cluster_items
from app.models.cluster import ClusterRebuildResponse
from app.models.item import RawItemOut


SOCIAL_PLATFORMS = {"weibo", "douyin", "xiaohongshu", "bilibili", "zhihu", "wechat_video"}
NEWS_FINANCE_PLATFORMS = {"chinanews", "chinanews_finance", "huxiu", "36kr", "toutiao", "baidu", "sspai"}
WECHAT_PLATFORMS = {"wechat_mp", "wechat_video"}

EMOTION_SIGNALS = (
    "争议", "回应", "曝光", "离谱", "崩", "暴跌", "暴涨", "降价", "涨价", "维权",
    "避坑", "焦虑", "质疑", "冲突", "反转", "破防", "警告", "下架", "裁员", "内卷",
    "官宣", "新规", "冲击", "热议", "翻车", "真相", "痛点", "为什么", "？", "!", "！",
)

SAVE_SIGNALS = (
    "工具", "攻略", "清单", "指南", "教程", "模板", "实测", "对比", "评测", "数据",
    "财报", "年报", "报告", "政策", "细则", "方案", "开源", "api", "agent", "工作流",
    "避坑", "盘点", "合集", "排行", "榜单", "技巧", "方法", "框架", "模型", "版本",
    "免费", "白皮书", "手册", "复盘", "参数", "价格",
)

LIKE_SIGNALS = (
    "反转", "真相", "揭秘", "拆解", "硬核", "突破", "首发", "惊艳", "刷新", "彻底",
    "离谱", "打脸", "翻车", "暴打", "震撼", "太绝", "为什么", "终于", "真正", "实话",
    "深度", "直击", "罕见", "首次", "纪录", "爆火", "刷屏",
)

TRAFFIC_SIGNALS = (
    "重磅", "官宣", "突发", "全网", "热议", "暴跌", "暴涨", "新高", "封关", "关税",
    "降息", "加息", "ai", "openai", "gemini", "deepseek", "claude", "苹果", "华为",
    "特斯拉", "英伟达", "小米", "微信", "抖音", "黄金", "股市", "房价", "a股", "美股",
    "全球", "中美", "欧洲", "发布", "上线",
)

SHARE_SIGNALS = (
    "新规", "通知", "提醒", "注意", "涨价", "降价", "截止", "必看", "避坑", "警惕",
    "影响", "变局", "趋势", "红利", "风险", "机会", "预警", "正式", "实施", "调整",
    "取消", "免费", "补贴", "福利", "外贸", "出海", "行业", "变革", "重构", "首年",
    "成绩单", "转折",
)

EMPATHY_SIGNALS = (
    "普通人", "打工人", "中产", "职场", "裁员", "工资", "收入", "消费", "钱包", "物价",
    "通勤", "地铁", "出行", "航班", "旅游", "咖啡", "买房", "租房", "养老", "医疗",
    "健康", "教育", "家长", "孩子", "焦虑", "内卷", "效率", "生活", "成本", "省钱",
    "创业", "副业", "就业", "机会", "真实", "体验", "感受", "时代",
)


def compute_growth_scores(
    title: str,
    category: str,
    window_stage: str,
    platform_count: int,
    resonance: float,
    velocity: float,
    emotion: float,
    blue_ocean: float,
    fit: float,
    total_score: float,
) -> dict[str, float]:
    text = f"{title or ''} {category or ''}".lower()

    def _hits(words: tuple[str, ...]) -> int:
        return sum(1 for w in words if w in text)

    def _clamp(val: float) -> float:
        return round(max(12.0, min(99.0, val)), 1)

    has_number = 8.0 if re.search(r"\d+[%亿万千百倍年项条组]|\d+\.\d+", text) else 0.0
    stage_bonus = (
        14.0 if window_stage == "黄金窗口"
        else 10.0 if window_stage == "萌芽期"
        else 2.0 if window_stage == "峰值内卷"
        else -10.0
    )

    save = _clamp(36.0 + _hits(SAVE_SIGNALS) * 11.0 + has_number + blue_ocean * 0.22 + fit * 0.24)
    like = _clamp(34.0 + _hits(LIKE_SIGNALS) * 11.0 + has_number * 0.5 + emotion * 0.34 + velocity * 0.22)
    traffic = _clamp(
        26.0
        + _hits(TRAFFIC_SIGNALS) * 8.0
        + stage_bonus
        + min(18.0, platform_count * 6.0)
        + resonance * 0.36
        + velocity * 0.26
    )
    share = _clamp(34.0 + _hits(SHARE_SIGNALS) * 11.0 + resonance * 0.24 + emotion * 0.20 + blue_ocean * 0.16)
    empathy = _clamp(35.0 + _hits(EMPATHY_SIGNALS) * 12.0 + emotion * 0.32 + fit * 0.22)

    growth_total = round(
        save * 0.22 + like * 0.16 + traffic * 0.24 + share * 0.20 + empathy * 0.18,
        1,
    )
    composite_score = round(total_score * 0.50 + growth_total * 0.50, 1)
    return {
        "save": save,
        "like": like,
        "traffic": traffic,
        "share": share,
        "empathy": empathy,
        "growth_total": growth_total,
        "composite_score": composite_score,
    }


def _parse_iso(ts: str | None) -> datetime:
    if not ts:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def classify_window_stage(age_hours: float) -> str:
    if age_hours < 6.0:
        return "萌芽期"
    if age_hours <= 18.0:
        return "黄金窗口"
    if age_hours <= 36.0:
        return "峰值内卷"
    return "长尾衰退"


def _compute_resonance(platforms: set[str], item_count: int) -> float:
    n = len(platforms)
    base = min(80.0, 22.0 + (n - 1) * 24.0)
    cross_tier_bonus = 15.0 if (platforms & SOCIAL_PLATFORMS) and (platforms & NEWS_FINANCE_PLATFORMS) else 0.0
    volume_bonus = min(10.0, max(0, item_count - n) * 2.5)
    return round(min(100.0, base + cross_tier_bonus + volume_bonus), 2)


def _compute_velocity(
    items: list[RawItemOut],
    snapshots: dict[str, list[dict[str, Any]]],
    age_hours: float,
) -> float:
    max_hot = max((it.hot_score for it in items), default=0.0)
    slope_bonus = 0.0

    for it in items:
        snaps = snapshots.get(it.item_hash, [])
        if len(snaps) >= 2:
            first_s = snaps[0]
            last_s = snaps[-1]
            delta_heat = float(last_s["hot_score"]) - float(first_s["hot_score"])
            if delta_heat > 0:
                slope_bonus = max(slope_bonus, min(30.0, delta_heat * 1.5))
            if first_s.get("rank") and last_s.get("rank"):
                rank_jump = int(first_s["rank"]) - int(last_s["rank"])
                if rank_jump > 0:
                    slope_bonus = max(slope_bonus, min(30.0, rank_jump * 3.0))

    # 黄金上升窗口（6–18h）与刚萌芽的高热度话题给予速度加权
    if 6.0 <= age_hours <= 18.0:
        window_factor = 18.0
    elif age_hours < 6.0:
        window_factor = 14.0
    elif age_hours <= 36.0:
        window_factor = 4.0
    else:
        window_factor = -10.0

    score = max_hot * 0.68 + slope_bonus + window_factor
    return round(max(5.0, min(100.0, score)), 2)


def _compute_emotion(items: list[RawItemOut]) -> float:
    combined = " ".join(f"{it.title} {it.summary}" for it in items)
    hits = sum(1 for kw in EMOTION_SIGNALS if kw in combined)
    unique_angles = len({it.platform for it in items})
    score = 30.0 + hits * 11.0 + max(0, unique_angles - 1) * 8.0
    return round(min(100.0, score), 2)


def _compute_blue_ocean(platforms: set[str], items: list[RawItemOut]) -> float:
    has_wechat = bool(platforms & WECHAT_PLATFORMS)
    max_hot = max((it.hot_score for it in items), default=0.0)
    # 全网热度高、且微信双端尚未饱和时，蓝海套利空间更高
    base = 78.0 if not has_wechat else 45.0
    if max_hot >= 75.0 and not has_wechat:
        base += 14.0
    if len(items) > 6:
        base -= min(22.0, (len(items) - 6) * 3.5)
    return round(max(15.0, min(100.0, base)), 2)


def _compute_niche_fit(items: list[RawItemOut], niche_keywords: list[str]) -> float:
    if not niche_keywords:
        return 60.0
    text = " ".join(f"{it.title} {it.summary} {it.category}".lower() for it in items)
    matched = sum(1 for kw in niche_keywords if kw in text)
    score = 35.0 + matched * 18.0
    return round(min(100.0, score), 2)


def score_cluster(
    cluster: RawCluster,
    snapshots: dict[str, list[dict[str, Any]]],
    now: datetime,
    niche_keywords: list[str],
) -> dict[str, Any]:
    raw_items = [it for it, _ in cluster.items]
    platforms_set = {it.platform for it in raw_items}

    # 按平台计算首发时间，构造扩散路径
    per_platform: dict[str, list[RawItemOut]] = {}
    for it in raw_items:
        per_platform.setdefault(it.platform, []).append(it)

    spread_hops: list[dict[str, Any]] = []
    for plat, plat_items in per_platform.items():
        earliest = min(
            (_parse_iso(it.published_at or it.fetched_at) for it in plat_items),
            default=now,
        )
        spread_hops.append(
            {
                "platform": plat,
                "first_seen_at": earliest.isoformat(),
                "item_count": len(plat_items),
                "max_hot_score": round(max(it.hot_score for it in plat_items), 2),
            }
        )
    spread_hops.sort(key=lambda h: h["first_seen_at"])

    first_seen_dt = _parse_iso(spread_hops[0]["first_seen_at"])
    last_seen_dt = max((_parse_iso(it.fetched_at) for it in raw_items), default=now)
    age_hours = round(max(0.1, (now - first_seen_dt).total_seconds() / 3600.0), 2)
    window_stage = classify_window_stage(age_hours)

    # 选出最主要的分类标签
    category = Counter(it.category for it in raw_items).most_common(1)[0][0]

    resonance = _compute_resonance(platforms_set, len(raw_items))
    velocity = _compute_velocity(raw_items, snapshots, age_hours)
    emotion = _compute_emotion(raw_items)
    blue_ocean = _compute_blue_ocean(platforms_set, raw_items)
    fit = _compute_niche_fit(raw_items, niche_keywords)

    total = round(
        resonance * 0.30
        + velocity * 0.25
        + emotion * 0.20
        + blue_ocean * 0.15
        + fit * 0.10,
        2,
    )

    return {
        "cluster_key": cluster.cluster_key,
        "title": cluster.lead_item.title,
        "category": category,
        "first_platform": spread_hops[0]["platform"],
        "platforms": [h["platform"] for h in spread_hops],
        "spread_path": spread_hops,
        "item_count": len(raw_items),
        "platform_count": len(platforms_set),
        "first_seen_at": first_seen_dt.isoformat(),
        "last_seen_at": last_seen_dt.isoformat(),
        "age_hours": age_hours,
        "window_stage": window_stage,
        "scores": {
            "resonance": resonance,
            "velocity": velocity,
            "emotion": emotion,
            "blue_ocean": blue_ocean,
            "fit": fit,
        },
        "growth_scores": compute_growth_scores(
            title=cluster.lead_item.title,
            category=category,
            window_stage=window_stage,
            platform_count=len(platforms_set),
            resonance=resonance,
            velocity=velocity,
            emotion=emotion,
            blue_ocean=blue_ocean,
            fit=fit,
            total_score=total,
        ),
        "total_score": total,
        "item_refs": [(it.id, sim) for it, sim in cluster.items],
    }


def rebuild_topic_clusters(
    database: Database = db,
    hours: int = 48,
    similarity_threshold: float = 0.20,
) -> ClusterRebuildResponse:
    recent_items = database.get_recent_items_for_clustering(hours=hours)
    if not recent_items:
        database.replace_clusters([])
        return ClusterRebuildResponse(
            processed_items=0,
            cluster_count=0,
            golden_window_count=0,
        )

    raw_clusters = cluster_items(recent_items, similarity_threshold=similarity_threshold)
    snapshots = database.get_item_snapshots([it.item_hash for it in recent_items])
    now = datetime.now(timezone.utc)
    niche_keywords = settings.niche_keyword_list

    scored = [
        score_cluster(c, snapshots=snapshots, now=now, niche_keywords=niche_keywords)
        for c in raw_clusters
    ]
    scored.sort(key=lambda x: (x["total_score"], x["platform_count"]), reverse=True)

    database.replace_clusters(scored)
    golden_count = sum(1 for c in scored if c["window_stage"] == "黄金窗口")
    return ClusterRebuildResponse(
        processed_items=len(recent_items),
        cluster_count=len(scored),
        golden_window_count=golden_count,
    )
