from __future__ import annotations

from pydantic import BaseModel, Field

from app.models.item import RawItemOut


class SpreadHop(BaseModel):
    platform: str
    first_seen_at: str
    item_count: int = 1
    max_hot_score: float = 0.0


class ScoreBreakdown(BaseModel):
    resonance: float  # 跨平台共振度 (0-100, 权重 30%)
    velocity: float  # 热度加速度 (0-100, 权重 25%)
    emotion: float  # 情绪张力与痛点密度 (0-100, 权重 20%)
    blue_ocean: float  # 双端供给蓝海度 (0-100, 权重 15%)
    fit: float  # 账号垂直契合度 (0-100, 权重 10%)


class GrowthScoreBreakdown(BaseModel):
    save: float  # 高收藏潜能 (0-100)
    like: float  # 高点赞潜能 (0-100)
    traffic: float  # 高流量破圈潜能 (0-100)
    share: float  # 高转发社交货币潜能 (0-100)
    empathy: float  # 高共鸣切身体感潜能 (0-100)
    growth_total: float  # 五高综合分 (0-100)
    composite_score: float  # 态势五维(50%) + 五高传播(50%) 综合分


class TopicClusterOut(BaseModel):
    id: int
    cluster_key: str
    title: str
    category: str
    first_platform: str
    platforms: list[str] = Field(default_factory=list)
    spread_path: list[SpreadHop] = Field(default_factory=list)
    item_count: int
    platform_count: int
    first_seen_at: str
    last_seen_at: str
    age_hours: float
    window_stage: str
    scores: ScoreBreakdown
    growth_scores: GrowthScoreBreakdown | None = None
    total_score: float
    updated_at: str


class ClusterDetailOut(TopicClusterOut):
    items: list[RawItemOut] = Field(default_factory=list)


class ClusterListResponse(BaseModel):
    total: int
    clusters: list[TopicClusterOut]


class ClusterRebuildResponse(BaseModel):
    processed_items: int
    cluster_count: int
    golden_window_count: int
