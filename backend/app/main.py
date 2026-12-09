from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.open_api import open_router
from app.api.routes import router
from app.collectors.registry import registry
from app.core.config import settings
from app.db.database import db
from app.engine.scorer import rebuild_topic_clusters

logger = logging.getLogger("whimsy_box")


async def scheduled_collect_job() -> None:
    results = await registry.run_all(database=db)
    rebuild = rebuild_topic_clusters(database=db)
    ok_count = sum(1 for r in results if r.status == "ok")
    total_inserted = sum(r.inserted_count for r in results)
    logger.info(
        "Scheduled L1 collect completed: %d/%d ok, %d new items, %d clusters (%d golden)",
        ok_count,
        len(results),
        total_inserted,
        rebuild.cluster_count,
        rebuild.golden_window_count,
    )


def _is_db_stale(max_age_minutes: int = 30) -> bool:
    stats = db.get_stats()
    if not stats.last_fetched_at:
        return True
    try:
        last_dt = datetime.fromisoformat(stats.last_fetched_at.replace("Z", "+00:00"))
        if last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        age_min = (datetime.now(timezone.utc) - last_dt).total_seconds() / 60.0
        return age_min >= max_age_minutes
    except Exception:
        return True


async def _startup_catchup_collect() -> None:
    try:
        logger.info("Detected stale local DB (>30m); running startup L1 catch-up collect...")
        await scheduled_collect_job()
    except Exception:
        logger.exception("Startup catch-up collect failed")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    scheduler: AsyncIOScheduler | None = None
    startup_task: asyncio.Task[None] | None = None
    if settings.scheduler_enabled:
        scheduler = AsyncIOScheduler()
        scheduler.add_job(
            scheduled_collect_job,
            "interval",
            minutes=settings.collect_interval_minutes,
            id="l1_periodic_collect",
            replace_existing=True,
        )
        scheduler.start()
        if _is_db_stale(max_age_minutes=30):
            startup_task = asyncio.create_task(_startup_catchup_collect())
    try:
        yield
    finally:
        if startup_task is not None and not startup_task.done():
            startup_task.cancel()
        if scheduler is not None:
            scheduler.shutdown(wait=False)


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(open_router)
