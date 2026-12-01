import { useEffect, useRef } from "react";
import { Globe, LayoutGrid, List, Search, X } from "lucide-react";

interface SearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onLiveSearch: () => void;
  liveSearching: boolean;
  sortBy: "hot_score" | "fetched_at";
  onSortByChange: (value: "hot_score" | "fetched_at") => void;
  hours: number | undefined;
  onHoursChange: (value: number | undefined) => void;
  viewMode: "grid" | "list";
  onViewModeChange: (mode: "grid" | "list") => void;
}

const QUICK_KEYWORDS = ["AI", "消费", "新能源", "政策", "职场", "股市", "综艺", "微信"];

export function SearchBar({
  query,
  onQueryChange,
  onSubmit,
  onLiveSearch,
  liveSearching,
  sortBy,
  onSortByChange,
  hours,
  onHoursChange,
  viewMode,
  onViewModeChange,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="search-panel">
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="search-input-wrap">
          <Search size={15} className="search-icon" />
          <input
            ref={inputRef}
            className="search-input"
            type="text"
            placeholder="实时检索全网热点（空格多词，如：新能源 降价 / AI 变现）..."
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="clear-btn"
              title="清空搜索"
              onClick={() => onQueryChange("")}
            >
              <X size={14} />
            </button>
          ) : (
            <span className="kbd-hint">/</span>
          )}
        </div>
        <button type="submit" className="btn btn-primary">
          本地检索
        </button>
        <button
          type="button"
          className="btn btn-teal"
          disabled={!query.trim() || liveSearching}
          onClick={onLiveSearch}
          title="同时联网拉取最新新闻与可选社媒 API 并入库"
        >
          <Globe size={14} className={liveSearching ? "spin" : ""} />
          {liveSearching ? "联邦搜索中..." : "联网联邦搜索"}
        </button>
      </form>

      <div className="search-toolbar">
        <div className="chip-row">
          <span style={{ fontSize: 11.5, color: "var(--ink-faint)" }}>热点雷达词：</span>
          {QUICK_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              className={`chip ${query === kw ? "chip-active" : ""}`}
              onClick={() => onQueryChange(query === kw ? "" : kw)}
            >
              {kw}
            </button>
          ))}
        </div>

        <div className="filter-controls">
          <select
            className="select-ctrl"
            value={hours ?? ""}
            onChange={(e) =>
              onHoursChange(e.target.value ? Number(e.target.value) : undefined)
            }
          >
            <option value="">全部时段</option>
            <option value="6">近 6 小时</option>
            <option value="24">近 24 小时</option>
            <option value="72">近 72 小时</option>
          </select>

          <select
            className="select-ctrl"
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as "hot_score" | "fetched_at")}
          >
            <option value="hot_score">热度优先</option>
            <option value="fetched_at">最新入库</option>
          </select>

          <div className="view-toggle" title="切换信息密度视图">
            <button
              type="button"
              className={viewMode === "grid" ? "active" : ""}
              onClick={() => onViewModeChange("grid")}
              title="多列高密度雷达矩阵"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              className={viewMode === "list" ? "active" : ""}
              onClick={() => onViewModeChange("list")}
              title="紧凑精读列表"
            >
              <List size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
