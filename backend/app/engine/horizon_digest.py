from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from app.collectors.ai_radar import AI_SOURCE_IDS
from app.collectors.horizon_sources import HORIZON_SOURCE_IDS
from app.collectors.registry import registry
from app.db.database import Database, db
from app.models.item import RawItemOut

HIGH_SIGNAL_PLATFORMS = {
    "hackernews",
    "github_ai",
    "arxiv_robotics",
    "openai_news",
    "huggingface_blog",
    "robot_report",
    "techcrunch_ai",
    "jiqizhixin",
    "qbitai",
    "reddit_localllama",
    "reddit_robotics",
    "36kr",
    "huxiu",
}

NOISE_PATTERNS = (
    "震惊",
    "必看",
    "千万别",
    "笑死",
    "瓜来了",
    "塌房",
    "热搜第一",
)

TECH_DEPTH_KEYWORDS = (
    "开源",
    "open source",
    "论文",
    "benchmark",
    "发布",
    "量产",
    "架构",
    "模型",
    "芯片",
    "融资",
    "机器人",
    "具身",
    "agent",
    "vla",
    "humanoid",
    "gpu",
    "api",
)


def score_signal_quality(item: RawItemOut) -> tuple[float, str]:
    """Horizon 式 0-10 信号质量评分与降噪评估。"""
    score = 4.6
    reasons: list[str] = []

    if item.platform in HIGH_SIGNAL_PLATFORMS:
        score += 1.8
        reasons.append("高信噪比一线信源")

    if item.hot_score >= 85:
        score += 1.4
        reasons.append("高热扩散信号")
    elif item.hot_score >= 65:
        score += 0.8

    lower = f"{item.title} {item.summary}".lower()
    depth_hits = sum(1 for kw in TECH_DEPTH_KEYWORDS if kw in lower)
    if depth_hits >= 2:
        score += 1.3
        reasons.append("具备技术/产业深度")
    elif depth_hits == 1:
        score += 0.7

    if item.sub_sector:
        score += 0.5
        reasons.append(item.sub_sector)

    if len(item.summary.strip()) >= 24:
        score += 0.4

    if any(n in item.title for n in NOISE_PATTERNS):
        score -= 1.8
        reasons.append("标题情绪降权")

    final_score = round(max(1.0, min(10.0, score)), 1)
    return final_score, " · ".join(reasons[:3]) or "综合信号评估"


def build_daily_digest(
    database: Database = db,
    min_signal: float = 6.5,
    limit: int = 20,
) -> dict[str, Any]:
    """生成 Horizon 风格的《DAVYLAB 每日高信号情报精编简报》。"""
    now = datetime.now(timezone.utc)
    date_str = now.strftime("%Y-%m-%d")

    _, all_items = database.list_items(sort_by="hot_score", limit=180)
    scored: list[dict[str, Any]] = []
    for item in all_items:
        sig, reason = score_signal_quality(item)
        scored.append(
            {
                **item.model_dump(),
                "signal_score": sig,
                "signal_reason": reason,
            }
        )

    scored.sort(key=lambda x: (x["signal_score"], x["hot_score"]), reverse=True)
    high_signal = [x for x in scored if x["signal_score"] >= min_signal][:limit]
    if len(high_signal) < 5:
        high_signal = scored[: min(limit, len(scored))]

    us_ai = [x for x in scored if x.get("region") == "US"][:5]
    cn_ai = [x for x in scored if x.get("region") == "CN"][:5]
    embodied = [x for x in scored if x.get("sub_sector") == "具身智能与机器人"][:5]
    opensource = [
        x for x in scored if x.get("platform") in ("hackernews", "github_ai", "reddit_localllama", "reddit_robotics")
    ][:6]

    sources = registry.list_sources(database=database)
    ai_source_count = sum(1 for s in sources if s.source_id in (*AI_SOURCE_IDS, *HORIZON_SOURCE_IDS))

    headline = f"DAVYLAB 每日高信号情报早报（{date_str}）"
    executive_summary = (
        f"今日共扫描 {len(all_items)} 条全域与海外硬核信号，经 Horizon 0–10 降噪模型筛选出 "
        f"{len(high_signal)} 条高价值信号（≥{min_signal}分）：含美国 AI {len(us_ai)} 条、"
        f"中国 AI {len(cn_ai)} 条、具身智能 {len(embodied)} 条、开源/开发者热点 {len(opensource)} 条。"
    )

    md_lines = [
        f"# {headline}",
        "",
        f"> {executive_summary}",
        f"> 出品品牌：**DAVYLAB · Whimsy-Box × Horizon 融合雷达** ｜ AI/硬核信源：{ai_source_count} 个",
        "",
        "## 一、今日 Top 高信号精选（0–10 降噪评分）",
    ]
    for idx, it in enumerate(high_signal[:10], start=1):
        link = f"[{it['title']}]({it['url']})" if it.get("url") else it["title"]
        md_lines.append(
            f"{idx}. **`{it['signal_score']}/10`** {link} — `{it['platform']}` ({it['signal_reason']})"
        )

    if us_ai or cn_ai:
        md_lines.extend(["", "## 二、中美 AI 双轨速览"])
        if us_ai:
            md_lines.append("### 🇺🇸 美国前沿")
            for it in us_ai[:3]:
                md_lines.append(f"- **[{it['signal_score']}]** {it['title']} ({it['platform']})")
        if cn_ai:
            md_lines.append("### 🇨🇳 中国产业")
            for it in cn_ai[:3]:
                md_lines.append(f"- **[{it['signal_score']}]** {it['title']} ({it['platform']})")

    if embodied:
        md_lines.extend(["", "## 三、具身智能与人形机器人动态"])
        for it in embodied[:4]:
            md_lines.append(f"- **[{it['signal_score']}]** {it['title']} ({it['platform']})")

    if opensource:
        md_lines.extend(["", "## 四、Horizon 海外开发者与开源雷达（HN / GitHub / Reddit）"])
        for it in opensource[:5]:
            md_lines.append(f"- **[{it['signal_score']}]** {it['title']} — {it.get('summary', '')}")

    md_lines.extend(["", "---", "*Generated by **DAVYLAB · Whimsy-Box RADAR***"])

    return {
        "schema": "davylab.whimsybox.digest.v1",
        "brand": "DAVYLAB",
        "date": date_str,
        "generated_at": now.isoformat(),
        "headline": headline,
        "executive_summary": executive_summary,
        "min_signal": min_signal,
        "total_scanned": len(all_items),
        "high_signal_count": len(high_signal),
        "highlights": high_signal,
        "us_ai_top": us_ai,
        "cn_ai_top": cn_ai,
        "embodied_top": embodied,
        "opensource_top": opensource,
        "markdown": "\n".join(md_lines),
    }


async def push_digest_webhook(
    webhook_url: str,
    channel_type: str,
    digest: dict[str, Any],
) -> dict[str, Any]:
    """将每日高信号精编简报推送至飞书 / 企业微信 / Slack / 自定义 Webhook。"""
    ch = channel_type.lower().strip()
    md = digest["markdown"]

    if ch == "feishu":
        payload: dict[str, Any] = {
            "msg_type": "text",
            "content": {"text": f"{digest['headline']}\n\n{digest['executive_summary']}\n\n{md[:2400]}"},
        }
    elif ch == "wecom":
        payload = {
            "msgtype": "markdown",
            "markdown": {"content": md[:3800]},
        }
    elif ch == "slack":
        payload = {
            "text": f"*{digest['headline']}*\n{digest['executive_summary']}\n\n" + md[:2800],
        }
    else:
        payload = digest

    async with httpx.AsyncClient(timeout=httpx.Timeout(15.0)) as client:
        resp = await client.post(webhook_url, json=payload)
        return {
            "ok": 200 <= resp.status_code < 300,
            "status_code": resp.status_code,
            "channel_type": ch,
            "response_preview": resp.text[:300],
        }
