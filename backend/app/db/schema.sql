PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS raw_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_hash TEXT NOT NULL UNIQUE,
    source_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL DEFAULT '',
    rank INTEGER,
    hot_score REAL NOT NULL DEFAULT 0.0,
    metrics_json TEXT NOT NULL DEFAULT '{}',
    region TEXT NOT NULL DEFAULT '',
    sub_sector TEXT NOT NULL DEFAULT '',
    published_at TEXT,
    fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_raw_items_platform ON raw_items(platform);
CREATE INDEX IF NOT EXISTS idx_raw_items_category ON raw_items(category);
CREATE INDEX IF NOT EXISTS idx_raw_items_fetched_at ON raw_items(fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_raw_items_source_id ON raw_items(source_id);
CREATE INDEX IF NOT EXISTS idx_raw_items_region ON raw_items(region);
CREATE INDEX IF NOT EXISTS idx_raw_items_sub_sector ON raw_items(sub_sector);

CREATE VIRTUAL TABLE IF NOT EXISTS raw_items_fts USING fts5(
    title,
    summary,
    platform,
    category,
    content='raw_items',
    content_rowid='id',
    tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS raw_items_ai AFTER INSERT ON raw_items BEGIN
    INSERT INTO raw_items_fts(rowid, title, summary, platform, category)
    VALUES (new.id, new.title, new.summary, new.platform, new.category);
END;

CREATE TRIGGER IF NOT EXISTS raw_items_ad AFTER DELETE ON raw_items BEGIN
    INSERT INTO raw_items_fts(raw_items_fts, rowid, title, summary, platform, category)
    VALUES ('delete', old.id, old.title, old.summary, old.platform, old.category);
END;

CREATE TRIGGER IF NOT EXISTS raw_items_au AFTER UPDATE ON raw_items BEGIN
    INSERT INTO raw_items_fts(raw_items_fts, rowid, title, summary, platform, category)
    VALUES ('delete', old.id, old.title, old.summary, old.platform, old.category);
    INSERT INTO raw_items_fts(rowid, title, summary, platform, category)
    VALUES (new.id, new.title, new.summary, new.platform, new.category);
END;

CREATE TABLE IF NOT EXISTS fetch_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    status TEXT NOT NULL,
    fetched_count INTEGER NOT NULL DEFAULT 0,
    inserted_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fetch_logs_source_created ON fetch_logs(source_id, created_at DESC);

CREATE TABLE IF NOT EXISTS item_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_hash TEXT NOT NULL,
    rank INTEGER,
    hot_score REAL NOT NULL DEFAULT 0.0,
    captured_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_item_snapshots_hash_time ON item_snapshots(item_hash, captured_at ASC);

CREATE TABLE IF NOT EXISTS topic_clusters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cluster_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    first_platform TEXT NOT NULL,
    platforms_json TEXT NOT NULL DEFAULT '[]',
    spread_path_json TEXT NOT NULL DEFAULT '[]',
    item_count INTEGER NOT NULL DEFAULT 1,
    platform_count INTEGER NOT NULL DEFAULT 1,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    age_hours REAL NOT NULL DEFAULT 0.0,
    window_stage TEXT NOT NULL DEFAULT '萌芽期',
    resonance_score REAL NOT NULL DEFAULT 0.0,
    velocity_score REAL NOT NULL DEFAULT 0.0,
    emotion_score REAL NOT NULL DEFAULT 0.0,
    blue_ocean_score REAL NOT NULL DEFAULT 0.0,
    fit_score REAL NOT NULL DEFAULT 0.0,
    total_score REAL NOT NULL DEFAULT 0.0,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_topic_clusters_score ON topic_clusters(total_score DESC);
CREATE INDEX IF NOT EXISTS idx_topic_clusters_stage ON topic_clusters(window_stage);

CREATE TABLE IF NOT EXISTS cluster_items (
    cluster_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    similarity REAL NOT NULL DEFAULT 1.0,
    PRIMARY KEY (cluster_id, item_id),
    FOREIGN KEY (cluster_id) REFERENCES topic_clusters(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES raw_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_feeds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    platform TEXT NOT NULL,
    category TEXT NOT NULL,
    feed_url TEXT NOT NULL UNIQUE,
    tier TEXT NOT NULL DEFAULT 'L2',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS social_deep_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_hash TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    full_text TEXT NOT NULL DEFAULT '',
    top_comments_json TEXT NOT NULL DEFAULT '[]',
    provider TEXT NOT NULL DEFAULT 'html_extract',
    status TEXT NOT NULL DEFAULT 'ok',
    note TEXT NOT NULL DEFAULT '',
    fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topic_briefs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    topic_title TEXT NOT NULL,
    cluster_id INTEGER,
    item_hashes_json TEXT NOT NULL DEFAULT '[]',
    persona TEXT NOT NULL DEFAULT '',
    custom_instruction TEXT NOT NULL DEFAULT '',
    engine_mode TEXT NOT NULL DEFAULT 'heuristic_fallback',
    model_used TEXT NOT NULL DEFAULT '',
    result_json TEXT NOT NULL,
    markdown_output TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_topic_briefs_created ON topic_briefs(created_at DESC);

