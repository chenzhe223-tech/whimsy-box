from __future__ import annotations

from datetime import datetime, timezone

from app.collectors.ai_radar import classify_ai_region_and_sector
from app.collectors.rss_news import RSSCollector
from app.models.item import RawItemCreate


def compute_age_hours(iso_str: str | None) -> float | None:
    if not iso_str:
        return None
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return max(0.0, (datetime.now(timezone.utc) - dt).total_seconds() / 3600.0)
    except Exception:
        return None


class BreakingNewsCollector(RSSCollector):
    """全球与中文分钟级突发快讯采集器：强制过滤过期旧闻，并对近 6 小时重大突发加权。"""

    def __init__(
        self,
        source_id: str,
        name: str,
        platform: str,
        category: str,
        feed_url: str,
        default_region: str = "GLOBAL",
        description: str = "",
        max_items: int = 25,
        max_age_hours: float = 36.0,
    ) -> None:
        super().__init__(
            source_id=source_id,
            name=name,
            platform=platform,
            category=category,
            feed_url=feed_url,
            description=description,
            max_items=max_items,
        )
        self.default_region = default_region
        self.max_age_hours = max_age_hours

    def parse_feed(self, raw_xml: str) -> list[RawItemCreate]:
        raw_items = super().parse_feed(raw_xml)
        fresh: list[RawItemCreate] = []
        for item in raw_items:
            age_h = compute_age_hours(item.published_at)
            if age_h is not None and age_h > self.max_age_hours:
                continue

            # 突发时效加权：越新鲜权重越高，确保重大突发事件第一时间置顶
            if age_h is not None and age_h <= 3.0:
                boost = 28.0
            elif age_h is not None and age_h <= 8.0:
                boost = 20.0
            elif age_h is not None and age_h <= 18.0:
                boost = 12.0
            else:
                boost = 4.0

            item.hot_score = round(min(99.5, item.hot_score + boost), 2)

            is_ai, region, sub_sector = classify_ai_region_and_sector(
                item.title,
                item.summary,
                default_region=self.default_region,
                force_ai=False,
            )
            if is_ai:
                item.region = region
                item.sub_sector = sub_sector
            else:
                item.region = self.default_region

            item.metrics = {
                **item.metrics,
                "breaking": True,
                "age_hours": round(age_h, 2) if age_h is not None else None,
            }
            fresh.append(item)
        return fresh


def build_breaking_news_collectors() -> list[BreakingNewsCollector]:
    return [
        BreakingNewsCollector(
            source_id="breaking_gnews_cn",
            name="Google News · 中文实时头条",
            platform="gnews_cn",
            category="社会新闻",
            feed_url="https://news.google.com/rss?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
            default_region="CN",
            description="中文全网当日重大突发新闻与实时头条",
        ),
        BreakingNewsCollector(
            source_id="breaking_gnews_cn_biz",
            name="Google News · 中文财经突发",
            platform="gnews_cn_biz",
            category="财经资讯",
            feed_url="https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
            default_region="CN",
            description="中国与全球重大财经、股市、商界人物实时快讯",
        ),
        BreakingNewsCollector(
            source_id="breaking_gnews_world",
            name="Google News · 全球重大突发",
            platform="gnews_world",
            category="社会新闻",
            feed_url="https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en",
            default_region="US",
            description="全球重大突发事件、人物与国际头条（分钟级更新）",
        ),
        BreakingNewsCollector(
            source_id="breaking_gnews_world_biz",
            name="Google News · 全球财经快讯",
            platform="gnews_world_biz",
            category="财经资讯",
            feed_url="https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
            default_region="US",
            description="全球金融市场、科技巨头与重磅人物实时财经快讯",
        ),
        BreakingNewsCollector(
            source_id="breaking_bbc_world",
            name="BBC World · 全球突发要闻",
            platform="bbc_world",
            category="社会新闻",
            feed_url="https://feeds.bbci.co.uk/news/world/rss.xml",
            default_region="GLOBAL",
            description="BBC 全球权威实时突发新闻电讯",
        ),
        BreakingNewsCollector(
            source_id="breaking_gnews_cn_ent",
            name="Google News · 中文娱乐明星快讯",
            platform="gnews_cn_ent",
            category="娱乐综艺",
            feed_url="https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
            default_region="CN",
            description="明星动态、影视剧集、综艺八卦、演唱会与红毯实时娱乐快讯",
        ),
    ]
