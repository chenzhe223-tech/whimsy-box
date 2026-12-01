from typing import Any
from pydantic import BaseModel, Field


class RawItemCreate(BaseModel):
    item_hash: str
    source_id: str
    platform: str
    category: str
    title: str
    summary: str = ""
    url: str = ""
    author: str = ""
    rank: int | None = None
    hot_score: float = 0.0
    metrics: dict[str, Any] = Field(default_factory=dict)
    region: str = ""
    sub_sector: str = ""
    published_at: str | None = None
    fetched_at: str


class RawItemOut(BaseModel):
    id: int
    item_hash: str
    source_id: str
    platform: str
    category: str
    title: str
    summary: str
    url: str
    author: str
    rank: int | None = None
    hot_score: float
    metrics: dict[str, Any] = Field(default_factory=dict)
    region: str = ""
    sub_sector: str = ""
    published_at: str | None = None
    fetched_at: str


class SourceMeta(BaseModel):
    source_id: str
    name: str
    platform: str
    category: str
    tier: str = "L1"
    description: str = ""
    last_status: str | None = None
    last_fetched_at: str | None = None
    last_count: int = 0
    last_error: str = ""


class FetchResult(BaseModel):
    source_id: str
    platform: str
    status: str
    fetched_count: int = 0
    inserted_count: int = 0
    error_message: str = ""
    duration_ms: int = 0


class ItemListResponse(BaseModel):
    total: int
    items: list[RawItemOut]


class SearchResponse(BaseModel):
    query: str
    total: int
    items: list[RawItemOut]


class StatsResponse(BaseModel):
    total_items: int
    by_platform: dict[str, int]
    by_category: dict[str, int]
    last_fetched_at: str | None = None


class AiOverviewResponse(BaseModel):
    total_ai_items: int
    by_region: dict[str, int]
    by_sub_sector: dict[str, int]
    by_platform: dict[str, int]
    us_items: list[RawItemOut]
    cn_items: list[RawItemOut]
    global_items: list[RawItemOut]
    embodied_items: list[RawItemOut]
    ai_sources: list[SourceMeta]
