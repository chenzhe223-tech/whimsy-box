from __future__ import annotations

import argparse
import html
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

USER_AGENT = "MERIDIAN-SkillRadar/1.0 (+https://github.com/chenzhe223-tech/whimsy-box)"

# 专注 AI Agent Skill / MCP / Claude Code / Codex / 自动化工作流
SEARCH_QUERIES: list[tuple[str, str]] = [
    ("topic:agent-skills stars:>=15 archived:false", "agent_skills"),
    ("topic:claude-code stars:>=30 archived:false", "claude_code"),
    ("topic:mcp-server stars:>=80 archived:false", "mcp_server"),
    ("topic:ai-agent stars:>=300 archived:false", "ai_agent"),
    ("topic:codex stars:>=30 archived:false", "codex"),
    ('"SKILL.md" stars:>=15 archived:false', "skill_md"),
    ("topic:llm-workflow stars:>=50 archived:false", "workflow"),
    ("智能体 OR 工作流 stars:>=120 archived:false", "cn_agent"),
    ("mcp OR claude skill 中文 stars:>=20 archived:false", "cn_skill"),
    ('("ui design" OR "design system" OR shadcn OR figma) (ai OR mcp OR skill OR agent OR generator) stars:>=60 archived:false', "track_ui_design"),
    ("topic:design-system stars:>=300 archived:false", "track_ui_design"),
    ('(remotion OR manim OR "motion graphics" OR ffmpeg OR timeline) (ai OR agent OR mcp OR skill OR video) stars:>=50 archived:false', "track_video_motion"),
    ("topic:remotion OR topic:manim stars:>=120 archived:false", "track_video_motion"),
    ('(comfyui OR flux OR "text-to-image" OR "image generation" OR lora) stars:>=150 archived:false', "track_image_gen"),
    ("topic:comfyui OR topic:text-to-image stars:>=200 archived:false", "track_image_gen"),
    ('("text-to-video" OR "image-to-video" OR "video generation" OR hunyuanvideo OR cogvideo OR kling OR sora) stars:>=100 archived:false', "track_video_gen"),
    ("topic:text-to-video OR topic:video-generation stars:>=120 archived:false", "track_video_gen"),
    ("(crawl4ai OR firecrawl OR browser-use OR scraper OR crawler OR rss) (ai OR llm OR mcp OR agent) stars:>=80 archived:false", "track_data_scraping"),
    ("爬虫 OR 采集 (ai OR mcp OR llm OR 信息) stars:>=40 archived:false", "track_data_scraping"),
]

SPECIAL_TRACK_RULES: list[tuple[str, tuple[str, ...]]] = [
    (
        "ui_design",
        (
            "ui", "ux", "figma", "design-system", "design system", "shadcn", "tailwind",
            "component", "wireframe", "storyboard", "prototype", "landing page", "stitch",
            "theme", "design", "前端", "界面", "组件", "设计系统", "设计",
        ),
    ),
    (
        "video_motion",
        (
            "remotion", "manim", "motion", "animation", "keyframe", "after effects",
            "lottie", "gsap", "three.js", "webgl", "shader", "subtitle", "caption",
            "ffmpeg", "capcut", "jianying", "video-edit", "video edit", "timeline",
            "transition", "kinetic", "动效", "动画", "剪辑", "字幕", "转场", "片头",
        ),
    ),
    (
        "image_gen",
        (
            "comfyui", "stable-diffusion", "stable diffusion", "flux", "midjourney",
            "sdxl", "lora", "controlnet", "text-to-image", "image-gen", "image generation",
            "imagen", "diffusion", "inpainting", "upscal", "poster", "infographic",
            "comic", "manga", "sticker", "生图", "文生图", "出图", "绘画", "海报", "漫画", "图像生成",
        ),
    ),
    (
        "video_gen",
        (
            "text-to-video", "image-to-video", "video-gen", "video generation", "sora",
            "kling", "veo", "runway", "wan2", "hunyuanvideo", "cogvideo", "mochi",
            "seedance", "hailuo", "ltx-video", "animatediff", "lip-sync", "lipsync",
            "digital human", "talking-head", "文生视频", "图生视频", "视频生成", "数字人", "口播", "可灵", "混元视频",
        ),
    ),
    (
        "data_scraping",
        (
            "crawl", "scrape", "scraping", "scraper", "crawler", "spider", "firecrawl",
            "crawl4ai", "playwright", "puppeteer", "selenium", "headless", "rss", "feed",
            "extractor", "markdownify", "browser-use", "web-search", "deep-research",
            "fetch", "monitor", "抓取", "爬虫", "采集", "情报", "监控", "订阅",
        ),
    ),
]

# 近 14 天新建高潜（用于冷启动周上升榜补充，明确标注为 new_repo_velocity 估算）
NEW_REPO_QUERIES: list[tuple[str, str]] = [
    ("(mcp OR agent OR skill OR claude OR codex) created:>={since} stars:>=10 archived:false", "rising_new"),
]

CN_ORGS = {
    "deepseek-ai",
    "qwenlm",
    "bytedance",
    "volcengine",
    "thudm",
    "zhipuai",
    "tencent",
    "tencentcloudbase",
    "alibaba",
    "aliyun",
    "modelscope",
    "baidu",
    "paddlepaddle",
    "openmmlab",
    "internlm",
    "01-ai",
    "moonshotai",
    "baichuan-inc",
    "stepfun-ai",
    "minimax-ai",
    "siliconflow",
    "langgenius",
    "labring",
    "infiniflow",
    "lobehub",
    "chatchat-space",
    "hiyouga",
    "datawhalechina",
    "bilibili",
    "meituan",
    "jd-opensource",
    "netease-youdao",
    "netease",
    "antgroup",
    "alipay",
    "huawei",
    "mindspore-ai",
    "xiaomi",
    "kuaishou",
    "xprobe",
    "coze-dev",
    "dify-ai",
    "astral-cn",
    "cherryhq",
    "thinking-machines-cn",
    "feishu",
    "dingtalk",
    "wechat-miniprogram",
    "opencompass",
    "shlab",
    "pjlab-adg",
    "caizf",
    "songquanpeng",
    "binary-husky",
    "yidadaa",
    "rockbenben",
    "pengzhile",
    "transitive-bullshit",
    "clash-verge-rev",
    "novuhq-cn",
    "zhayujie",
    "misterb",
    "fishaudio",
    "camenduru-cn",
    "netease-im",
}

SKILL_KEYWORDS = (
    "skill",
    "mcp",
    "agent",
    "claude",
    "codex",
    "cursor",
    "windsurf",
    "antigravity",
    "gemini",
    "copilot",
    "workflow",
    "automation",
    "prompt",
    "rag",
    "llm",
    "plugin",
    "tool",
    "cli",
    "智能体",
    "工作流",
    "插件",
    "提示词",
)

CJK_RE = re.compile(r"[\u4e00-\u9fff]")


def _github_headers() -> dict[str, str]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _http_get_text(url: str, headers: dict[str, str], timeout: int = 18) -> str:
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def _search_github(query: str, sort: str = "stars", per_page: int = 25) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode(
        {"q": query, "sort": sort, "order": "desc", "per_page": str(per_page)}
    )
    url = f"https://api.github.com/search/repositories?{params}"
    try:
        raw = _http_get_text(url, _github_headers(), timeout=20)
        data = json.loads(raw)
        return data.get("items", []) if isinstance(data, dict) else []
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")[:180]
        except Exception:
            pass
        print(f"[fetch_github_skills] WARN query={query[:48]!r} HTTP {exc.code}: {body}")
        return []
    except Exception as exc:
        print(f"[fetch_github_skills] WARN query={query[:48]!r} err={exc}")
        return []


def _fetch_github_trending_weekly() -> dict[str, int]:
    """Best-effort parse of GitHub Trending weekly stars."""
    out: dict[str, int] = {}
    url = "https://github.com/trending?since=weekly"
    try:
        doc = _http_get_text(
            url,
            {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
            },
            timeout=18,
        )
        articles = re.findall(r"<article\b[^>]*class=\"[^\"]*Box-row[^\"]*\"[^>]*>([\s\S]*?)</article>", doc)
        for art in articles:
            repo_m = re.search(r"<h2[^>]*>[\s\S]*?<a[^>]*href=\"/([A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+)\"", art)
            star_m = re.search(r"([\d,]+)\s+stars?\s+this\s+week", art, re.IGNORECASE)
            if repo_m and star_m:
                full_name = repo_m.group(1).strip().lower()
                stars_week = int(star_m.group(1).replace(",", ""))
                out[full_name] = stars_week
    except Exception as exc:
        print(f"[fetch_github_skills] WARN trending weekly unavailable: {exc}")
    return out


def _fetch_repo_detail(full_name: str) -> dict[str, Any] | None:
    url = f"https://api.github.com/repos/{urllib.parse.quote(full_name, safe='/')}"
    try:
        raw = _http_get_text(url, _github_headers(), timeout=15)
        data = json.loads(raw)
        return data if isinstance(data, dict) and data.get("full_name") else None
    except Exception:
        return None


def _classify_region(repo: dict[str, Any]) -> tuple[str, str]:
    owner_login = str((repo.get("owner") or {}).get("login") or "").strip().lower()
    desc = str(repo.get("description") or "")
    homepage = str(repo.get("homepage") or "").lower()
    topics = [str(t).lower() for t in (repo.get("topics") or [])]

    if owner_login in CN_ORGS:
        return "CN", f"命中已知中国开源团队/组织（{owner_login}）"
    if "gitee.com" in homepage or "gitee.com" in desc.lower() or "feishu.cn" in homepage:
        return "CN", "包含 Gitee / 飞书等国内站点入口"

    cjk_desc_count = len(CJK_RE.findall(desc))
    if cjk_desc_count >= 2:
        return "CN", "项目简介包含中文说明"

    if any(CJK_RE.search(t) or t in {"chinese", "zh-cn", "cn", "china"} for t in topics):
        return "CN", "主题标签含中文/中国社区标识"

    if any(tok in desc.lower() for tok in ("中文", "国产", "国内", "wechat", "weixin", "公众号", "小红书", "抖音", "bilibili", "feishu", "dingtalk")):
        return "CN", "简介涉及中文生态或国内平台"

    return "GLOBAL", "默认归入全球开源生态（未命中 CN 启发式特征）"


def _classify_special_tracks(repo: dict[str, Any], source_tags: set[str]) -> list[str]:
    text = f"{repo.get('name','')} {repo.get('description','')} {' '.join(repo.get('topics') or [])}".lower()
    tracks: list[str] = []
    for track_id, words in SPECIAL_TRACK_RULES:
        if f"track_{track_id}" in source_tags:
            tracks.append(track_id)
            continue
        for w in words:
            if len(w) <= 2:
                # 防止短词 "ui"/"ux" 误命中 "build"/"quick"/"guide" 等单词
                if re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", text):
                    tracks.append(track_id)
                    break
            elif w in text:
                tracks.append(track_id)
                break
    return tracks


def _classify_skill_kind(repo: dict[str, Any], source_tags: set[str]) -> str:
    text = f"{repo.get('name','')} {repo.get('description','')} {' '.join(repo.get('topics') or [])}".lower()
    if "mcp" in text or "mcp_server" in source_tags:
        return "MCP 工具"
    if "skill.md" in text or "agent-skills" in text or "agent_skills" in source_tags or "skill_md" in source_tags:
        return "Agent Skill"
    if "claude-code" in text or "claude_code" in source_tags or "codex" in text or "codex" in source_tags or "cursor" in text:
        return "编程智能体插件"
    if "workflow" in text or "automation" in text or "n8n" in text or "dify" in text or "工作流" in text:
        return "自动化工作流"
    if "rag" in text or "knowledge" in text or "memory" in text or "知识库" in text:
        return "知识库/RAG"
    if "agent" in text or "智能体" in text:
        return "AI Agent 框架"
    return "开源效率工具"


def _is_relevant_trending(repo: dict[str, Any]) -> bool:
    text = f"{repo.get('name','')} {repo.get('description','')} {' '.join(repo.get('topics') or [])}".lower()
    return any(k in text for k in SKILL_KEYWORDS)


def _days_since(iso_str: str | None, now: datetime) -> float:
    if not iso_str:
        return 999.0
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return max(0.25, (now - dt).total_seconds() / 86400.0)
    except Exception:
        return 999.0


def _load_history(history_path: Path) -> dict[str, dict[str, int]]:
    if not history_path.exists():
        return {}
    try:
        data = json.loads(history_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("snapshots"), dict):
            return data["snapshots"]
    except Exception:
        pass
    return {}


def _find_baseline_stars(
    snapshots: dict[str, dict[str, int]],
    today_str: str,
    target_key: str,
) -> tuple[int | None, str | None, int | None]:
    """Find best historical baseline preferring ~7 days ago (window 5-10 days)."""
    today_dt = datetime.strptime(today_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    candidates: list[tuple[int, str, int]] = []
    for day_str, mapping in snapshots.items():
        if day_str == today_str or not isinstance(mapping, dict):
            continue
        if target_key not in mapping:
            continue
        try:
            dt = datetime.strptime(day_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            age_days = (today_dt - dt).days
            if age_days >= 1:
                candidates.append((age_days, day_str, int(mapping[target_key])))
        except Exception:
            continue
    if not candidates:
        return None, None, None
    # Prefer closest to 7 days inside [5, 14]
    in_week = [c for c in candidates if 5 <= c[0] <= 14]
    chosen = min(in_week, key=lambda c: abs(c[0] - 7)) if in_week else max(candidates, key=lambda c: c[0])
    return chosen[2], chosen[1], chosen[0]


def _save_history(history_path: Path, snapshots: dict[str, dict[str, int]], today_str: str, current: dict[str, int]) -> None:
    snapshots[today_str] = current
    cutoff = (datetime.strptime(today_str, "%Y-%m-%d") - timedelta(days=21)).strftime("%Y-%m-%d")
    pruned = {k: v for k, v in sorted(snapshots.items()) if k >= cutoff}
    history_path.parent.mkdir(parents=True, exist_ok=True)
    history_path.write_text(
        json.dumps(
            {
                "schema": "davylab.whimsybox.skills_history.v1",
                "updated_at": datetime.now(timezone.utc).isoformat(),
                "snapshots": pruned,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def _normalize_repo(
    repo: dict[str, Any],
    source_tags: set[str],
    trending_weekly: dict[str, int],
    snapshots: dict[str, dict[str, int]],
    today_str: str,
    now: datetime,
) -> dict[str, Any]:
    full_name = str(repo.get("full_name") or "").strip()
    key = full_name.lower()
    stars = int(repo.get("stargazers_count") or 0)
    forks = int(repo.get("forks_count") or 0)
    open_issues = int(repo.get("open_issues_count") or 0)
    created_at = repo.get("created_at")
    pushed_at = repo.get("pushed_at")
    age_days = _days_since(created_at, now)
    pushed_days = _days_since(pushed_at, now)

    region, region_reason = _classify_region(repo)
    skill_kind = _classify_skill_kind(repo, source_tags)
    special_tracks = _classify_special_tracks(repo, source_tags)

    # Weekly growth calculation — strictly honest source attribution
    base_stars, base_day, span_days = _find_baseline_stars(snapshots, today_str, key)
    weekly_delta: int | None = None
    delta_source = "none"
    delta_note = "暂无历史基线（持续采集满 7 天后显示真实 Δ7d）"

    if base_stars is not None and span_days and span_days >= 1:
        raw_delta = max(0, stars - base_stars)
        if span_days >= 5:
            weekly_delta = round(raw_delta * (7.0 / span_days))
            delta_source = "snapshot_7d"
            delta_note = f"真实快照差分（基线 {base_day}，跨度 {span_days} 天）"
        elif key in trending_weekly:
            weekly_delta = trending_weekly[key]
            delta_source = "trending_weekly"
            delta_note = "GitHub Trending 本周实抓"
        else:
            weekly_delta = raw_delta
            delta_source = "snapshot_short"
            delta_note = f"短期快照差分（基线 {base_day}，跨度 {span_days} 天）"
    elif key in trending_weekly:
        weekly_delta = trending_weekly[key]
        delta_source = "trending_weekly"
        delta_note = "GitHub Trending 本周实抓"
    elif age_days <= 21.0:
        weekly_delta = round(stars / max(age_days, 1.0) * min(7.0, age_days))
        delta_source = "new_repo_velocity"
        delta_note = f"近 {int(round(age_days))} 天新建仓库增速折算（估算）"

    growth_pct = None
    if weekly_delta is not None and stars > weekly_delta and (stars - weekly_delta) >= 5:
        growth_pct = round(weekly_delta / (stars - weekly_delta) * 100.0, 1)

    recency_bonus = 18.0 if pushed_days <= 7 else 12.0 if pushed_days <= 30 else 5.0 if pushed_days <= 90 else -6.0
    fork_ratio = (forks / stars) if stars > 0 else 0.0
    global_score = round(
        min(99.9, (stars ** 0.28) * 6.5 + recency_bonus + min(14.0, fork_ratio * 45.0)),
        1,
    )

    owner = repo.get("owner") or {}
    lic = repo.get("license") or {}
    topics = [str(t) for t in (repo.get("topics") or [])][:10]

    return {
        "full_name": full_name,
        "name": str(repo.get("name") or full_name.split("/")[-1]),
        "owner_login": str(owner.get("login") or ""),
        "owner_avatar": str(owner.get("avatar_url") or ""),
        "html_url": str(repo.get("html_url") or f"https://github.com/{full_name}"),
        "homepage": str(repo.get("homepage") or ""),
        "description": html.unescape(str(repo.get("description") or "")).strip(),
        "language": str(repo.get("language") or "Multi/Markdown"),
        "license": str(lic.get("spdx_id") or lic.get("name") or "未标注"),
        "topics": topics,
        "stars": stars,
        "forks": forks,
        "open_issues": open_issues,
        "created_at": created_at,
        "pushed_at": pushed_at,
        "age_days": round(age_days, 1),
        "region": region,
        "region_reason": region_reason,
        "skill_kind": skill_kind,
        "special_tracks": special_tracks,
        "source_tags": sorted(source_tags),
        "stars_7d_delta": weekly_delta,
        "stars_7d_pct": growth_pct,
        "delta_source": delta_source,
        "delta_note": delta_note,
        "global_score": global_score,
    }


def fetch_and_export(out_dir: Path, max_items: int = 120, include_trending: bool = True) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")
    since_14d = (now - timedelta(days=14)).strftime("%Y-%m-%d")

    repo_map: dict[str, dict[str, Any]] = {}
    tags_map: dict[str, set[str]] = {}

    def ingest(items: list[dict[str, Any]], tag: str) -> None:
        for raw in items:
            full_name = str(raw.get("full_name") or "").strip()
            if not full_name:
                continue
            key = full_name.lower()
            prev = repo_map.get(key)
            if prev is None or int(raw.get("stargazers_count") or 0) > int(prev.get("stargazers_count") or 0):
                repo_map[key] = raw
            tags_map.setdefault(key, set()).add(tag)

    for q, tag in SEARCH_QUERIES:
        ingest(_search_github(q, sort="stars", per_page=25), tag)

    for tpl, tag in NEW_REPO_QUERIES:
        ingest(_search_github(tpl.format(since=since_14d), sort="stars", per_page=25), tag)

    trending_weekly: dict[str, int] = {}
    if include_trending:
        trending_weekly = _fetch_github_trending_weekly()
        # Try enriching top trending repos not already captured
        missing_trending = [fn for fn in trending_weekly.keys() if fn not in repo_map][:12]
        for fn in missing_trending:
            detail = _fetch_repo_detail(fn)
            if detail and _is_relevant_trending(detail):
                ingest([detail], "trending_weekly")

    history_path = out_dir / "skills_history.json"
    snapshots = _load_history(history_path)

    normalized = [
        _normalize_repo(repo, tags_map.get(key, set()), trending_weekly, snapshots, today_str, now)
        for key, repo in repo_map.items()
    ]

    # Sort Global Top, Rising Top, and top entries per specialized track
    by_stars = sorted(normalized, key=lambda x: (x["stars"], x["global_score"]), reverse=True)
    by_rising = sorted(
        normalized,
        key=lambda x: (
            1 if x["stars_7d_delta"] is not None else 0,
            x["stars_7d_delta"] if x["stars_7d_delta"] is not None else -1,
            x["stars"],
        ),
        reverse=True,
    )

    chosen_keys: set[str] = set()
    final_items: list[dict[str, Any]] = []
    track_buckets = [
        [it for it in by_stars if tid in it.get("special_tracks", [])][:20]
        for tid, _ in SPECIAL_TRACK_RULES
    ]
    for lst in (*track_buckets, by_stars[:90], by_rising[:60]):
        for it in lst:
            k = it["full_name"].lower()
            if k in chosen_keys:
                continue
            chosen_keys.add(k)
            final_items.append(it)
            if len(final_items) >= max_items:
                break
        if len(final_items) >= max_items:
            break

    final_items.sort(key=lambda x: (x["stars"], x["global_score"]), reverse=True)

    out_file = out_dir / "skills.json"
    if not final_items and out_file.exists():
        print("[fetch_github_skills] WARN fetched 0 repos; keeping existing snapshot intact.")
        return json.loads(out_file.read_text(encoding="utf-8"))

    current_stars = {it["full_name"].lower(): int(it["stars"]) for it in final_items}
    if final_items:
        _save_history(history_path, snapshots, today_str, current_stars)

    has_real_7d = any(it["delta_source"] == "snapshot_7d" for it in final_items)
    has_trending = any(it["delta_source"] == "trending_weekly" for it in final_items)
    cn_count = sum(1 for it in final_items if it["region"] == "CN")
    global_count = len(final_items) - cn_count

    payload: dict[str, Any] = {
        "schema": "davylab.whimsybox.skills.v1",
        "brand": "DAVYLAB",
        "generated_at": now.isoformat(),
        "data_source": "github_actions_snapshot",
        "scope": "ai-agent-skills-mcp-workflows",
        "history_days_count": len(snapshots) + (0 if today_str in snapshots else 1),
        "weekly_delta_mode": (
            "snapshot_7d"
            if has_real_7d
            else "trending_weekly"
            if has_trending
            else "new_repo_velocity"
        ),
        "counts": {
            "total": len(final_items),
            "cn": cn_count,
            "global": global_count,
            "with_weekly_delta": sum(1 for it in final_items if it["stars_7d_delta"] is not None),
            "by_track": {
                tid: sum(1 for it in final_items if tid in it.get("special_tracks", []))
                for tid, _ in SPECIAL_TRACK_RULES
            },
        },
        "items": final_items,
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[fetch_github_skills] Exported {len(final_items)} repos to {out_file} "
        f"(CN={cn_count}, GLOBAL={global_count}, trending_hits={len(trending_weekly)}, "
        f"weekly_mode={payload['weekly_delta_mode']})"
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch GitHub Open-Source Skill Star Board snapshot.")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "frontend" / "public" / "api" / "v1",
    )
    parser.add_argument("--max-items", type=int, default=180)
    parser.add_argument("--no-trending", action="store_true")
    args = parser.parse_args()
    fetch_and_export(args.out, max_items=args.max_items, include_trending=not args.no_trending)


if __name__ == "__main__":
    main()
