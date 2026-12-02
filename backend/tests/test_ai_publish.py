from __future__ import annotations

from pathlib import Path

from app.collectors.ai_radar import (
    AiRSSCollector,
    classify_ai_region_and_sector,
    refine_item_category,
)
from app.collectors.base import make_item_hash, utc_now_iso
from app.db.database import Database
from app.models.item import RawItemCreate


def test_ai_region_and_sector_classification() -> None:
    is_ai, reg, sec = classify_ai_region_and_sector(
        "Tesla Optimus Gen-3 humanoid robot demonstrates dexterous manipulation"
    )
    assert is_ai is True
    assert reg == "US"
    assert sec == "具身智能与机器人"

    is_ai2, reg2, sec2 = classify_ai_region_and_sector(
        "宇树科技发布新一代人形机器人，具身智能量产加速"
    )
    assert is_ai2 is True
    assert reg2 == "CN"
    assert sec2 == "具身智能与机器人"

    is_ai3, reg3, sec3 = classify_ai_region_and_sector(
        "DeepSeek 开源新一代推理大模型，引发硅谷关注"
    )
    assert is_ai3 is True
    assert reg3 == "CN"
    assert sec3 == "大模型与Agent"

    is_ai4, reg4, sec4 = classify_ai_region_and_sector(
        "NVIDIA Blackwell B200 GPU supply ramps up for AI datacenters"
    )
    assert is_ai4 is True
    assert reg4 == "US"
    assert sec4 == "算力芯片与产业"

    is_ai5, _, _ = classify_ai_region_and_sector("周末公园郁金香盛开吸引游客打卡")
    assert is_ai5 is False

    # 娱乐整活与数码测评不应混入 AI 产业或错误频道
    is_meme_ai, _, _ = classify_ai_region_and_sector("灭霸吐槽老师，结果全校都听见了【AI整活放映厅】")
    assert is_meme_ai is False
    assert refine_item_category("灭霸吐槽老师，结果全校都听见了【AI整活放映厅】", "", "娱乐综艺", "") == "娱乐综艺"
    assert refine_item_category("「小白」华为Mate X8体验：这屏幕太舒服了", "", "娱乐综艺", "") == "科技资讯"
    assert refine_item_category("Jensen Huang tells US Congress about Nvidia chip exports", "", "社会新闻", "算力芯片与产业") == "AI与具身智能"
    assert refine_item_category("道指六连涨 巴菲特投资组合曝光", "", "社会新闻", "") == "财经资讯"


def test_ai_rss_collector_and_overview(tmp_path: Path) -> None:
    db_file = tmp_path / "test_ai.db"
    test_db = Database(db_file)
    test_db.init_db()

    sample_rss = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>AI Feed</title>
      <item>
        <title>OpenAI launches next-gen Agent reasoning model</title>
        <link>https://openai.com/news/agent</link>
        <description>Major update for US AI developers</description>
      </item>
      <item>
        <title>Figure AI humanoid robot enters factory deployment</title>
        <link>https://example.com/figure</link>
        <description>Embodied intelligence milestone</description>
      </item>
    </channel></rss>
    """
    collector = AiRSSCollector(
        source_id="ai_us_test",
        name="US AI Test",
        platform="openai_news",
        feed_url="https://example.com/rss",
        default_region="US",
    )
    parsed = collector.parse_feed(sample_rss)
    assert len(parsed) == 2
    assert parsed[0].region == "US"
    assert parsed[1].sub_sector == "具身智能与机器人"

    cn_item = RawItemCreate(
        item_hash=make_item_hash("jiqizhixin", "智元机器人发布具身基座大模型", "https://example.com/cn1"),
        source_id="ai_cn_jiqizhixin",
        platform="jiqizhixin",
        category="AI与具身智能",
        title="智元机器人发布具身基座大模型",
        summary="国产具身智能与灵巧手产业链迎来突破",
        url="https://example.com/cn1",
        hot_score=88.5,
        fetched_at=utc_now_iso(),
    )
    test_db.upsert_items([*parsed, cn_item])

    overview = test_db.get_ai_overview(ai_sources=[collector.meta()])
    assert overview.total_ai_items == 3
    assert overview.by_region["US"] == 2
    assert overview.by_region["CN"] == 1
    assert len(overview.us_items) == 2
    assert len(overview.cn_items) == 1
    assert len(overview.embodied_items) == 2
