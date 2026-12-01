from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from app.api import routes
from app.collectors.base import make_item_hash
from app.db.database import Database
from app.engine.scorer import rebuild_topic_clusters
from app.main import app
from app.models.item import RawItemCreate


def test_cross_platform_clustering_and_5d_scoring(tmp_path: Path, monkeypatch) -> None:
    test_db = Database(db_path=tmp_path / "step3.db")
    test_db.init_db()
    monkeypatch.setattr(routes, "db", test_db)

    now = datetime.now(timezone.utc)
    t_10h_ago = (now - timedelta(hours=10)).isoformat()
    t_4h_ago = (now - timedelta(hours=4)).isoformat()
    t_1h_ago = (now - timedelta(hours=1)).isoformat()

    # 同一话题跨 3 个平台发酵（进入 6-18h 黄金窗口）
    items = [
        RawItemCreate(
            item_hash=make_item_hash("weibo", "新能源车企新一轮降价潮引发热议", "https://weibo.com/1"),
            source_id="hot_weibo",
            platform="weibo",
            category="社媒热榜",
            title="新能源车企新一轮降价潮引发热议",
            summary="车主维权与准车主观望争议不断。",
            url="https://weibo.com/1",
            rank=12,
            hot_score=74.0,
            published_at=t_10h_ago,
            fetched_at=t_10h_ago,
        ),
        RawItemCreate(
            item_hash=make_item_hash("douyin", "新能源车企降价潮冲击产业链", "https://douyin.com/1"),
            source_id="hot_douyin",
            platform="douyin",
            category="短视频热榜",
            title="新能源车企降价潮冲击产业链",
            summary="多家门店客流暴涨，供应链利润承压！",
            url="https://douyin.com/1",
            rank=3,
            hot_score=89.5,
            published_at=t_4h_ago,
            fetched_at=t_4h_ago,
        ),
        RawItemCreate(
            item_hash=make_item_hash("huxiu", "新能源车企降价潮背后：产业链利润重塑", "https://huxiu.com/1"),
            source_id="rss_huxiu",
            platform="huxiu",
            category="财经资讯",
            title="新能源车企降价潮背后：产业链利润重塑",
            summary="深度解析新能源车企价格战对消费与供应链的长期影响。",
            url="https://huxiu.com/1",
            rank=2,
            hot_score=84.0,
            published_at=t_1h_ago,
            fetched_at=t_1h_ago,
        ),
        # 另一个完全不相关的话题（单平台萌芽期）
        RawItemCreate(
            item_hash=make_item_hash("bilibili", "春季户外徒步轻量化装备测评", "https://bilibili.com/1"),
            source_id="hot_bilibili",
            platform="bilibili",
            category="娱乐综艺",
            title="春季户外徒步轻量化装备测评",
            summary="新手入门露营与徒步背包清单分享。",
            url="https://bilibili.com/1",
            rank=18,
            hot_score=52.0,
            published_at=t_1h_ago,
            fetched_at=t_1h_ago,
        ),
    ]
    test_db.upsert_items(items)

    # 模拟第二次快照，排名跃升 + 热度上涨，验证加速度加分
    test_db.upsert_items(
        [
            RawItemCreate(
                item_hash=make_item_hash("weibo", "新能源车企新一轮降价潮引发热议", "https://weibo.com/1"),
                source_id="hot_weibo",
                platform="weibo",
                category="社媒热榜",
                title="新能源车企新一轮降价潮引发热议",
                summary="车主维权与准车主观望争议不断。",
                url="https://weibo.com/1",
                rank=2,
                hot_score=93.0,
                published_at=t_10h_ago,
                fetched_at=t_1h_ago,
            )
        ]
    )

    rebuild = rebuild_topic_clusters(database=test_db, hours=48)
    assert rebuild.processed_items == 4
    assert rebuild.cluster_count == 2
    assert rebuild.golden_window_count == 1

    with TestClient(app) as client:
        resp = client.get("/api/clusters")
        assert resp.status_code == 200
        body = resp.json()
        assert body["total"] == 2

        top_cluster = body["clusters"][0]
        assert top_cluster["platform_count"] == 3
        assert top_cluster["first_platform"] == "weibo"
        assert top_cluster["platforms"] == ["weibo", "douyin", "huxiu"]
        assert top_cluster["window_stage"] == "黄金窗口"
        assert top_cluster["total_score"] > body["clusters"][1]["total_score"]

        # 筛选黄金窗口
        golden_resp = client.get("/api/clusters", params={"window_stage": "黄金窗口"}).json()
        assert golden_resp["total"] == 1

        # 详情接口应包含全部 3 条跨平台来源
        detail = client.get(f"/api/clusters/{top_cluster['id']}").json()
        assert len(detail["items"]) == 3
        assert len(detail["spread_path"]) == 3
