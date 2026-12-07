from __future__ import annotations

from pydantic import BaseModel, Field


class FactCheckReport(BaseModel):
    confirmed_facts: list[str] = Field(default_factory=list)
    unverified_claims: list[str] = Field(default_factory=list)
    timeline: list[str] = Field(default_factory=list)
    source_links: list[str] = Field(default_factory=list)


class EmotionInsightReport(BaseModel):
    dominant_emotions: list[str] = Field(default_factory=list)
    audience_pain_points: list[str] = Field(default_factory=list)
    debate_axes: list[str] = Field(default_factory=list)
    golden_quotes: list[str] = Field(default_factory=list)


class ContrarianAngle(BaseModel):
    angle_title: str
    thesis: str
    target_audience: str


class DeepLogicReport(BaseModel):
    core_essence: str
    underlying_drivers: list[str] = Field(default_factory=list)
    contrarian_angles: list[ContrarianAngle] = Field(default_factory=list)


class OutlineSection(BaseModel):
    heading: str
    key_points: list[str] = Field(default_factory=list)


class WeChatMPPack(BaseModel):
    title_candidates: list[str] = Field(default_factory=list)
    core_thesis: str
    outline: list[OutlineSection] = Field(default_factory=list)
    evidence_cards: list[str] = Field(default_factory=list)
    cover_prompt: str


class StoryboardSegment(BaseModel):
    time_range: str
    visual_cue: str
    voiceover: str
    subtitle_highlight: str


class WeChatVideoPack(BaseModel):
    hook_3s: str
    duration_target: str = "60-90秒"
    storyboard: list[StoryboardSegment] = Field(default_factory=list)
    pinned_comment_cta: str
    share_trigger: str


class WeChatStickerItem(BaseModel):
    index: int
    emotion: str
    caption_text: str
    visual_prompt: str
    spec: str = "1080×1440 (3:4 竖版高清 · 公众号贴图)"


class WeChatStickerPack(BaseModel):
    pack_theme: str
    post_title: str = ""
    title_candidates: list[str] = Field(default_factory=list)
    post_caption: str = ""
    hashtags: list[str] = Field(default_factory=list)
    art_style: str
    brand_mark: str = "By DAVYLAB"
    stickers: list[WeChatStickerItem] = Field(default_factory=list)


class ComicPanel(BaseModel):
    panel_no: int
    shot_type: str
    visual_prompt: str
    dialogue: str
    narration: str = ""


class ComicEpisode(BaseModel):
    episode_no: int
    episode_title: str
    hook: str
    panels: list[ComicPanel] = Field(default_factory=list)
    cliffhanger: str = ""


class ComicSeriesPack(BaseModel):
    series_title: str
    is_series: bool = True
    art_style: str
    character_sheet: str
    episodes: list[ComicEpisode] = Field(default_factory=list)


class ChannelAdaptation(BaseModel):
    channel: str  # 微信 / 抖音 / 小红书 / X / INS
    format_spec: str
    title_or_hook: str
    body_outline: str
    hashtags: list[str] = Field(default_factory=list)
    posting_tip: str = ""


class DeepThinkResult(BaseModel):
    fact_check: FactCheckReport
    emotion_insight: EmotionInsightReport
    deep_logic: DeepLogicReport
    wechat_mp: WeChatMPPack
    wechat_video: WeChatVideoPack
    wechat_stickers: WeChatStickerPack | None = None
    comic_series: ComicSeriesPack | None = None
    channel_matrix: list[ChannelAdaptation] = Field(default_factory=list)


class DeepThinkRequest(BaseModel):
    cluster_id: int | None = None
    item_hashes: list[str] = Field(default_factory=list)
    custom_topic: str = ""
    persona: str = ""
    custom_instruction: str = ""
    target_tools: list[str] = Field(
        default_factory=lambda: ["ChatGPT", "Claude", "Gemini", "Antigravity"]
    )
    content_formats: list[str] = Field(
        default_factory=lambda: ["微信贴图", "系列漫画", "微信公众号文章", "短视频"]
    )
    target_channels: list[str] = Field(
        default_factory=lambda: ["微信", "抖音", "小红书", "X", "INS"]
    )
    comic_episodes: int = 3


class TopicBriefOut(BaseModel):
    id: int
    topic_title: str
    cluster_id: int | None = None
    item_hashes: list[str] = Field(default_factory=list)
    persona: str
    custom_instruction: str
    engine_mode: str
    model_used: str
    result: DeepThinkResult
    markdown_output: str
    created_at: str


class TopicBriefSummary(BaseModel):
    id: int
    topic_title: str
    cluster_id: int | None = None
    engine_mode: str
    model_used: str
    created_at: str
