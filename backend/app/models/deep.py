from __future__ import annotations

from pydantic import BaseModel, Field

from app.models.item import RawItemOut


class CustomFeedCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    platform: str = Field(..., description="如 wechat_mp / wechat_video / xiaohongshu / custom_rss")
    category: str = Field(default="公众号标杆")
    feed_url: str = Field(..., min_length=8)
    tier: str = Field(default="L2")


class CustomFeedOut(BaseModel):
    id: int
    name: str
    platform: str
    category: str
    feed_url: str
    tier: str
    enabled: bool
    created_at: str


class LiveProviderStatus(BaseModel):
    provider: str
    status: str
    count: int = 0
    error: str = ""


class LiveSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=120)
    platforms: list[str] = Field(default_factory=list)
    limit: int = Field(default=30, ge=1, le=100)


class LiveSearchResponse(BaseModel):
    query: str
    local_count: int
    live_fetched_count: int
    live_inserted_count: int
    providers: list[LiveProviderStatus] = Field(default_factory=list)
    items: list[RawItemOut] = Field(default_factory=list)


class DeepComment(BaseModel):
    author: str = ""
    text: str
    likes: int = 0


class DeepFetchRequest(BaseModel):
    item_hash: str
    url: str = ""
    platform: str = ""
    title: str = ""


class DeepNoteOut(BaseModel):
    item_hash: str
    platform: str
    source_url: str
    full_text: str
    top_comments: list[DeepComment] = Field(default_factory=list)
    provider: str
    status: str
    note: str = ""
    fetched_at: str
