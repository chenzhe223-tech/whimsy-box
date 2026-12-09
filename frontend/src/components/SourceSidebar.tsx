import { RefreshCw } from "lucide-react";
import { isStaticSnapshotMode } from "../api/client";
import { LIVE_BROWSER_SOURCE_IDS } from "../api/liveBrowserCollector";
import type { SourceMeta, StatsResponse } from "../types/api";
import { formatRelativeTime } from "../utils/exportBrief";

interface SourceSidebarProps {
  sources: SourceMeta[];
  stats: StatsResponse | null;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  selectedSourceId: string;
  onSelectSourceId: (sourceId: string) => void;
  collectingSourceId: string | null;
  onRefreshSource: (sourceId: string) => void;
}

const ORDERED_CATEGORIES = [
  "社媒热榜",
  "短视频热榜",
  "社会新闻",
  "财经资讯",
  "科技资讯",
  "娱乐综艺",
];

export function SourceSidebar({
  sources,
  stats,
  selectedCategory,
  onSelectCategory,
  selectedSourceId,
  onSelectSourceId,
  collectingSourceId,
  onRefreshSource,
}: SourceSidebarProps) {
  const categoryCounts = stats?.by_category || {};
  const allCategories = Array.from(
    new Set([...ORDERED_CATEGORIES, ...Object.keys(categoryCounts)])
  );

  return (
    <aside className="sidebar">
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">内容赛道分类</span>
        </div>
        <div className="category-list">
          <button
            type="button"
            className={`category-btn ${!selectedCategory && !selectedSourceId ? "active" : ""}`}
            onClick={() => {
              onSelectCategory("");
              onSelectSourceId("");
            }}
          >
            <span>全部分类</span>
            <span className="count-badge">{stats?.total_items ?? 0}</span>
          </button>

          {allCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`category-btn ${selectedCategory === cat ? "active" : ""}`}
              onClick={() => {
                onSelectSourceId("");
                onSelectCategory(selectedCategory === cat ? "" : cat);
              }}
            >
              <span>{cat}</span>
              <span className="count-badge">{categoryCounts[cat] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">L1 信源监测 ({sources.length})</span>
        </div>
        <div className="source-list">
          {sources.map((src) => {
            const isBusy = collectingSourceId === src.source_id || collectingSourceId === "__all__";
            const isSnapshotOnly =
              isStaticSnapshotMode() && !LIVE_BROWSER_SOURCE_IDS.has(src.source_id);
            const statusClass =
              src.last_status === "ok"
                ? "ok"
                : src.last_status === "error"
                ? "error"
                : "";
            return (
              <div
                key={src.source_id}
                className={`source-row ${selectedSourceId === src.source_id ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="source-info"
                  onClick={() => {
                    onSelectCategory("");
                    onSelectSourceId(selectedSourceId === src.source_id ? "" : src.source_id);
                  }}
                  title={
                    src.last_error ||
                    (isSnapshotOnly
                      ? `${src.description}（当前为云端快照，实时单源刷新需连接后端或 Edge Worker）`
                      : src.description)
                  }
                >
                  <div className="source-name">{src.name}</div>
                  <div className="source-meta">
                    <span className={`source-dot ${statusClass}`} />
                    <span>{src.last_count > 0 ? `${src.last_count} 条` : src.tier}</span>
                    <span>
                      · {formatRelativeTime(src.last_fetched_at)}
                      {isSnapshotOnly ? " · 快照" : ""}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  disabled={isBusy}
                  title={
                    isSnapshotOnly
                      ? `刷新 ${src.name}（纯静态模式受 CORS 限制，需后端/Edge Worker）`
                      : `刷新 ${src.name}`
                  }
                  onClick={() => onRefreshSource(src.source_id)}
                >
                  <RefreshCw size={13} className={isBusy ? "spin" : ""} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
