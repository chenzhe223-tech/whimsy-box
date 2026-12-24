from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app.collectors.ai_radar import classify_ai_region_and_sector, refine_item_category
from app.core.config import settings
from app.models.brief import DeepThinkResult, TopicBriefOut, TopicBriefSummary
from app.models.cluster import ClusterDetailOut, GrowthScoreBreakdown, ScoreBreakdown, SpreadHop, TopicClusterOut
from app.models.deep import CustomFeedCreate, CustomFeedOut, DeepComment, DeepNoteOut
from app.models.item import AiOverviewResponse, FetchResult, RawItemCreate, RawItemOut, SourceMeta, StatsResponse


SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or settings.resolved_db_path

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def init_db(self) -> None:
        schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
        with self._connect() as conn:
            has_raw_items = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='raw_items'"
            ).fetchone()
            if has_raw_items:
                cols = {
                    row["name"]
                    for row in conn.execute("PRAGMA table_info(raw_items)").fetchall()
                }
                if "region" not in cols:
                    conn.execute("ALTER TABLE raw_items ADD COLUMN region TEXT NOT NULL DEFAULT ''")
                if "sub_sector" not in cols:
                    conn.execute("ALTER TABLE raw_items ADD COLUMN sub_sector TEXT NOT NULL DEFAULT ''")
            conn.executescript(schema_sql)

    @staticmethod
    def _row_to_item(row: sqlite3.Row) -> RawItemOut:
        try:
            metrics = json.loads(row["metrics_json"]) if row["metrics_json"] else {}
        except json.JSONDecodeError:
            metrics = {}
        row_keys = set(row.keys())
        return RawItemOut(
            id=row["id"],
            item_hash=row["item_hash"],
            source_id=row["source_id"],
            platform=row["platform"],
            category=row["category"],
            title=row["title"],
            summary=row["summary"],
            url=row["url"],
            author=row["author"],
            rank=row["rank"],
            hot_score=row["hot_score"],
            metrics=metrics,
            region=row["region"] if "region" in row_keys else "",
            sub_sector=row["sub_sector"] if "sub_sector" in row_keys else "",
            published_at=row["published_at"],
            fetched_at=row["fetched_at"],
        )

    def upsert_items(self, items: list[RawItemCreate]) -> int:
        if not items:
            return 0
        inserted = 0
        sql = """
        INSERT INTO raw_items (
            item_hash, source_id, platform, category, title, summary, url,
            author, rank, hot_score, metrics_json, region, sub_sector, published_at, fetched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_hash) DO UPDATE SET
            category = excluded.category,
            summary = CASE WHEN excluded.summary != '' THEN excluded.summary ELSE raw_items.summary END,
            rank = COALESCE(excluded.rank, raw_items.rank),
            hot_score = MAX(raw_items.hot_score, excluded.hot_score),
            metrics_json = CASE WHEN excluded.metrics_json != '{}' THEN excluded.metrics_json ELSE raw_items.metrics_json END,
            region = excluded.region,
            sub_sector = excluded.sub_sector,
            fetched_at = excluded.fetched_at
        """
        with self._connect() as conn:
            for item in items:
                region = item.region
                sub_sector = item.sub_sector
                if not region or not sub_sector:
                    is_ai, auto_region, auto_sector = classify_ai_region_and_sector(
                        item.title,
                        item.summary,
                        default_region=region,
                        force_ai=(item.category == "AI与具身智能"),
                    )
                    if is_ai:
                        region = region or auto_region
                        sub_sector = sub_sector or auto_sector
                refined_category = refine_item_category(
                    item.title,
                    item.summary,
                    item.category,
                    sub_sector=sub_sector,
                )

                before = conn.execute(
                    "SELECT 1 FROM raw_items WHERE item_hash = ?",
                    (item.item_hash,),
                ).fetchone()
                conn.execute(
                    sql,
                    (
                        item.item_hash,
                        item.source_id,
                        item.platform,
                        refined_category,
                        item.title.strip(),
                        item.summary.strip(),
                        item.url.strip(),
                        item.author.strip(),
                        item.rank,
                        float(item.hot_score),
                        json.dumps(item.metrics, ensure_ascii=False),
                        region,
                        sub_sector,
                        item.published_at,
                        item.fetched_at,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO item_snapshots (item_hash, rank, hot_score, captured_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (item.item_hash, item.rank, float(item.hot_score), item.fetched_at),
                )
                if before is None:
                    inserted += 1
        return inserted

    def record_fetch_log(self, result: FetchResult) -> None:
        sql = """
        INSERT INTO fetch_logs (
            source_id, platform, status, fetched_count, inserted_count,
            error_message, duration_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """
        with self._connect() as conn:
            conn.execute(
                sql,
                (
                    result.source_id,
                    result.platform,
                    result.status,
                    result.fetched_count,
                    result.inserted_count,
                    result.error_message[:500],
                    result.duration_ms,
                    utc_now_iso(),
                ),
            )

    def get_latest_fetch_logs(self) -> dict[str, dict[str, Any]]:
        sql = """
        SELECT l.*
        FROM fetch_logs l
        INNER JOIN (
            SELECT source_id, MAX(id) AS max_id
            FROM fetch_logs
            GROUP BY source_id
        ) latest ON l.id = latest.max_id
        """
        with self._connect() as conn:
            rows = conn.execute(sql).fetchall()
        return {row["source_id"]: dict(row) for row in rows}

    def list_items(
        self,
        platform: str | None = None,
        category: str | None = None,
        source_id: str | None = None,
        hours: int | None = None,
        sort_by: str = "fetched_at",
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[int, list[RawItemOut]]:
        where: list[str] = []
        params: list[Any] = []

        if platform:
            where.append("platform = ?")
            params.append(platform)
        if category:
            where.append("category = ?")
            params.append(category)
        if source_id:
            where.append("source_id = ?")
            params.append(source_id)
        if hours is not None and hours > 0:
            cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
            where.append("fetched_at >= ?")
            params.append(cutoff)

        where_sql = f"WHERE {' AND '.join(where)}" if where else ""
        order_sql = (
            "ORDER BY hot_score DESC, fetched_at DESC"
            if sort_by == "hot_score"
            else "ORDER BY fetched_at DESC, COALESCE(rank, 9999) ASC"
        )

        with self._connect() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM raw_items {where_sql}",
                params,
            ).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM raw_items {where_sql} {order_sql} LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()

        return total, [self._row_to_item(r) for r in rows]

    def search_items(
        self,
        query: str,
        platform: str | None = None,
        category: str | None = None,
        limit: int = 50,
    ) -> tuple[int, list[RawItemOut]]:
        cleaned = query.strip()
        if not cleaned:
            return self.list_items(platform=platform, category=category, limit=limit)

        tokens = [t for t in cleaned.split() if t]
        filters: list[str] = []
        filter_params: list[Any] = []
        if platform:
            filters.append("r.platform = ?")
            filter_params.append(platform)
        if category:
            filters.append("r.category = ?")
            filter_params.append(category)

        like_clauses: list[str] = []
        like_params: list[Any] = []
        for token in tokens:
            like_clauses.append("(r.title LIKE ? OR r.summary LIKE ?)")
            pattern = f"%{token}%"
            like_params.extend([pattern, pattern])

        all_where = [*filters, *like_clauses]
        where_sql = f"WHERE {' AND '.join(all_where)}" if all_where else ""

        with self._connect() as conn:
            # 优先使用 FTS5 进行词元匹配，再补充 LIKE 保障中文连续词片段命中
            fts_ids: list[int] = []
            try:
                fts_query = " AND ".join(
                    f'"{t.replace(chr(34), "")}"' for t in tokens if t.replace('"', "")
                )
                if fts_query:
                    fts_where = ["raw_items_fts MATCH ?", *filters]
                    fts_rows = conn.execute(
                        f"""
                        SELECT r.id
                        FROM raw_items_fts
                        JOIN raw_items r ON r.id = raw_items_fts.rowid
                        WHERE {' AND '.join(fts_where)}
                        ORDER BY bm25(raw_items_fts), r.fetched_at DESC
                        LIMIT ?
                        """,
                        [fts_query, *filter_params, limit],
                    ).fetchall()
                    fts_ids = [r["id"] for r in fts_rows]
            except sqlite3.OperationalError:
                fts_ids = []

            total = conn.execute(
                f"SELECT COUNT(*) FROM raw_items r {where_sql}",
                [*filter_params, *like_params],
            ).fetchone()[0]

            like_rows = conn.execute(
                f"""
                SELECT r.*
                FROM raw_items r
                {where_sql}
                ORDER BY r.hot_score DESC, r.fetched_at DESC
                LIMIT ?
                """,
                [*filter_params, *like_params, limit],
            ).fetchall()

            by_id: dict[int, sqlite3.Row] = {r["id"]: r for r in like_rows}
            if fts_ids:
                missing_ids = [i for i in fts_ids if i not in by_id]
                if missing_ids:
                    placeholders = ",".join("?" for _ in missing_ids)
                    extra_rows = conn.execute(
                        f"SELECT * FROM raw_items WHERE id IN ({placeholders})",
                        missing_ids,
                    ).fetchall()
                    for r in extra_rows:
                        by_id[r["id"]] = r

            ordered_ids: list[int] = []
            seen: set[int] = set()
            for item_id in fts_ids + [r["id"] for r in like_rows]:
                if item_id not in seen and item_id in by_id:
                    seen.add(item_id)
                    ordered_ids.append(item_id)

            final_rows = [by_id[i] for i in ordered_ids[:limit]]
            total = max(total, len(ordered_ids))

        return total, [self._row_to_item(r) for r in final_rows]

    def get_stats(self) -> StatsResponse:
        with self._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM raw_items").fetchone()[0]
            plat_rows = conn.execute(
                "SELECT platform, COUNT(*) AS cnt FROM raw_items GROUP BY platform ORDER BY cnt DESC"
            ).fetchall()
            cat_rows = conn.execute(
                "SELECT category, COUNT(*) AS cnt FROM raw_items GROUP BY category ORDER BY cnt DESC"
            ).fetchall()
            last_fetched = conn.execute(
                "SELECT MAX(fetched_at) FROM raw_items"
            ).fetchone()[0]

        return StatsResponse(
            total_items=total,
            by_platform={r["platform"]: r["cnt"] for r in plat_rows},
            by_category={r["category"]: r["cnt"] for r in cat_rows},
            last_fetched_at=last_fetched,
        )

    def get_recent_items_for_clustering(self, hours: int = 48, limit: int = 800) -> list[RawItemOut]:
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM raw_items
                WHERE fetched_at >= ?
                ORDER BY hot_score DESC, fetched_at DESC
                LIMIT ?
                """,
                (cutoff, limit),
            ).fetchall()
        return [self._row_to_item(r) for r in rows]

    def get_item_snapshots(self, item_hashes: list[str]) -> dict[str, list[dict[str, Any]]]:
        if not item_hashes:
            return {}
        placeholders = ",".join("?" for _ in item_hashes)
        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT item_hash, rank, hot_score, captured_at
                FROM item_snapshots
                WHERE item_hash IN ({placeholders})
                ORDER BY captured_at ASC
                """,
                item_hashes,
            ).fetchall()
        grouped: dict[str, list[dict[str, Any]]] = {}
        for r in rows:
            grouped.setdefault(r["item_hash"], []).append(dict(r))
        return grouped

    def replace_clusters(self, clusters_payload: list[dict[str, Any]]) -> int:
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute("DELETE FROM cluster_items")
            conn.execute("DELETE FROM topic_clusters")
            for c in clusters_payload:
                cur = conn.execute(
                    """
                    INSERT INTO topic_clusters (
                        cluster_key, title, category, first_platform, platforms_json,
                        spread_path_json, item_count, platform_count, first_seen_at,
                        last_seen_at, age_hours, window_stage, resonance_score,
                        velocity_score, emotion_score, blue_ocean_score, fit_score,
                        total_score, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c["cluster_key"],
                        c["title"],
                        c["category"],
                        c["first_platform"],
                        json.dumps(c["platforms"], ensure_ascii=False),
                        json.dumps(c["spread_path"], ensure_ascii=False),
                        c["item_count"],
                        c["platform_count"],
                        c["first_seen_at"],
                        c["last_seen_at"],
                        c["age_hours"],
                        c["window_stage"],
                        c["scores"]["resonance"],
                        c["scores"]["velocity"],
                        c["scores"]["emotion"],
                        c["scores"]["blue_ocean"],
                        c["scores"]["fit"],
                        c["total_score"],
                        now,
                    ),
                )
                cluster_id = cur.lastrowid
                for item_id, sim in c["item_refs"]:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO cluster_items (cluster_id, item_id, similarity)
                        VALUES (?, ?, ?)
                        """,
                        (cluster_id, item_id, float(sim)),
                    )
        return len(clusters_payload)

    @staticmethod
    def _row_to_cluster(row: sqlite3.Row) -> TopicClusterOut:
        from app.engine.scorer import compute_growth_scores

        platforms = json.loads(row["platforms_json"]) if row["platforms_json"] else []
        raw_hops = json.loads(row["spread_path_json"]) if row["spread_path_json"] else []
        spread_path = [SpreadHop(**h) for h in raw_hops]
        growth = compute_growth_scores(
            title=row["title"],
            category=row["category"],
            window_stage=row["window_stage"],
            platform_count=row["platform_count"],
            resonance=row["resonance_score"],
            velocity=row["velocity_score"],
            emotion=row["emotion_score"],
            blue_ocean=row["blue_ocean_score"],
            fit=row["fit_score"],
            total_score=row["total_score"],
        )
        return TopicClusterOut(
            id=row["id"],
            cluster_key=row["cluster_key"],
            title=row["title"],
            category=row["category"],
            first_platform=row["first_platform"],
            platforms=platforms,
            spread_path=spread_path,
            item_count=row["item_count"],
            platform_count=row["platform_count"],
            first_seen_at=row["first_seen_at"],
            last_seen_at=row["last_seen_at"],
            age_hours=row["age_hours"],
            window_stage=row["window_stage"],
            scores=ScoreBreakdown(
                resonance=row["resonance_score"],
                velocity=row["velocity_score"],
                emotion=row["emotion_score"],
                blue_ocean=row["blue_ocean_score"],
                fit=row["fit_score"],
            ),
            growth_scores=GrowthScoreBreakdown(**growth),
            total_score=row["total_score"],
            updated_at=row["updated_at"],
        )

    def list_clusters(
        self,
        category: str | None = None,
        window_stage: str | None = None,
        min_platforms: int | None = None,
        limit: int = 50,
    ) -> tuple[int, list[TopicClusterOut]]:
        where: list[str] = []
        params: list[Any] = []
        if category:
            where.append("category = ?")
            params.append(category)
        if window_stage:
            where.append("window_stage = ?")
            params.append(window_stage)
        if min_platforms is not None and min_platforms > 0:
            where.append("platform_count >= ?")
            params.append(min_platforms)

        where_sql = f"WHERE {' AND '.join(where)}" if where else ""
        with self._connect() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM topic_clusters {where_sql}",
                params,
            ).fetchone()[0]
            rows = conn.execute(
                f"""
                SELECT * FROM topic_clusters
                {where_sql}
                ORDER BY total_score DESC, platform_count DESC, updated_at DESC
                LIMIT ?
                """,
                [*params, limit],
            ).fetchall()
        return total, [self._row_to_cluster(r) for r in rows]

    def get_cluster_detail(self, cluster_id: int) -> ClusterDetailOut | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM topic_clusters WHERE id = ?",
                (cluster_id,),
            ).fetchone()
            if row is None:
                return None
            item_rows = conn.execute(
                """
                SELECT r.*
                FROM cluster_items ci
                JOIN raw_items r ON r.id = ci.item_id
                WHERE ci.cluster_id = ?
                ORDER BY r.hot_score DESC, r.fetched_at DESC
                """,
                (cluster_id,),
            ).fetchall()
        base = self._row_to_cluster(row)
        return ClusterDetailOut(
            **base.model_dump(),
            items=[self._row_to_item(r) for r in item_rows],
        )

    def get_item_by_hash(self, item_hash: str) -> RawItemOut | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM raw_items WHERE item_hash = ?",
                (item_hash,),
            ).fetchone()
        return self._row_to_item(row) if row else None

    def list_custom_feeds(self, only_enabled: bool = False) -> list[CustomFeedOut]:
        where = "WHERE enabled = 1" if only_enabled else ""
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM custom_feeds {where} ORDER BY id DESC"
            ).fetchall()
        return [
            CustomFeedOut(
                id=r["id"],
                name=r["name"],
                platform=r["platform"],
                category=r["category"],
                feed_url=r["feed_url"],
                tier=r["tier"],
                enabled=bool(r["enabled"]),
                created_at=r["created_at"],
            )
            for r in rows
        ]

    def add_custom_feed(self, payload: CustomFeedCreate) -> CustomFeedOut:
        now = utc_now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO custom_feeds (name, platform, category, feed_url, tier, enabled, created_at)
                VALUES (?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    payload.name.strip(),
                    payload.platform.strip(),
                    payload.category.strip(),
                    payload.feed_url.strip(),
                    payload.tier.strip() or "L2",
                    now,
                ),
            )
            feed_id = cur.lastrowid
        return CustomFeedOut(
            id=int(feed_id),
            name=payload.name.strip(),
            platform=payload.platform.strip(),
            category=payload.category.strip(),
            feed_url=payload.feed_url.strip(),
            tier=payload.tier.strip() or "L2",
            enabled=True,
            created_at=now,
        )

    def delete_custom_feed(self, feed_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM custom_feeds WHERE id = ?", (feed_id,))
        return cur.rowcount > 0

    def save_deep_note(self, note: DeepNoteOut) -> DeepNoteOut:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO social_deep_notes (
                    item_hash, platform, source_url, full_text, top_comments_json,
                    provider, status, note, fetched_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(item_hash) DO UPDATE SET
                    full_text = excluded.full_text,
                    top_comments_json = excluded.top_comments_json,
                    provider = excluded.provider,
                    status = excluded.status,
                    note = excluded.note,
                    fetched_at = excluded.fetched_at
                """,
                (
                    note.item_hash,
                    note.platform,
                    note.source_url,
                    note.full_text,
                    json.dumps([c.model_dump() for c in note.top_comments], ensure_ascii=False),
                    note.provider,
                    note.status,
                    note.note,
                    note.fetched_at,
                ),
            )
        return note

    def get_deep_note(self, item_hash: str) -> DeepNoteOut | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM social_deep_notes WHERE item_hash = ?",
                (item_hash,),
            ).fetchone()
        if row is None:
            return None
        raw_comments = json.loads(row["top_comments_json"]) if row["top_comments_json"] else []
        return DeepNoteOut(
            item_hash=row["item_hash"],
            platform=row["platform"],
            source_url=row["source_url"],
            full_text=row["full_text"],
            top_comments=[DeepComment(**c) for c in raw_comments],
            provider=row["provider"],
            status=row["status"],
            note=row["note"],
            fetched_at=row["fetched_at"],
        )

    def save_topic_brief(
        self,
        topic_title: str,
        cluster_id: int | None,
        item_hashes: list[str],
        persona: str,
        custom_instruction: str,
        engine_mode: str,
        model_used: str,
        result: DeepThinkResult,
        markdown_output: str,
    ) -> TopicBriefOut:
        now = utc_now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO topic_briefs (
                    topic_title, cluster_id, item_hashes_json, persona,
                    custom_instruction, engine_mode, model_used,
                    result_json, markdown_output, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    topic_title,
                    cluster_id,
                    json.dumps(item_hashes, ensure_ascii=False),
                    persona,
                    custom_instruction,
                    engine_mode,
                    model_used,
                    result.model_dump_json(),
                    markdown_output,
                    now,
                ),
            )
            brief_id = int(cur.lastrowid)
        return TopicBriefOut(
            id=brief_id,
            topic_title=topic_title,
            cluster_id=cluster_id,
            item_hashes=item_hashes,
            persona=persona,
            custom_instruction=custom_instruction,
            engine_mode=engine_mode,
            model_used=model_used,
            result=result,
            markdown_output=markdown_output,
            created_at=now,
        )

    def list_topic_briefs(self, limit: int = 30) -> list[TopicBriefSummary]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, topic_title, cluster_id, engine_mode, model_used, created_at
                FROM topic_briefs
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [TopicBriefSummary(**dict(r)) for r in rows]

    def get_topic_brief(self, brief_id: int) -> TopicBriefOut | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM topic_briefs WHERE id = ?",
                (brief_id,),
            ).fetchone()
        if row is None:
            return None
        return TopicBriefOut(
            id=row["id"],
            topic_title=row["topic_title"],
            cluster_id=row["cluster_id"],
            item_hashes=json.loads(row["item_hashes_json"]) if row["item_hashes_json"] else [],
            persona=row["persona"],
            custom_instruction=row["custom_instruction"],
            engine_mode=row["engine_mode"],
            model_used=row["model_used"],
            result=DeepThinkResult.model_validate_json(row["result_json"]),
            markdown_output=row["markdown_output"],
            created_at=row["created_at"],
        )

    def delete_topic_brief(self, brief_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM topic_briefs WHERE id = ?", (brief_id,))
        return cur.rowcount > 0

    def backfill_ai_classifications(self) -> int:
        """为旧库中尚未标注 region/sub_sector 的条目补全 AI 与具身智能分类。"""
        updated = 0
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, summary, category FROM raw_items WHERE sub_sector = '' ORDER BY id DESC LIMIT 600"
            ).fetchall()
            for r in rows:
                is_ai, region, sub_sector = classify_ai_region_and_sector(
                    r["title"],
                    r["summary"],
                    force_ai=(r["category"] == "AI与具身智能"),
                )
                if is_ai:
                    conn.execute(
                        "UPDATE raw_items SET region = ?, sub_sector = ? WHERE id = ?",
                        (region, sub_sector, r["id"]),
                    )
                    updated += 1
        return updated

    def get_ai_overview(
        self,
        ai_sources: list[SourceMeta],
        sub_sector: str | None = None,
        hours: int | None = None,
        limit: int = 30,
    ) -> AiOverviewResponse:
        self.backfill_ai_classifications()
        where = ["(category = 'AI与具身智能' OR sub_sector != '')"]
        params: list[Any] = []
        if sub_sector:
            where.append("sub_sector = ?")
            params.append(sub_sector)
        if hours is not None and hours > 0:
            cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
            where.append("fetched_at >= ?")
            params.append(cutoff)

        where_sql = f"WHERE {' AND '.join(where)}"
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM raw_items {where_sql} ORDER BY hot_score DESC, fetched_at DESC LIMIT 300",
                params,
            ).fetchall()

        items = [self._row_to_item(r) for r in rows]
        by_region: dict[str, int] = {"US": 0, "CN": 0, "GLOBAL": 0}
        by_sub_sector: dict[str, int] = {}
        by_platform: dict[str, int] = {}

        us_items: list[RawItemOut] = []
        cn_items: list[RawItemOut] = []
        global_items: list[RawItemOut] = []
        embodied_items: list[RawItemOut] = []

        for item in items:
            reg = item.region if item.region in ("US", "CN", "GLOBAL") else "GLOBAL"
            by_region[reg] = by_region.get(reg, 0) + 1
            sec = item.sub_sector or "AI应用与生态"
            by_sub_sector[sec] = by_sub_sector.get(sec, 0) + 1
            by_platform[item.platform] = by_platform.get(item.platform, 0) + 1

            if reg == "US" and len(us_items) < limit:
                us_items.append(item)
            elif reg == "CN" and len(cn_items) < limit:
                cn_items.append(item)
            elif reg == "GLOBAL" and len(global_items) < limit:
                global_items.append(item)

            if sec == "具身智能与机器人" and len(embodied_items) < limit:
                embodied_items.append(item)

        return AiOverviewResponse(
            total_ai_items=len(items),
            by_region=by_region,
            by_sub_sector=by_sub_sector,
            by_platform=by_platform,
            us_items=us_items,
            cn_items=cn_items,
            global_items=global_items,
            embodied_items=embodied_items,
            ai_sources=ai_sources,
        )


db = Database()
