from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from app.collectors.ai_radar import classify_ai_region_and_sector
from app.collectors.base import BaseCollector, make_item_hash, utc_now_iso
from app.models.item import RawItemCreate


class HackerNewsCollector(BaseCollector):
    source_id = "horizon_hn"
    name = "Hacker News · 硅谷开发者热榜"
    platform = "hackernews"
    category = "AI与具身智能"
    tier = "L1"
    description = "Horizon 融合信源：Hacker News 高信号技术、AI 与开源趋势"

    async def collect(self) -> list[RawItemCreate]:
        fetched_at = utc_now_iso()
        async with self.create_client() as client:
            ids_resp = await client.get("https://hacker-news.firebaseio.com/v0/topstories.json")
            ids_resp.raise_for_status()
            story_ids = ids_resp.json()[:24]

            async def fetch_story(sid: int) -> dict | None:
                try:
                    r = await client.get(f"https://hacker-news.firebaseio.com/v0/item/{sid}.json")
                    if r.status_code == 200:
                        return r.json()
                except Exception:
                    return None
                return None

            stories = await asyncio.gather(*(fetch_story(sid) for sid in story_ids))

        items: list[RawItemCreate] = []
        for rank, st in enumerate((s for s in stories if s and s.get("title")), start=1):
            title = str(st.get("title", "")).strip()
            url = str(st.get("url") or f"https://news.ycombinator.com/item?id={st.get('id')}").strip()
            score = int(st.get("score") or 0)
            comments = int(st.get("descendants") or 0)
            is_ai, region, sub_sector = classify_ai_region_and_sector(
                title, "", default_region="US", force_ai=False
            )
            pub_ts = st.get("time")
            pub_iso = (
                datetime.fromtimestamp(int(pub_ts), tz=timezone.utc).isoformat()
                if pub_ts
                else None
            )
            hot_score = round(min(98.0, 52.0 + min(score, 800) * 0.045 + min(comments, 400) * 0.025), 2)
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category="AI与具身智能" if is_ai else "科技资讯",
                    title=title,
                    summary=f"HN 评分 {score} · 评论 {comments}",
                    url=url,
                    author=str(st.get("by") or "hn"),
                    rank=rank,
                    hot_score=hot_score,
                    metrics={"hn_score": score, "comments": comments},
                    region=region or "US",
                    sub_sector=sub_sector or ("AI应用与生态" if is_ai else ""),
                    published_at=pub_iso,
                    fetched_at=fetched_at,
                )
            )
        return items


class RedditAiCollector(BaseCollector):
    def __init__(
        self,
        source_id: str,
        name: str,
        subreddit: str,
        default_sector: str = "大模型与Agent",
    ) -> None:
        self.source_id = source_id
        self.name = name
        self.platform = f"reddit_{subreddit.lower()}"
        self.category = "AI与具身智能"
        self.tier = "L1"
        self.subreddit = subreddit
        self.default_sector = default_sector
        self.description = f"Horizon 融合信源：Reddit r/{subreddit} 全球一线技术与社区讨论"

    async def collect(self) -> list[RawItemCreate]:
        fetched_at = utc_now_iso()
        url = f"https://www.reddit.com/r/{self.subreddit}/hot.json?limit=15"
        async with self.create_client() as client:
            resp = await client.get(
                url,
                headers={"User-Agent": "WhimsyBoxRadar/1.0 (by DAVYLAB)"},
            )
            resp.raise_for_status()
            data = resp.json()

        children = data.get("data", {}).get("children", [])
        items: list[RawItemCreate] = []
        for rank, entry in enumerate(children, start=1):
            post = entry.get("data") or {}
            title = str(post.get("title") or "").strip()
            if not title or post.get("stickied"):
                continue
            permalink = post.get("permalink") or ""
            post_url = f"https://www.reddit.com{permalink}" if permalink else str(post.get("url") or "")
            ups = int(post.get("ups") or 0)
            num_comments = int(post.get("num_comments") or 0)
            selftext = str(post.get("selftext") or "").strip()[:180]
            _, region, sub_sector = classify_ai_region_and_sector(
                title, selftext, default_region="GLOBAL", force_ai=True
            )
            if sub_sector == "AI应用与生态" and self.default_sector:
                sub_sector = self.default_sector
            created_utc = post.get("created_utc")
            pub_iso = (
                datetime.fromtimestamp(float(created_utc), tz=timezone.utc).isoformat()
                if created_utc
                else None
            )
            hot_score = round(min(96.0, 50.0 + min(ups, 1500) * 0.024 + min(num_comments, 300) * 0.03), 2)
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, post_url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title,
                    summary=selftext or f"r/{self.subreddit} · {ups} 赞 · {num_comments} 评论",
                    url=post_url,
                    author=str(post.get("author") or f"r/{self.subreddit}"),
                    rank=rank,
                    hot_score=hot_score,
                    metrics={"ups": ups, "comments": num_comments, "subreddit": self.subreddit},
                    region=region,
                    sub_sector=sub_sector,
                    published_at=pub_iso,
                    fetched_at=fetched_at,
                )
            )
        return items


class GitHubTrendingAiCollector(BaseCollector):
    source_id = "horizon_github_ai"
    name = "GitHub Trending · AI 与具身开源雷达"
    platform = "github_ai"
    category = "AI与具身智能"
    tier = "L1"
    description = "Horizon 融合信源：近期高星活跃的 AI / LLM / Robotics 开源项目"

    async def collect(self) -> list[RawItemCreate]:
        fetched_at = utc_now_iso()
        since_date = (datetime.now(timezone.utc) - timedelta(days=14)).strftime("%Y-%m-%d")
        query = f"(topic:llm OR topic:ai-agents OR topic:robotics OR topic:embodied-ai) pushed:>={since_date}"
        async with self.create_client() as client:
            resp = await client.get(
                "https://api.github.com/search/repositories",
                params={"q": query, "sort": "stars", "order": "desc", "per_page": 15},
                headers={"Accept": "application/vnd.github+json"},
            )
            resp.raise_for_status()
            repos = resp.json().get("items", [])

        items: list[RawItemCreate] = []
        for rank, repo in enumerate(repos, start=1):
            full_name = str(repo.get("full_name") or "").strip()
            desc = str(repo.get("description") or "").strip()
            if not full_name:
                continue
            title = f"{full_name}: {desc}" if desc else full_name
            html_url = str(repo.get("html_url") or "").strip()
            stars = int(repo.get("stargazers_count") or 0)
            lang = str(repo.get("language") or "Code")
            _, region, sub_sector = classify_ai_region_and_sector(
                title, desc, default_region="GLOBAL", force_ai=True
            )
            hot_score = round(min(97.0, 56.0 + min(stars, 50000) * 0.0008), 2)
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, full_name, html_url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title[:180],
                    summary=f"GitHub ⭐ {stars:,} · {lang} · {desc[:120]}",
                    url=html_url,
                    author=str((repo.get("owner") or {}).get("login") or "github"),
                    rank=rank,
                    hot_score=hot_score,
                    metrics={"stars": stars, "language": lang},
                    region=region,
                    sub_sector=sub_sector,
                    published_at=repo.get("pushed_at"),
                    fetched_at=fetched_at,
                )
            )
        return items


def build_horizon_collectors() -> list[BaseCollector]:
    return [
        HackerNewsCollector(),
        RedditAiCollector(
            source_id="horizon_reddit_localllama",
            name="Reddit r/LocalLLaMA · 开源模型",
            subreddit="LocalLLaMA",
            default_sector="大模型与Agent",
        ),
        RedditAiCollector(
            source_id="horizon_reddit_robotics",
            name="Reddit r/robotics · 具身机器人",
            subreddit="robotics",
            default_sector="具身智能与机器人",
        ),
        GitHubTrendingAiCollector(),
    ]


HORIZON_SOURCE_IDS: list[str] = [c.source_id for c in build_horizon_collectors()]
