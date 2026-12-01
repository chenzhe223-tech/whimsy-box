from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.api import routes
from app.collectors import search_federated, social_deep
from app.collectors.base import make_item_hash, utc_now_iso
from app.db.database import Database
from app.main import app
from app.models.item import RawItemCreate


def test_l2_custom_feeds_live_search_and_deep_fetch(tmp_path: Path, monkeypatch) -> None:
    test_db = Database(db_path=tmp_path / "step4.db")
    test_db.init_db()
    monkeypatch.setattr(routes, "db", test_db)

    # Mock L2 RSS 抓取与 L3 联网搜索、公开网页抽取，避免单元测试依赖外网
    async def mock_rss_collect(self):
        now = utc_now_iso()
        return [
            RawItemCreate(
                item_hash=make_item_hash(self.platform, "公众号标杆深度：AI内容变现路径拆解", "https://mp.weixin.qq.com/s/demo1"),
                source_id=self.source_id,
                platform=self.platform,
                category=self.category,
                title="公众号标杆深度：AI内容变现路径拆解",
                summary="复盘十万加爆文标题结构与读者转发心理。",
                url="https://mp.weixin.qq.com/s/demo1",
                author=self.name,
                rank=1,
                hot_score=86.0,
                fetched_at=now,
            )
        ]

    async def mock_bing_search(client, query: str, limit: int = 15):
        now = utc_now_iso()
        return [
            RawItemCreate(
                item_hash=make_item_hash("live_news", f"{query} 行业最新政策落地", "https://example.com/live/1"),
                source_id="live_bing_news",
                platform="live_news",
                category="联网实时新闻",
                title=f"{query} 行业最新政策落地",
                summary="联网实时搜索补全的最新动态摘要。",
                url="https://example.com/live/1",
                author="Bing News",
                rank=1,
                hot_score=80.0,
                fetched_at=now,
            )
        ]

    monkeypatch.setattr(routes.RSSCollector, "collect", mock_rss_collect)
    monkeypatch.setattr(search_federated, "_search_bing_news_rss", mock_bing_search)

    with TestClient(app) as client:
        # 1. 添加并采集 L2 微信公众号标杆订阅源
        add_resp = client.post(
            "/api/feeds",
            json={
                "name": "商业深度标杆号（WeWe-RSS）",
                "platform": "wechat_mp",
                "category": "公众号标杆",
                "feed_url": "http://localhost:4000/feeds/MP_WXS_DEMO.atom",
            },
        )
        assert add_resp.status_code == 200
        feed_id = add_resp.json()["id"]

        feeds_list = client.get("/api/feeds").json()
        assert len(feeds_list) == 1

        collect_resp = client.post("/api/feeds/collect")
        assert collect_resp.status_code == 200
        assert collect_resp.json()[0]["status"] == "ok"
        assert collect_resp.json()[0]["inserted_count"] == 1

        # 2. 双轨联邦实时搜索（合并本地 + 联网补全）
        live_resp = client.post("/api/search/live", json={"query": "AI", "limit": 20})
        assert live_resp.status_code == 200
        live_data = live_resp.json()
        assert live_data["live_fetched_count"] == 1
        assert live_data["live_inserted_count"] == 1
        assert len(live_data["items"]) >= 2

        # 3. 强封闭社媒未配 TIKHUB_API_KEY 时，返回合规提示而非报错崩溃
        guard_hash = make_item_hash("xiaohongshu", "小红书测试笔记", "https://www.xiaohongshu.com/explore/123")
        guard_resp = client.post(
            "/api/deep/fetch",
            json={
                "item_hash": guard_hash,
                "platform": "xiaohongshu",
                "url": "https://www.xiaohongshu.com/explore/123",
                "title": "小红书测试笔记",
            },
        )
        assert guard_resp.status_code == 200
        assert guard_resp.json()["status"] == "needs_api_key"

        # 4. 读取持久化深挖结果
        get_note_resp = client.get(f"/api/deep/{guard_hash}")
        assert get_note_resp.status_code == 200
        assert get_note_resp.json()["provider"] == "policy_guard"

        # 5. HTML 正文提取工具函数单元测试
        html_sample = "<html><head><script>alert(1)</script></head><body><p>这是一段用于公众号深度选题核查的完整报道正文。</p><p>第二段补充了关键数据与行业趋势判断。</p></body></html>"
        extracted = social_deep.extract_readable_text(html_sample)
        assert "完整报道正文" in extracted
        assert "alert(1)" not in extracted

        # 6. 删除 L2 订阅源
        del_resp = client.delete(f"/api/feeds/{feed_id}")
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True
