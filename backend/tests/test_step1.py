from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.api import routes
from app.collectors.base import BaseCollector, make_item_hash, utc_now_iso
from app.collectors.hot_boards import DouyinHotCollector, WeiboHotCollector
from app.collectors.registry import CollectorRegistry
from app.collectors.rss_news import RSSCollector
from app.db.database import Database
from app.main import app
from app.models.item import RawItemCreate


class DummyCollector(BaseCollector):
    source_id = "dummy_finance"
    name = "模拟财经源"
    platform = "finance_mock"
    category = "财经资讯"
    tier = "L1"
    description = "单元测试用模拟信源"

    async def collect(self) -> list[RawItemCreate]:
        now = utc_now_iso()
        return [
            RawItemCreate(
                item_hash=make_item_hash(self.platform, "新能源车企降价潮冲击产业链", "https://example.com/1"),
                source_id=self.source_id,
                platform=self.platform,
                category=self.category,
                title="新能源车企降价潮冲击产业链",
                summary="多家车企宣布新一轮价格调整，供应链利润承压。",
                url="https://example.com/1",
                rank=1,
                hot_score=92.5,
                metrics={"likes": 1200},
                fetched_at=now,
            ),
            RawItemCreate(
                item_hash=make_item_hash(self.platform, "AI Agent 赋能自媒体选题工作流", "https://example.com/2"),
                source_id=self.source_id,
                platform=self.platform,
                category="科技资讯",
                title="AI Agent 赋能自媒体选题工作流",
                summary="公众号与视频号创作者引入自动化热点趋势分析。",
                url="https://example.com/2",
                rank=2,
                hot_score=88.0,
                metrics={"likes": 850},
                fetched_at=now,
            ),
        ]


def test_rss_and_hot_board_parsers() -> None:
    rss = RSSCollector(
        source_id="rss_test",
        name="测试RSS",
        platform="test_rss",
        category="社会新闻",
        feed_url="https://example.com/rss.xml",
    )
    xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Test</title>
      <item>
        <title>城市更新政策出台</title>
        <link>https://example.com/news/1</link>
        <description>&lt;p&gt;多地推进老旧小区改造&lt;/p&gt;</description>
        <pubDate>Mon, 30 Nov 2026 04:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""
    rss_items = rss.parse_feed(xml)
    assert len(rss_items) == 1
    assert rss_items[0].title == "城市更新政策出台"
    assert rss_items[0].summary == "多地推进老旧小区改造"
    assert rss_items[0].published_at is not None

    weibo_items = WeiboHotCollector().parse_payload(
        {
            "data": {
                "realtime": [
                    {"word": "某综艺总决赛", "num": 2500000, "category": "综艺"},
                    {"word": "全国寒潮预警", "num": 1800000, "category": "社会"},
                ]
            }
        }
    )
    assert len(weibo_items) == 2
    assert weibo_items[0].category == "娱乐综艺"
    assert weibo_items[1].category == "社媒热榜"

    douyin_items = DouyinHotCollector().parse_payload(
        {"word_list": [{"word": "冬季露营新玩法", "hot_value": 9800000}]}
    )
    assert len(douyin_items) == 1
    assert douyin_items[0].platform == "douyin"


def test_db_and_api_end_to_end(tmp_path: Path, monkeypatch) -> None:
    test_db = Database(db_path=tmp_path / "test.db")
    test_db.init_db()
    test_registry = CollectorRegistry([DummyCollector()])

    monkeypatch.setattr(routes, "db", test_db)
    monkeypatch.setattr(routes, "registry", test_registry)

    with TestClient(app) as client:
        # 1. Health check
        resp = client.get("/api/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"

        # 2. Trigger collection twice to verify deduplication
        run1 = client.post("/api/collect/run")
        assert run1.status_code == 200
        data1 = run1.json()
        assert data1[0]["status"] == "ok"
        assert data1[0]["fetched_count"] == 2
        assert data1[0]["inserted_count"] == 2

        run2 = client.post("/api/collect/run")
        assert run2.status_code == 200
        assert run2.json()[0]["inserted_count"] == 0

        # 3. List sources
        sources = client.get("/api/sources").json()
        assert len(sources) == 1
        assert sources[0]["last_status"] == "ok"
        assert sources[0]["last_count"] == 2

        # 4. List & filter items
        items_resp = client.get("/api/items", params={"category": "财经资讯", "sort_by": "hot_score"}).json()
        assert items_resp["total"] == 1
        assert "新能源车企" in items_resp["items"][0]["title"]

        # 5. Search Chinese and English keywords
        cn_search = client.get("/api/search", params={"q": "产业链"}).json()
        assert cn_search["total"] == 1
        assert "新能源车企" in cn_search["items"][0]["title"]

        en_search = client.get("/api/search", params={"q": "AI Agent"}).json()
        assert en_search["total"] == 1
        assert "自媒体" in en_search["items"][0]["title"]

        # 6. Stats
        stats = client.get("/api/stats").json()
        assert stats["total_items"] == 2
        assert stats["by_platform"]["finance_mock"] == 2
