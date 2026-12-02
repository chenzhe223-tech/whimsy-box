from __future__ import annotations

import asyncio
import time

from app.collectors.ai_radar import build_ai_radar_collectors
from app.collectors.base import BaseCollector
from app.collectors.breaking_news import build_breaking_news_collectors
from app.collectors.horizon_sources import build_horizon_collectors
from app.collectors.hot_boards import build_default_hot_collectors
from app.collectors.rss_news import build_default_rss_collectors
from app.db.database import Database, db
from app.models.item import FetchResult, SourceMeta


class CollectorRegistry:
    def __init__(self, collectors: list[BaseCollector] | None = None) -> None:
        items = collectors if collectors is not None else [
            *build_breaking_news_collectors(),
            *build_default_hot_collectors(),
            *build_default_rss_collectors(),
            *build_ai_radar_collectors(),
            *build_horizon_collectors(),
        ]
        self._collectors: dict[str, BaseCollector] = {c.source_id: c for c in items}

    def list_sources(self, database: Database = db) -> list[SourceMeta]:
        logs = database.get_latest_fetch_logs()
        result: list[SourceMeta] = []
        for collector in self._collectors.values():
            meta = collector.meta()
            log = logs.get(collector.source_id)
            if log:
                meta.last_status = log["status"]
                meta.last_fetched_at = log["created_at"]
                meta.last_count = log["fetched_count"]
                meta.last_error = log["error_message"]
            result.append(meta)
        return result

    def get(self, source_id: str) -> BaseCollector | None:
        return self._collectors.get(source_id)

    async def run_one(
        self,
        source_id: str,
        database: Database = db,
    ) -> FetchResult:
        collector = self._collectors.get(source_id)
        if collector is None:
            raise KeyError(f"Unknown source_id: {source_id}")

        start = time.perf_counter()
        try:
            items = await collector.collect()
            inserted = database.upsert_items(items)
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            res = FetchResult(
                source_id=collector.source_id,
                platform=collector.platform,
                status="ok",
                fetched_count=len(items),
                inserted_count=inserted,
                duration_ms=elapsed_ms,
            )
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            res = FetchResult(
                source_id=collector.source_id,
                platform=collector.platform,
                status="error",
                error_message=f"{type(exc).__name__}: {exc}",
                duration_ms=elapsed_ms,
            )

        database.record_fetch_log(res)
        return res

    async def run_all(
        self,
        source_ids: list[str] | None = None,
        database: Database = db,
    ) -> list[FetchResult]:
        targets = source_ids if source_ids else list(self._collectors.keys())
        tasks = [self.run_one(sid, database=database) for sid in targets]
        return list(await asyncio.gather(*tasks))


registry = CollectorRegistry()
