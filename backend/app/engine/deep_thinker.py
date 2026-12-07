from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import httpx

from app.core.config import settings
from app.db.database import Database, db
from app.models.brief import (
    ChannelAdaptation,
    ComicEpisode,
    ComicPanel,
    ComicSeriesPack,
    ContrarianAngle,
    DeepLogicReport,
    DeepThinkRequest,
    DeepThinkResult,
    EmotionInsightReport,
    FactCheckReport,
    OutlineSection,
    StoryboardSegment,
    TopicBriefOut,
    WeChatMPPack,
    WeChatStickerItem,
    WeChatStickerPack,
    WeChatVideoPack,
)
from app.models.deep import DeepNoteOut
from app.models.item import RawItemOut


def _extract_json_block(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


async def _call_llm_json(
    client: httpx.AsyncClient,
    system_prompt: str,
    user_prompt: str,
    model: str,
) -> dict[str, Any]:
    base = settings.llm_base_url.rstrip("/")
    resp = await client.post(
        f"{base}/chat/completions",
        headers={
            "Authorization": f"Bearer {settings.llm_api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": model,
            "temperature": 0.4,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
    )
    resp.raise_for_status()
    data = resp.json()
    content = data["choices"][0]["message"]["content"]
    return _extract_json_block(content)


def _build_context_bundle(
    topic_title: str,
    items: list[RawItemOut],
    deep_notes: list[DeepNoteOut],
    spread_info: str,
) -> str:
    lines = [f"核心议题：{topic_title}"]
    if spread_info:
        lines.append(f"跨平台趋势：{spread_info}")
    lines.append("\n【多平台原始信源】")
    for idx, it in enumerate(items[:12], start=1):
        lines.append(
            f"{idx}. [{it.platform} / {it.category} / 热度{it.hot_score:.1f}] {it.title}\n"
            f"   摘要：{it.summary or '无'}\n   链接：{it.url or '无'}"
        )
    if deep_notes:
        lines.append("\n【L3 深挖正文与高赞评论】")
        for note in deep_notes[:5]:
            lines.append(f"- 来源({note.platform})正文摘录：{note.full_text[:600]}")
            for c in note.top_comments[:6]:
                lines.append(f"  · 评论(赞{c.likes})：{c.text}")
    return "\n".join(lines)


async def _run_llm_four_agents(
    context_text: str,
    persona: str,
    custom_instruction: str,
) -> tuple[DeepThinkResult, str]:
    fast_model = settings.llm_model
    reasoning_model = settings.llm_reasoning_model or settings.llm_model
    extra = f"\n创作者额外要求：{custom_instruction}" if custom_instruction else ""

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0)) as client:
        # Agent 1 & Agent 2 并发执行，缩短首字/总耗时
        fact_task = _call_llm_json(
            client,
            system_prompt=(
                "你是【Agent 1 · 事实脉络官】。严格依据给定材料交叉核验事实，"
                "必须返回合法 JSON，键为 confirmed_facts(string[]), unverified_claims(string[]), "
                "timeline(string[]), source_links(string[])。"
            ),
            user_prompt=f"{context_text}\n请提炼已证实事实、待核实传闻、时间线与信源链接。{extra}",
            model=fast_model,
        )
        emotion_task = _call_llm_json(
            client,
            system_prompt=(
                "你是【Agent 2 · 情绪洞察官】。分析社媒与评论区大众情绪与痛点，"
                "必须返回合法 JSON，键为 dominant_emotions(string[]), audience_pain_points(string[]), "
                "debate_axes(string[]), golden_quotes(string[])。"
            ),
            user_prompt=f"{context_text}\n请提炼核心情绪、受众最关心的 3 个痛点、争议焦点与评论金句。{extra}",
            model=fast_model,
        )
        fact_raw, emotion_raw = await asyncio.gather(fact_task, emotion_task)
        fact_report = FactCheckReport.model_validate(fact_raw)
        emotion_report = EmotionInsightReport.model_validate(emotion_raw)

        # Agent 3: 深度辩论官
        logic_raw = await _call_llm_json(
            client,
            system_prompt=(
                f"你是【Agent 3 · 深度辩论官】，人设：{persona}。"
                "穿透表层吃瓜，挖掘经济账、利益链、行业周期或社会心理，给出 3 个差异化反常识视角。"
                "必须返回合法 JSON，键为 core_essence(string), underlying_drivers(string[]), "
                "contrarian_angles({angle_title, thesis, target_audience}[])。"
            ),
            user_prompt=(
                f"{context_text}\n\n事实核查：{fact_report.model_dump_json()}\n"
                f"情绪洞察：{emotion_report.model_dump_json()}{extra}"
            ),
            model=reasoning_model,
        )
        logic_report = DeepLogicReport.model_validate(logic_raw)

        # Agent 4: 双端制片官（公众号 + 视频号）
        producer_raw = await _call_llm_json(
            client,
            system_prompt=(
                f"你是【Agent 4 · 微信双端制片官】，人设：{persona}。"
                "分别产出适配微信公众号深度长文与微信视频号（强社交推荐/转发驱动）的选题资产。"
                "必须返回合法 JSON，包含 wechat_mp 和 wechat_video 两个对象：\n"
                "wechat_mp: {title_candidates(string[5]), core_thesis(string), "
                "outline({heading, key_points[]}[]), evidence_cards(string[]), cover_prompt(string)}\n"
                "wechat_video: {hook_3s(string), duration_target(string), "
                "storyboard({time_range, visual_cue, voiceover, subtitle_highlight}[]), "
                "pinned_comment_cta(string), share_trigger(string)}"
            ),
            user_prompt=(
                f"{context_text}\n\n深度逻辑：{logic_report.model_dump_json()}\n"
                f"情绪痛点：{emotion_report.model_dump_json()}{extra}"
            ),
            model=reasoning_model,
        )
        mp_pack = WeChatMPPack.model_validate(producer_raw["wechat_mp"])
        video_pack = WeChatVideoPack.model_validate(producer_raw["wechat_video"])

    return (
        DeepThinkResult(
            fact_check=fact_report,
            emotion_insight=emotion_report,
            deep_logic=logic_report,
            wechat_mp=mp_pack,
            wechat_video=video_pack,
        ),
        reasoning_model,
    )


def _run_heuristic_fallback(
    topic_title: str,
    items: list[RawItemOut],
    deep_notes: list[DeepNoteOut],
    persona: str,
    custom_instruction: str,
    spread_info: str,
) -> DeepThinkResult:
    """零 API Key 或模型超时时的结构化启发式深思引擎，确保全流程立即可用。"""
    platforms = sorted({it.platform for it in items}) if items else ["全网自定义"]
    confirmed = [
        f"[{it.platform}] {it.title}" + (f"（{it.summary[:80]}）" if it.summary else "")
        for it in items[:5]
    ] or [f"围绕“{topic_title}”的公开热点讨论正在升温。"]

    unverified = [
        "社媒平台中涉及具体财务数字、内部人士爆料及情绪化归因的内容，发文前需以权威媒体或官方公告二次核实。",
        "部分高赞评论带有幸存者偏差，建议在正文标注“网友观点”以规避合规风险。",
    ]
    timeline = [
        f"{(it.published_at or it.fetched_at)[:16].replace('T', ' ')} · [{it.platform}] {it.title}"
        for it in sorted(items, key=lambda x: x.published_at or x.fetched_at)[:6]
    ] or [f"当前议题：{topic_title}"]
    source_links = [it.url for it in items if it.url][:8]

    comment_texts = [c.text for n in deep_notes for c in n.top_comments[:5]]
    pain_points = comment_texts[:3] if comment_texts else [
        f"普通人视角：“{topic_title}”到底会如何影响我的钱包、工作或日常决策？",
        "真假难辨：各方说法不一，背后谁是真正受益方、谁在买单？",
        "行动焦虑：现在是观望、跟进还是避坑？有没有可照抄的判断标准？",
    ]

    fact_check = FactCheckReport(
        confirmed_facts=confirmed,
        unverified_claims=unverified,
        timeline=timeline,
        source_links=source_links,
    )
    emotion_insight = EmotionInsightReport(
        dominant_emotions=["好奇与观望", "利益受损焦虑", "寻找确定性指南"],
        audience_pain_points=pain_points,
        debate_axes=[
            "短期情绪宣泄 vs 长期行业规律",
            "头部玩家叙事 vs 普通个体切身感受",
        ],
        golden_quotes=[
            "“热闹是平台的，账单和选择权是自己的。”",
            "“别只看热搜标题怎么喊，要看资金和政策往哪流。”",
        ],
    )
    deep_logic = DeepLogicReport(
        core_essence=(
            f"“{topic_title}”表面是跨越 {', '.join(platforms)} 的舆论热点"
            + (f"（{spread_info}）" if spread_info else "")
            + "，本质是行业供需结构与大众心理预期错位引发的集中释放。"
        ),
        underlying_drivers=[
            "利益分配重构：表面争议背后往往是存量市场中的定价权与流量权再分配。",
            "信息差套利：社媒碎片化传播放大了情绪，却缺少系统性的普通人决策框架。",
            f"创作者视角适配：{persona}" + (f"（附加指令：{custom_instruction}）" if custom_instruction else ""),
        ],
        contrarian_angles=[
            ContrarianAngle(
                angle_title="算账视角：剥开情绪外壳，算清背后的真实经济账",
                thesis="用 3 组关键数据或成本结构拆解事件，告诉读者谁在赚显性钱、谁在赚隐性钱。",
                target_audience="关注商业逻辑、财经与消费决策的公众号主力读者",
            ),
            ContrarianAngle(
                angle_title="普通人避坑指南：这件事给未来 6 个月释放了什么信号？",
                thesis="不站队吵架，直接把热点翻译成 3 条可执行的普通人应对建议。",
                target_audience="注重实用价值、乐于转发给家人同事的视频号高互动受众",
            ),
            ContrarianAngle(
                angle_title="周期复盘：太阳底下无新事，历史相似案例怎么收场？",
                thesis="横向对比过去 3 年同类事件走向，给出反共识的冷静预判。",
                target_audience="偏爱深度复盘与高认知密度的核心粉丝群体",
            ),
        ],
    )
    wechat_mp = WeChatMPPack(
        title_candidates=[
            f"全网刷屏的“{topic_title}”，多数人只看懂了第一层",
            f"别被热搜带偏了：拆解“{topic_title}”背后的三笔真实账",
            f"从“{topic_title}”看懂接下来的风向：普通人最该警惕这 3 件事",
            f"吵翻全网的“{topic_title}”，为什么真正聪明的人已经开始行动？",
            f"深度复盘“{topic_title}”：当情绪退潮后，真正留下的是什么？",
        ],
        core_thesis=deep_logic.core_essence,
        outline=[
            OutlineSection(
                heading="一、事件还原：3 分钟理清来龙去脉与核心争议",
                key_points=confirmed[:3],
            ),
            OutlineSection(
                heading="二、穿透表象：为什么这件事会瞬间引爆多平台？",
                key_points=emotion_insight.audience_pain_points[:3],
            ),
            OutlineSection(
                heading="三、底层逻辑：拆解背后的利益链与长期趋势",
                key_points=deep_logic.underlying_drivers,
            ),
            OutlineSection(
                heading="四、给普通人的 3 条实操建议与避坑清单",
                key_points=[
                    "建立独立判断指标，不被极端标题党裹挟",
                    "对照自身场景评估短期波动与长期影响",
                    "文末抛出互动问题引导读者在评论区分享亲身经历",
                ],
            ),
        ],
        evidence_cards=confirmed[:4],
        cover_prompt=f"极简新闻杂志风主视觉，主题「{topic_title}」，深蓝与暖青撞色，高对比度财经数据趋势线元素，留白清晰，适合微信公众号头图 2.35:1 比例",
    )
    wechat_video = WeChatVideoPack(
        hook_3s=f"关于“{topic_title}”，先别急着站队！90%的人漏看了一个最关键的信号……",
        duration_target="75秒",
        storyboard=[
            StoryboardSegment(
                time_range="0-5s",
                visual_cue="人物近景直视镜头 + 顶部弹出多平台热搜截图快闪",
                voiceover=f"最近全网都在刷“{topic_title}”，先别急着下结论，今天 1 分钟帮你把背后的账算明白。",
                subtitle_highlight="先别急着站队！",
            ),
            StoryboardSegment(
                time_range="5-25s",
                visual_cue="切分屏展示事实时间线卡片（左：社媒争议，右：权威信源数据）",
                voiceover="这件事之所以引爆舆论，表面看是大家情绪上头，但其实戳中了三个最现实的痛点……",
                subtitle_highlight="表面吃瓜 vs 真实痛点",
            ),
            StoryboardSegment(
                time_range="25-55s",
                visual_cue="大字卡片逐条弹出 3 个底层逻辑要点 + 手势强调",
                voiceover="真正决定走向的不是热搜排名，而是底层的供需与利益结构。记住这三个判断标准，你就不会踩坑。",
                subtitle_highlight="3 条普通人判断标准",
            ),
            StoryboardSegment(
                time_range="55-75s",
                visual_cue="回归人物中景 + 屏幕下方弹出互动引导条",
                voiceover="如果身边有正在关注这件事的朋友，建议直接转发给他看。你站哪一边？评论区聊聊！",
                subtitle_highlight="转发给关心的朋友 · 评论区见",
            ),
        ],
        pinned_comment_cta=f"大家对“{topic_title}”怎么看？你觉得是短期炒作还是长期趋势？欢迎在评论区打下 1 或 2！",
        share_trigger="将结论浓缩为“3 条避坑判断标准”，激发用户转发给家人/同事群的社交货币属性。",
    )
    return DeepThinkResult(
        fact_check=fact_check,
        emotion_insight=emotion_insight,
        deep_logic=deep_logic,
        wechat_mp=wechat_mp,
        wechat_video=wechat_video,
    )


def _build_extended_production_assets(
    topic_title: str,
    logic: DeepLogicReport,
    emotion: EmotionInsightReport,
    mp_pack: WeChatMPPack,
    video_pack: WeChatVideoPack,
    request: DeepThinkRequest,
) -> tuple[WeChatStickerPack, ComicSeriesPack, list[ChannelAdaptation]]:
    """生成全量视觉与多渠道资产：微信贴图包、系列漫画分镜、以及 微信/抖音/小红书/X/INS 渠道分发矩阵。"""
    short_topic = topic_title[:16]
    def _fit16(text: str) -> str:
        t = text.strip()
        return t if len(t) <= 16 else t[:15] + "…"

    core_kw = topic_title.strip()[:9]
    title_candidates = [
        _fit16(f"{core_kw}：看懂这3个真相"),
        _fit16(f"别急！{core_kw}背后另有隐情"),
        _fit16(f"{core_kw}刷屏，普通人怎么看"),
    ]
    post_title = title_candidates[0]
    fact_line = (
        mp_pack.evidence_cards[0][:36]
        if mp_pack.evidence_cards
        else f"围绕「{core_kw}」的讨论正在跨平台发酵。"
    )
    post_caption = (
        f"全网都在刷「{core_kw}」，但真正关键的信号被大多数人忽略了。\n\n"
        f"01 事实锚点：{fact_line}\n"
        f"02 底层逻辑：{logic.core_essence[:48]}\n"
        f"03 行动参考：先区分短期情绪与长期趋势，划到最后一张收藏避坑清单。\n\n"
        f"你怎么看这件事？评论区聊聊 👇\n"
        f"— By DAVYLAB"
    )
    sticker_pack = WeChatStickerPack(
        pack_theme=f"「{core_kw}」微信公众号贴图组图（5 张 3:4 竖版引流卡）",
        post_title=post_title,
        title_candidates=title_candidates,
        post_caption=post_caption,
        hashtags=["#深度洞察", "#热点拆解", f"#{core_kw}", "#DAVYLAB"],
        art_style="微信公众号贴图（小绿书）高端杂志编辑风 · 3:4 竖版 (1080×1440px)，深海蓝/暖白留白对比、大字视觉锚点、强首图点击欲与滑屏节奏，底部统一 By DAVYLAB 品牌落款",
        brand_mark="By DAVYLAB",
        stickers=[
            WeChatStickerItem(
                index=1,
                emotion="首图引流封面",
                caption_text=post_title,
                visual_prompt=f"High-CTR WeChat editorial photo-post cover (3:4 vertical, 1080x1440), minimalist Swiss magazine typography, deep navy #0F172A & warm ivory #F8FAFC with amber accent, bold visual focal metaphor for '{short_topic}', crisp breathing whitespace, subtle 'By DAVYLAB' footer",
                spec="1080×1440 (3:4 竖版封面)",
            ),
            WeChatStickerItem(
                index=2,
                emotion="核心事实卡片",
                caption_text="30秒看懂关键事实",
                visual_prompt=f"Clean editorial infographic card (3:4 vertical, 1080x1440), structured timeline & key verified facts layout about '{short_topic}', soft paper grain background, sharp typographic hierarchy, modern financial-magazine aesthetic, By DAVYLAB",
                spec="1080×1440 (3:4 竖版内页)",
            ),
            WeChatStickerItem(
                index=3,
                emotion="反差洞察卡片",
                caption_text="表面吃瓜 vs 底层真账",
                visual_prompt=f"Split-screen comparison editorial card (3:4 vertical, 1080x1440), left muted gray 'Surface Noise' vs right vibrant cobalt 'Core Reality' for '{short_topic}', sleek minimalist icons, high readability for mobile swipe, By DAVYLAB",
                spec="1080×1440 (3:4 竖版内页)",
            ),
            WeChatStickerItem(
                index=4,
                emotion="普通人行动清单",
                caption_text="3条可落地判断标准",
                visual_prompt=f"Minimalist numbered checklist card (3:4 vertical, 1080x1440), 3 crisp rounded glass cards with numbered badges 01/02/03 on warm off-white canvas, tailored to '{short_topic}', bookmark-worthy design, By DAVYLAB",
                spec="1080×1440 (3:4 竖版内页)",
            ),
            WeChatStickerItem(
                index=5,
                emotion="金句收尾+关注引流",
                caption_text="收藏转发 · 评论区见",
                visual_prompt=f"Refined editorial closing quote card (3:4 vertical, 1080x1440), large serif pull-quote framing on deep indigo card, subtle radar motif, clean 'Follow & Save' visual cue, By DAVYLAB signature mark",
                spec="1080×1440 (3:4 竖版尾卡)",
            ),
        ],
    )

    ep_count = max(1, min(4, request.comic_episodes))
    angles = logic.contrarian_angles
    episodes: list[ComicEpisode] = []
    for ep in range(1, ep_count + 1):
        angle = angles[(ep - 1) % len(angles)] if angles else None
        ep_title = (
            f"第 {ep} 话：{angle.angle_title}"
            if angle
            else f"第 {ep} 话：{short_topic} 幕后真相"
        )
        ep_thesis = angle.thesis if angle else logic.core_essence
        episodes.append(
            ComicEpisode(
                episode_no=ep,
                episode_title=ep_title,
                hook=f"为什么大家都在聊「{short_topic}」，真正的关键却藏在第 3 格？",
                panels=[
                    ComicPanel(
                        panel_no=1,
                        shot_type="中景 · 冲突引入",
                        visual_prompt=f"Comic panel 1 (3:4): Protagonist 'Davy' scrolling glowing phone surrounded by floating hot-topic bubbles about '{short_topic}', editorial ligne-claire comic style, warm cream & cobalt palette",
                        dialogue=f"“全网都在刷「{short_topic}」，你站哪一边？”",
                        narration="热闹的起点，往往是信息噪音最浓的地方。",
                    ),
                    ComicPanel(
                        panel_no=2,
                        shot_type="特写 · 情绪痛点",
                        visual_prompt="Comic panel 2: Sidekick character looking overwhelmed by contradictory news headlines and charts, expressive comic sweat drop, clean ink linework",
                        dialogue=f"“{emotion.audience_pain_points[0][:28] if emotion.audience_pain_points else '说法太多，根本分不清真假！'}”",
                        narration="情绪上头时，最容易忽略底层账本。",
                    ),
                    ComicPanel(
                        panel_no=3,
                        shot_type="俯拍信息图 · 反转拆解",
                        visual_prompt=f"Comic panel 3: Davy flips a chalkboard revealing a crystal-clear 3-step diagram explaining '{ep_thesis[:40]}', geometric infographic accents, high contrast",
                        dialogue=f"“看这里：{ep_thesis[:42]}”",
                        narration="剥离表层噪音，底层利益与周期一目了然。",
                    ),
                    ComicPanel(
                        panel_no=4,
                        shot_type="定格金句 · 互动收尾",
                        visual_prompt="Comic panel 4: Davy winking beside a clean 'By DAVYLAB' stamp, holding a checklist card, warm sunset rim light, clean space for CTA text",
                        dialogue="“点赞收藏这份判断清单，评论区说说你的观察！”",
                        narration="By DAVYLAB · Whimsy-Box 系列漫画",
                    ),
                ],
                cliffhanger=(
                    f"下一话预告：继续深挖「{short_topic}」对普通人未来半年的真实影响！"
                    if ep < ep_count
                    else "系列完结：关注 DAVYLAB 获取下一期热点深度漫画！"
                ),
            )
        )

    comic_pack = ComicSeriesPack(
        series_title=f"《雷达观察局》系列漫画：{short_topic}",
        is_series=ep_count > 1,
        art_style="法式清线（Ligne Claire）+ 轻孔版纸张肌理，3:4 竖版四格/条漫兼容，统一深海蓝 + 暖杏色主调，尾格固定 By DAVYLAB 印章",
        character_sheet=(
            "主角 Davy（理性观察员，深蓝风衣、圆框眼镜、手持迷你雷达平板，表情克制幽默）；"
            "搭档 Mimi（热搜冲浪代表，珊瑚橙卫衣、情绪丰富，负责抛出大众直觉疑问）。"
            "所有分镜保持服装、发色、线条粗细与色板完全一致。"
        ),
        episodes=episodes,
    )

    channels_requested = request.target_channels or ["微信", "抖音", "小红书", "X", "INS"]
    all_channel_templates: dict[str, ChannelAdaptation] = {
        "微信": ChannelAdaptation(
            channel="微信（公众号 + 视频号）",
            format_spec="公众号 2.35:1 头图 + 2000字长文 / 视频号 9:16 竖屏 60-90s 口播",
            title_or_hook=mp_pack.title_candidates[0] if mp_pack.title_candidates else topic_title,
            body_outline=f"公众号走深度逻辑拆解（{len(mp_pack.outline)} 大章节）；视频号前 3 秒用「{video_pack.hook_3s}」切入，引导转发好友群。",
            hashtags=["#深度观察", "#行业趋势", "#DAVYLAB", f"#{short_topic}"],
            posting_tip="晚间 20:00–21:30 发布公众号，视频号同步挂公众号文章链接互导流量。",
        ),
        "抖音": ChannelAdaptation(
            channel="抖音",
            format_spec="9:16 竖屏 45-60s 快节奏口播 / 动态信息图动画（前 2 秒强视觉冲击）",
            title_or_hook=f"别被热搜带偏！「{short_topic}」背后最狠的 3 个真相，1 分钟讲透",
            body_outline="0-3s 反常识提问 → 3-20s 抛出核心数据/对比 → 20-45s 给出普通人 3 条实操结论 → 结尾投票式引导评论。",
            hashtags=[f"#{short_topic}", "#认知升级", "#热点解读", "#商业思维", "#DAVYLAB"],
            posting_tip="开启自动大字花字 + 节奏感轻电子 BGM，置顶 1 条争议选择型评论拉升互动率。",
        ),
        "小红书": ChannelAdaptation(
            channel="小红书",
            format_spec="3:4 竖版图文（封面海报 + 4-6 页漫画/干货信息卡）",
            title_or_hook=f"一口气看懂「{short_topic}」🔥 普通人必须知道的 3 个信号（附漫画）",
            body_outline="首图用高审美信息海报或漫画第 1 格吸睛，2-5 图放四格漫画/干货清单，末图放总结金句卡 + 微信贴图福利引导收藏。",
            hashtags=[f"#{short_topic}", "#信息差", "#知识漫画", "#职场干货", "#DAVYLAB"],
            posting_tip="正文控制在 300-500 字，分段配 Emoji，突出「收藏备用」价值感。",
        ),
        "X": ChannelAdaptation(
            channel="X (Twitter)",
            format_spec="5-7 条 Thread 推文串 + 16:9 信息图表 / 英文版四格漫画",
            title_or_hook=f"Everyone is talking about {short_topic} — but 90% are missing the real shift underneath. A quick 5-post breakdown 🧵👇",
            body_outline="Tweet 1: Sharp hook + Hero visual | Tweet 2-4: Fact check, key data & contrarian thesis | Tweet 5: Takeaway + By DAVYLAB signature.",
            hashtags=["#AI", "#TechTrends", "#GlobalRadar", "#DAVYLAB"],
            posting_tip="双语或纯英文表达，每条推文严格控制在 240 字符以内，首条必配高清 16:9 图表或漫画首图。",
        ),
        "INS": ChannelAdaptation(
            channel="Instagram (INS)",
            format_spec="4:5 Carousel 轮播图（6-8 张视觉杂志风/漫画）+ Reels 9:16 动态海报视频",
            title_or_hook=f"Swipe through the real story behind {short_topic} ✨ (Visual Breakdown by DAVYLAB)",
            body_outline="Slide 1: Editorial Bold Cover → Slide 2-5: 4-Panel Comic / Data Cards → Slide 6: Save & Share Takeaway Card.",
            hashtags=["#VisualJournalism", "#Infographic", "#ComicStrip", "#TechCulture", "#DAVYLAB"],
            posting_tip="视觉留白与色彩统一优先级最高，同时将发布中心录制的动态视频导出为 Reels 同步分发。",
        ),
    }

    channel_matrix = [
        all_channel_templates[ch]
        for ch in channels_requested
        if ch in all_channel_templates
    ] or list(all_channel_templates.values())

    return sticker_pack, comic_pack, channel_matrix


def render_brief_markdown(
    topic_title: str,
    result: DeepThinkResult,
    engine_mode: str,
    model_used: str,
) -> str:
    lines: list[str] = [
        f"# 深度选题包：{topic_title}",
        "",
        f"> 生成引擎：`{engine_mode}`（`{model_used}`） ｜ 适用载体：微信公众号 + 微信视频号",
        "",
        "## 一、Agent 1 · 事实脉络核查",
        "### 已证实核心事实",
        *[f"- {x}" for x in result.fact_check.confirmed_facts],
        "",
        "### 待核实传闻与风控提醒",
        *[f"- {x}" for x in result.fact_check.unverified_claims],
        "",
        "### 事件时间线",
        *[f"- {x}" for x in result.fact_check.timeline],
        "",
        "## 二、Agent 2 · 评论区情绪与痛点洞察",
        f"- **主导情绪**：{', '.join(result.emotion_insight.dominant_emotions)}",
        "### 受众真实痛点",
        *[f"- {x}" for x in result.emotion_insight.audience_pain_points],
        "### 评论区金句/争议焦点",
        *[f"- {x}" for x in result.emotion_insight.golden_quotes],
        "",
        "## 三、Agent 3 · 底层逻辑与差异化切入角",
        f"**本质判断**：{result.deep_logic.core_essence}",
        "",
    ]
    for idx, angle in enumerate(result.deep_logic.contrarian_angles, start=1):
        lines.append(f"### 切入角 {idx}：{angle.angle_title}")
        lines.append(f"- 核心论点：{angle.thesis}")
        lines.append(f"- 目标受众：{angle.target_audience}")
    lines.extend(
        [
            "",
            "---",
            "",
            "## 四、微信公众号深度长文包",
            "### 备选爆款标题",
            *[f"{i}. {t}" for i, t in enumerate(result.wechat_mp.title_candidates, start=1)],
            "",
            f"**核心立意**：{result.wechat_mp.core_thesis}",
            "",
            "### 文章结构大纲",
        ]
    )
    for sec in result.wechat_mp.outline:
        lines.append(f"- **{sec.heading}**")
        for pt in sec.key_points:
            lines.append(f"  - {pt}")
    lines.extend(
        [
            "",
            f"**封面图提示词**：{result.wechat_mp.cover_prompt}",
            "",
            "---",
            "",
            f"## 五、微信视频号口播脚本包（目标时长：{result.wechat_video.duration_target}）",
            f"- **前 3 秒黄金钩子**：{result.wechat_video.hook_3s}",
            "",
            "| 时间段 | 画面提示 | 口播台词 | 字幕强调 |",
            "| :--- | :--- | :--- | :--- |",
        ]
    )
    for seg in result.wechat_video.storyboard:
        lines.append(
            f"| {seg.time_range} | {seg.visual_cue} | {seg.voiceover} | {seg.subtitle_highlight} |"
        )
    lines.extend(
        [
            "",
            f"- **评论区置顶引导**：{result.wechat_video.pinned_comment_cta}",
            f"- **社交转发设计**：{result.wechat_video.share_trigger}",
        ]
    )

    if result.wechat_stickers:
        lines.extend(
            [
                "",
                "---",
                "",
                f"## 六、微信公众号贴图发布包（{result.wechat_stickers.pack_theme}）",
                f"- **贴图标题（≤16字）**：{result.wechat_stickers.post_title}",
                f"- **备选标题（≤16字）**：{' ｜ '.join(result.wechat_stickers.title_candidates)}",
                f"- **视觉规范**：{result.wechat_stickers.art_style}",
                f"- **品牌落款**：{result.wechat_stickers.brand_mark}",
                "",
                "### 贴图正文文案（精炼高级吸睛版）",
                result.wechat_stickers.post_caption,
                "",
                "| 顺序 | 卡片角色 | 图上主文案 | AI 生图提示词 (Prompt) | 规格 |",
                "| :--- | :--- | :--- | :--- | :--- |",
            ]
        )
        for st in result.wechat_stickers.stickers:
            lines.append(
                f"| 图 {st.index} | {st.emotion} | {st.caption_text} | {st.visual_prompt} | {st.spec} |"
            )

    if result.comic_series:
        lines.extend(
            [
                "",
                "---",
                "",
                f"## 七、漫画与系列漫画分镜包（{result.comic_series.series_title}）",
                f"- **画风设定**：{result.comic_series.art_style}",
                f"- **角色一致性锚点**：{result.comic_series.character_sheet}",
            ]
        )
        for ep in result.comic_series.episodes:
            lines.append("")
            lines.append(f"### {ep.episode_title}")
            lines.append(f"- **开篇钩子**：{ep.hook}")
            for p in ep.panels:
                lines.append(
                    f"  - **第 {p.panel_no} 格（{p.shot_type}）**：画面 `{p.visual_prompt}` ｜ 对白：{p.dialogue}"
                    + (f" ｜ 旁白：{p.narration}" if p.narration else "")
                )
            if ep.cliffhanger:
                lines.append(f"- **连载钩子**：{ep.cliffhanger}")

    if result.channel_matrix:
        lines.extend(
            [
                "",
                "---",
                "",
                "## 八、全球多渠道分发矩阵（微信 / 抖音 / 小红书 / X / INS）",
            ]
        )
        for ch in result.channel_matrix:
            lines.append(f"### {ch.channel}")
            lines.append(f"- **规格**：{ch.format_spec}")
            lines.append(f"- **标题/Hook**：{ch.title_or_hook}")
            lines.append(f"- **内容结构**：{ch.body_outline}")
            lines.append(f"- **标签**：{' '.join(ch.hashtags)}")
            if ch.posting_tip:
                lines.append(f"- **发布建议**：{ch.posting_tip}")

    return "\n".join(lines)


async def generate_deep_brief(
    request: DeepThinkRequest,
    database: Database = db,
) -> TopicBriefOut:
    items: list[RawItemOut] = []
    spread_info = ""
    topic_title = request.custom_topic.strip()

    if request.cluster_id is not None:
        detail = database.get_cluster_detail(request.cluster_id)
        if detail is not None:
            items = detail.items
            if not topic_title:
                topic_title = detail.title
            spread_info = (
                f"{detail.window_stage}，发酵 {detail.age_hours}h，"
                f"扩散路径：{' -> '.join(detail.platforms)}，五维评分 {detail.total_score}"
            )

    if request.item_hashes:
        seen = {it.item_hash for it in items}
        for h in request.item_hashes:
            if h not in seen:
                found = database.get_item_by_hash(h)
                if found:
                    items.append(found)
                    seen.add(h)

    if not topic_title and items:
        topic_title = items[0].title
    if not topic_title:
        topic_title = "未命名热点选题"

    deep_notes: list[DeepNoteOut] = []
    for it in items[:8]:
        note = database.get_deep_note(it.item_hash)
        if note:
            deep_notes.append(note)

    persona = request.persona.strip() or settings.creator_persona
    custom_instruction = request.custom_instruction.strip()
    context_text = _build_context_bundle(topic_title, items, deep_notes, spread_info)

    engine_mode = "heuristic_fallback"
    model_used = "local-structured-synthesizer"
    if settings.llm_api_key:
        try:
            result, model_used = await _run_llm_four_agents(
                context_text=context_text,
                persona=persona,
                custom_instruction=custom_instruction,
            )
            engine_mode = "llm"
        except Exception:
            result = _run_heuristic_fallback(
                topic_title=topic_title,
                items=items,
                deep_notes=deep_notes,
                persona=persona,
                custom_instruction=custom_instruction,
                spread_info=spread_info,
            )
    else:
        result = _run_heuristic_fallback(
            topic_title=topic_title,
            items=items,
            deep_notes=deep_notes,
            persona=persona,
            custom_instruction=custom_instruction,
            spread_info=spread_info,
        )

    if result.wechat_stickers is None or result.comic_series is None or not result.channel_matrix:
        stickers, comic, channels = _build_extended_production_assets(
            topic_title=topic_title,
            logic=result.deep_logic,
            emotion=result.emotion_insight,
            mp_pack=result.wechat_mp,
            video_pack=result.wechat_video,
            request=request,
        )
        result.wechat_stickers = result.wechat_stickers or stickers
        result.comic_series = result.comic_series or comic
        if not result.channel_matrix:
            result.channel_matrix = channels

    markdown = render_brief_markdown(topic_title, result, engine_mode, model_used)
    return database.save_topic_brief(
        topic_title=topic_title,
        cluster_id=request.cluster_id,
        item_hashes=[it.item_hash for it in items],
        persona=persona,
        custom_instruction=custom_instruction,
        engine_mode=engine_mode,
        model_used=model_used,
        result=result,
        markdown_output=markdown,
    )
