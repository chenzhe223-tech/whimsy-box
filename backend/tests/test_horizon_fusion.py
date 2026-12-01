from __future__ import annotations

from pathlib import Path

from app.collectors.base import make_item_hash, utc_now_iso
from app.db.database import Database
from app.engine.horizon_digest import build_daily_digest, score_signal_quality
from app.models.item import RawItemCreate


def test_horizon_signal_scoring_and_daily_digest(tmp_path: Path) -> None:
    test_db = Database(tmp_path / "horizon_test.db")
    test_db.init_db()

    now = utc_now_iso()
    items = [
        RawItemCreate(
            item_hash=make_item_hash("hackernews", "Open-source VLA humanoid robot model benchmark", "https://news.ycombinator.com/1"),
            source_id="horizon_hn",
            platform="hackernews",
            category="AI与具身智能",
            title="Open-source VLA humanoid robot model benchmark released",
            summary="HN 评分 620 · 评论 180 · 具身智能开源架构突破",
            url="https://news.ycombinator.com/1",
            hot_score=91.5,
            region="US",
            sub_sector="具身智能与机器人",
            fetched_at=now,
        ),
        RawItemCreate(
            item_hash=make_item_hash("weibo", "震惊！千万别错过这个瓜", "https://weibo.com/2"),
            source_id="hot_weibo",
            platform="weibo",
            category="娱乐综艺",
            title="震惊！千万别错过这个瓜",
            summary="吃瓜",
            url="https://weibo.com/2",
            hot_score=40.0,
            fetched_at=now,
        ),
    ]
    test_db.upsert_items(items)
    _, stored = test_db.list_items(limit=10)
    hn_item = next(i for i in stored if i.platform == "hackernews")
    noise_item = next(i for i in stored if i.platform == "weibo")

    hn_score, _ = score_signal_quality(hn_item)
    noise_score, _ = score_signal_quality(noise_item)
    assert hn_score >= 8.5
    assert noise_score < 5.0

    digest = build_daily_digest(database=test_db, min_signal=7.0, limit=10)
    assert digest["brand"] == "DAVYLAB"
    assert digest["high_signal_count"] >= 1
    assert "DAVYLAB" in digest["markdown"]
    assert len(digest["opensource_top"]) == 1
