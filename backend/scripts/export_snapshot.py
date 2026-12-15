from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path

from app.collectors.ai_radar import AI_SOURCE_IDS
from app.collectors.breaking_news import compute_age_hours
from app.collectors.horizon_sources import HORIZON_SOURCE_IDS
from app.collectors.registry import registry
from app.db.database import db
from app.engine.horizon_digest import build_daily_digest
from app.engine.scorer import rebuild_topic_clusters


def _freshness_rank_key(item) -> float:
    age_h = compute_age_hours(item.published_at or item.fetched_at)
    bonus = 0.0
    if age_h is not None:
        if age_h <= 6.0:
            bonus = 14.0
        elif age_h <= 18.0:
            bonus = 6.0
        elif age_h > 36.0:
            bonus = -28.0
    return float(item.hot_score) + bonus


async def export_static_api(out_dir: Path, collect_live: bool = True) -> None:
    db.init_db()
    if collect_live:
        print("[export_snapshot] Running live L1 + AI collectors...")
        results = await registry.run_all(database=db)
        ok = sum(1 for r in results if r.status == "ok")
        fetched = sum(r.fetched_count for r in results)
        print(f"[export_snapshot] Collected {ok}/{len(results)} sources, {fetched} items.")

    rebuild_topic_clusters(database=db)

    sources = registry.list_sources(database=db)
    target_ai_ids = set(AI_SOURCE_IDS) | set(HORIZON_SOURCE_IDS)
    ai_sources = [s for s in sources if s.source_id in target_ai_ids]
    stats = db.get_stats()
    total_items, raw_recent = db.list_items(hours=24, sort_by="hot_score", limit=240)
    if len(raw_recent) < 30:
        total_items, raw_recent = db.list_items(sort_by="hot_score", limit=200)
    items = sorted(raw_recent, key=_freshness_rank_key, reverse=True)[:140]
    ai_overview = db.get_ai_overview(ai_sources=ai_sources, hours=48, limit=30)
    if ai_overview.total_ai_items < 10:
        ai_overview = db.get_ai_overview(ai_sources=ai_sources, limit=30)
    total_clusters, clusters = db.list_clusters(limit=40)
    digest_payload = build_daily_digest(database=db, min_signal=6.5, limit=20)
    generated_at = datetime.now(timezone.utc).isoformat()

    out_dir.mkdir(parents=True, exist_ok=True)

    items_payload = {
        "schema": "davylab.whimsybox.items.v1",
        "brand": "DAVYLAB",
        "generated_at": generated_at,
        "total": total_items,
        "items": [i.model_dump() for i in items],
    }
    ai_payload = {
        "schema": "davylab.whimsybox.ai.v1",
        "brand": "DAVYLAB",
        "generated_at": generated_at,
        **ai_overview.model_dump(),
    }
    clusters_payload = {
        "schema": "davylab.whimsybox.clusters.v1",
        "brand": "DAVYLAB",
        "generated_at": generated_at,
        "total": total_clusters,
        "clusters": [c.model_dump() for c in clusters],
    }
    radar_payload = {
        "schema": "davylab.whimsybox.radar.v1",
        "brand": "DAVYLAB",
        "generated_at": generated_at,
        "stats": stats.model_dump(),
        "sources": [s.model_dump() for s in sources],
        "items": items_payload,
        "ai": ai_payload,
        "clusters": clusters_payload,
    }

    (out_dir / "items.json").write_text(
        json.dumps(items_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "ai.json").write_text(
        json.dumps(ai_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "clusters.json").write_text(
        json.dumps(clusters_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "radar.json").write_text(
        json.dumps(radar_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    from scripts.newsroom import export_newsroom
    _, pool = db.list_items(hours=48, sort_by="hot_score", limit=3000)
    await asyncio.to_thread(export_newsroom, out_dir, [i.model_dump(mode="json") for i in (pool or items)], generated_at, collect_live)

    (out_dir / "digest.json").write_text(
        json.dumps(digest_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"[export_snapshot] Exported snapshot to {out_dir}: "
        f"{len(items)} items, {ai_overview.total_ai_items} AI items, {len(clusters)} clusters, "
        f"{digest_payload['high_signal_count']} high-signal digest items."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Whimsy-Box static Open API JSON snapshots.")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "frontend" / "public" / "api" / "v1",
        help="Output directory for JSON snapshot files",
    )
    parser.add_argument(
        "--no-collect",
        action="store_true",
        help="Skip live network collection and export directly from existing SQLite DB",
    )
    args = parser.parse_args()
    asyncio.run(export_static_api(args.out, collect_live=not args.no_collect))


if __name__ == "__main__":
    main()

