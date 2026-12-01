from __future__ import annotations

import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path

from app.collectors.ai_radar import AI_SOURCE_IDS
from app.collectors.horizon_sources import HORIZON_SOURCE_IDS
from app.collectors.registry import registry
from app.db.database import db
from app.engine.horizon_digest import build_daily_digest
from app.engine.scorer import rebuild_topic_clusters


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
    total_items, items = db.list_items(sort_by="hot_score", limit=120)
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
