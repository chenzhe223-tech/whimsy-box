from __future__ import annotations

import hashlib
import re
from abc import ABC, abstractmethod
from datetime import datetime, timezone

import httpx

from app.core.config import settings
from app.models.item import RawItemCreate, SourceMeta


DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def make_item_hash(platform: str, title: str, url: str = "") -> str:
    normalized_title = re.sub(r"\s+", " ", title.strip().lower())
    key = f"{platform}|{normalized_title}|{url.strip()}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:32]


def clean_html(text: str, max_len: int = 280) -> str:
    if not text:
        return ""
    stripped = re.sub(r"<[^>]+>", " ", text)
    stripped = re.sub(r"\s+", " ", stripped).strip()
    if len(stripped) > max_len:
        return stripped[: max_len - 1] + "…"
    return stripped


class BaseCollector(ABC):
    source_id: str
    name: str
    platform: str
    category: str
    tier: str = "L1"
    description: str = ""

    def meta(self) -> SourceMeta:
        return SourceMeta(
            source_id=self.source_id,
            name=self.name,
            platform=self.platform,
            category=self.category,
            tier=self.tier,
            description=self.description,
        )

    def create_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=httpx.Timeout(settings.http_timeout_seconds),
            headers=DEFAULT_HEADERS,
            follow_redirects=True,
        )

    @abstractmethod
    async def collect(self) -> list[RawItemCreate]:
        raise NotImplementedError
