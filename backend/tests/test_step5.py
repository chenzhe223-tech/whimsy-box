from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.api import routes
from app.collectors.base import make_item_hash, utc_now_iso
from app.db.database import Database
from app.engine import deep_thinker
from app.engine.scorer import rebuild_topic_clusters
from app.main import app
from app.models.deep import DeepComment, DeepNoteOut
from app.models.item import RawItemCreate


def test_four_agent_deep_thinker_fallback_and_crud(tmp_path: Path, monkeypatch) -> None:
    test_db = Database(db_path=tmp_path / "step5.db")
    test_db.init_db()
    monkeypatch.setattr(routes, "db", test_db)
    monkeypatch.setattr(deep_thinker.settings, "llm_api_key", "")

    now = utc_now_iso()
    h1 = make_item_hash("weibo", "AI眼镜爆发引爆消费电子产业链", "https://weibo.com/ai-glasses")
    test_db.upsert_items(
        [
            RawItemCreate(
                item_hash=h1,
                source_id="hot_weibo",
                platform="weibo",
                category="科技资讯",
                title="AI眼镜爆发引爆消费电子产业链",
                summary="多家大厂发布百元至千元级 AI 眼镜，引发普通消费者关注。",
                url="https://weibo.com/ai-glasses",
                rank=2,
                hot_score=91.0,
                fetched_at=now,
            )
        ]
    )
    test_db.save_deep_note(
        DeepNoteOut(
            item_hash=h1,
            platform="weibo",
            source_url="https://weibo.com/ai-glasses",
            full_text="AI 眼镜出货量同比翻倍，续航与佩戴重量仍是最大痛点。",
            top_comments=[
                DeepComment(author="用户A", text="戴久了压鼻梁吗？续航能撑一天吗？", likes=520)
            ],
            provider="test_mock",
            status="ok",
            fetched_at=now,
        )
    )
    rebuild_topic_clusters(database=test_db)
    _, clusters = test_db.list_clusters()
    cluster_id = clusters[0].id

    with TestClient(app) as client:
        # 1. 基于话题簇生成四角色深度选题包
        gen = client.post(
            "/api/think/generate",
            json={
                "cluster_id": cluster_id,
                "persona": "硬核科技与消费商业观察者",
                "custom_instruction": "重点突出普通消费者是否值得入手的避坑清单",
            },
        )
        assert gen.status_code == 200
        brief = gen.json()
        assert brief["engine_mode"] == "heuristic_fallback"
        assert len(brief["result"]["wechat_mp"]["title_candidates"]) == 5
        assert len(brief["result"]["wechat_video"]["storyboard"]) >= 4
        assert "戴久了压鼻梁吗" in brief["result"]["emotion_insight"]["audience_pain_points"][0]
        assert "## 五、微信视频号口播脚本包" in brief["markdown_output"]

        brief_id = brief["id"]

        # 2. 列表与详情查询
        list_resp = client.get("/api/think/briefs")
        assert list_resp.status_code == 200
        assert len(list_resp.json()) == 1

        detail_resp = client.get(f"/api/think/briefs/{brief_id}")
        assert detail_resp.status_code == 200
        assert detail_resp.json()["id"] == brief_id

        # 3. 删除历史选题包
        del_resp = client.delete(f"/api/think/briefs/{brief_id}")
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True


def test_four_agent_llm_mode_mocked(tmp_path: Path, monkeypatch) -> None:
    test_db = Database(db_path=tmp_path / "step5_llm.db")
    test_db.init_db()
    monkeypatch.setattr(routes, "db", test_db)
    monkeypatch.setattr(deep_thinker.settings, "llm_api_key", "sk-test-key")
    monkeypatch.setattr(deep_thinker.settings, "llm_model", "mock-gpt")

    async def mock_llm_json(client, system_prompt: str, user_prompt: str, model: str):
        if "事实脉络官" in system_prompt:
            return {
                "confirmed_facts": ["事实1"],
                "unverified_claims": ["传闻1"],
                "timeline": ["10:00 爆发"],
                "source_links": ["https://example.com"],
            }
        if "情绪洞察官" in system_prompt:
            return {
                "dominant_emotions": ["焦虑"],
                "audience_pain_points": ["痛点1"],
                "debate_axes": ["争议1"],
                "golden_quotes": ["金句1"],
            }
        if "深度辩论官" in system_prompt:
            return {
                "core_essence": "底层供需变化",
                "underlying_drivers": ["驱动1"],
                "contrarian_angles": [
                    {"angle_title": "反常识1", "thesis": "论点1", "target_audience": "职场人"}
                ],
            }
        return {
            "wechat_mp": {
                "title_candidates": ["标题1", "标题2", "标题3"],
                "core_thesis": "核心立意",
                "outline": [{"heading": "一、引言", "key_points": ["要点1"]}],
                "evidence_cards": ["论据1"],
                "cover_prompt": "封面提示词",
            },
            "wechat_video": {
                "hook_3s": "3秒钩子",
                "duration_target": "60秒",
                "storyboard": [
                    {
                        "time_range": "0-10s",
                        "visual_cue": "近景",
                        "voiceover": "口播",
                        "subtitle_highlight": "高亮",
                    }
                ],
                "pinned_comment_cta": "评论引导",
                "share_trigger": "转发诱因",
            },
        }

    monkeypatch.setattr(deep_thinker, "_call_llm_json", mock_llm_json)

    with TestClient(app) as client:
        resp = client.post(
            "/api/think/generate",
            json={"custom_topic": "银发经济与社区康养新机会"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["engine_mode"] == "llm"
        assert data["model_used"] == "mock-gpt"
        assert data["result"]["wechat_video"]["hook_3s"] == "3秒钩子"
