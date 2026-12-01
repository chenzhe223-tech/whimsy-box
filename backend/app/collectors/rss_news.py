from __future__ import annotations

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import feedparser

from app.collectors.base import BaseCollector, clean_html, make_item_hash, utc_now_iso
from app.models.item import RawItemCreate


def _parse_pub_date(entry: dict) -> str | None:
    for key in ("published", "updated"):
        raw = entry.get(key)
        if not raw:
            continue
        try:
            dt = parsedate_to_datetime(raw)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).isoformat()
        except Exception:
            pass
    for key in ("published_parsed", "updated_parsed"):
        parsed = entry.get(key)
        if parsed:
            try:
                dt = datetime(*parsed[:6], tzinfo=timezone.utc)
                return dt.isoformat()
            except Exception:
                pass
    return None


class RSSCollector(BaseCollector):
    def __init__(
        self,
        source_id: str,
        name: str,
        platform: str,
        category: str,
        feed_url: str,
        description: str = "",
        max_items: int = 30,
    ) -> None:
        self.source_id = source_id
        self.name = name
        self.platform = platform
        self.category = category
        self.feed_url = feed_url
        self.description = description
        self.max_items = max_items
        self.tier = "L1"

    def parse_feed(self, raw_xml: str) -> list[RawItemCreate]:
        parsed = feedparser.parse(raw_xml)
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []

        for idx, entry in enumerate(parsed.entries[: self.max_items], start=1):
            title = (entry.get("title") or "").strip()
            if not title:
                continue
            link = (entry.get("link") or "").strip()
            summary = clean_html(entry.get("summary") or entry.get("description") or "")
            author = (entry.get("author") or self.name).strip()
            pub_at = _parse_pub_date(entry)

            # RSS 无原生互动值时按位次赋予基础初始热度，便于后续趋势模型加权
            base_score = round(max(10.0, 65.0 - idx * 1.2), 2)
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, link),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title,
                    summary=summary,
                    url=link,
                    author=author,
                    rank=idx,
                    hot_score=base_score,
                    metrics={"feed_url": self.feed_url},
                    published_at=pub_at,
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            resp = await client.get(self.feed_url)
            resp.raise_for_status()
            return self.parse_feed(resp.text)


def build_default_rss_collectors() -> list[RSSCollector]:
    return [
        RSSCollector(
            source_id="rss_36kr",
            name="36氪资讯",
            platform="36kr",
            category="科技资讯",
            feed_url="https://36kr.com/feed",
            description="科技、商业与创投深度资讯",
        ),
        RSSCollector(
            source_id="rss_sspai",
            name="少数派",
            platform="sspai",
            category="科技资讯",
            feed_url="https://sspai.com/feed",
            description="效率工具、数字生活与科技选题参考",
        ),
        RSSCollector(
            source_id="rss_huxiu",
            name="虎嗅网",
            platform="huxiu",
            category="财经资讯",
            feed_url="https://www.huxiu.com/rss/0.xml",
            description="商业评论、消费财经与行业深度观察",
        ),
        RSSCollector(
            source_id="rss_chinanews_society",
            name="中国新闻网·社会",
            platform="chinanews",
            category="社会新闻",
            feed_url="https://www.chinanews.com.cn/rss/society.xml",
            description="权威社会新闻信源，用于事件事实核验",
        ),
        RSSCollector(
            source_id="rss_chinanews_finance",
            name="中国新闻网·财经",
            platform="chinanews_finance",
            category="财经资讯",
            feed_url="https://www.chinanews.com.cn/rss/finance.xml",
            description="宏观经济与权威财经要闻",
        ),
        RSSCollector(
            source_id="rss_chinanews_ent",
            name="中国新闻网·文娱",
            platform="chinanews_ent",
            category="娱乐综艺",
            feed_url="https://www.chinanews.com.cn/rss/culture.xml",
            description="文化与娱乐动态权威资讯",
        ),
    ]
