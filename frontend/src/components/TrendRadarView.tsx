import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp, Flame, RefreshCw, Sparkles } from "lucide-react";
import { fetchClusterDetail, fetchClusters, rebuildClusters } from "../api/client";
import type { ClusterDetail, RawItem, TopicCluster } from "../types/api";
import { formatRelativeTime, getPlatformLabel } from "../utils/exportBrief";

interface TrendRadarViewProps {
  selectedCategory: string;
  pinnedHashes: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onSendToStudio: (cluster: TopicCluster) => void;
}

const WINDOW_STAGES = ["", "黄金窗口", "萌芽期", "峰值内卷", "长尾衰退"];

export function TrendRadarView({
  selectedCategory,
  pinnedHashes,
  onTogglePin,
  onSendToStudio,
}: TrendRadarViewProps) {
  const [clusters, setClusters] = useState<TopicCluster[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [windowStage, setWindowStage] = useState<string>("");
  const [minPlatforms, setMinPlatforms] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [rebuilding, setRebuilding] = useState<boolean>(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<number, ClusterDetail>>({});

  const loadClusters = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchClusters({
        category: selectedCategory || undefined,
        window_stage: windowStage || undefined,
        min_platforms: minPlatforms > 1 ? minPlatforms : undefined,
        limit: 50,
      });
      setClusters(res.clusters);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, windowStage, minPlatforms]);

  useEffect(() => {
    void loadClusters();
  }, [loadClusters]);

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      await rebuildClusters(48);
      setDetails({});
      await loadClusters();
    } finally {
      setRebuilding(false);
    }
  };

  const handleExpand = async (clusterId: number) => {
    if (expandedId === clusterId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(clusterId);
    if (!details[clusterId]) {
      const detail = await fetchClusterDetail(clusterId);
      setDetails((prev) => ({ ...prev, [clusterId]: detail }));
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div className="chip-row">
          {WINDOW_STAGES.map((stage) => (
            <button
              key={stage || "all"}
              type="button"
              className={`chip ${windowStage === stage ? "chip-active" : ""}`}
              onClick={() => setWindowStage(stage)}
            >
              {stage || "全部窗口"}
            </button>
          ))}
          <button
            type="button"
            className={`chip ${minPlatforms >= 2 ? "chip-active" : ""}`}
            onClick={() => setMinPlatforms((v) => (v >= 2 ? 1 : 2))}
          >
            仅看跨平台共振 (≥2)
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>共 {total} 个话题簇</span>
          <button
            type="button"
            className="btn"
            disabled={rebuilding}
            onClick={handleRebuild}
          >
            <RefreshCw size={13} className={rebuilding ? "spin" : ""} />
            {rebuilding ? "重算中..." : "重算趋势聚类"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">正在加载五维趋势雷达...</div>
      ) : clusters.length === 0 ? (
        <div className="empty-state">
          <p>暂无已聚类的话题簇。请先执行一次全量采集，或点击“重算趋势聚类”。</p>
          <button type="button" className="btn btn-primary" onClick={handleRebuild}>
            立即生成趋势雷达
          </button>
        </div>
      ) : (
        <div className="cluster-grid">
          {clusters.map((c, idx) => {
            const isExpanded = expandedId === c.id;
            const detail = details[c.id];
            const isGolden = c.window_stage === "黄金窗口";

            return (
              <article key={c.id} className={`cluster-card ${isGolden ? "golden" : ""}`}>
                <div className="cluster-top">
                  <div style={{ display: "flex", gap: 12, flex: 1, minWidth: 0 }}>
                    <span
                      className={`rank-num ${
                        idx === 0 ? "rank-1" : idx === 1 ? "rank-2" : idx === 2 ? "rank-3" : ""
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="card-meta-left">
                        <span className={`stage-badge ${isGolden ? "stage-golden" : ""}`}>
                          {isGolden && <Flame size={11} />}
                          {c.window_stage} · {c.age_hours.toFixed(1)}h
                        </span>
                        <span className="pill pill-category">{c.category}</span>
                        <span className="pill pill-platform">
                          跨 {c.platform_count} 平台 · {c.item_count} 条
                        </span>
                      </div>

                      <div className="item-title" style={{ marginTop: 6 }}>
                        {c.title}
                      </div>

                      <div className="spread-row">
                        <span style={{ color: "var(--ink-faint)" }}>扩散：</span>
                        {c.spread_path.map((hop, hIdx) => (
                          <span key={hop.platform} className="spread-hop">
                            {hIdx > 0 && <ArrowRight size={11} style={{ opacity: 0.45 }} />}
                            <span>{getPlatformLabel(hop.platform)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 10.5, color: "var(--ink-faint)" }}>五维评分</div>
                    <div className="cluster-score">{c.total_score.toFixed(1)}</div>
                  </div>
                </div>

                <div className="score-bars">
                  {[
                    ["共振 30%", c.scores.resonance],
                    ["增速 25%", c.scores.velocity],
                    ["情绪 20%", c.scores.emotion],
                    ["蓝海 15%", c.scores.blue_ocean],
                    ["契合 10%", c.scores.fit],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="score-cell">
                      <div className="score-cell-head">
                        <span>{label}</span>
                        <span>{Number(val).toFixed(0)}</span>
                      </div>
                      <div className="heat-bar">
                        <div className="heat-fill" style={{ width: `${Math.min(100, Number(val))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                  <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    首发：{getPlatformLabel(c.first_platform)} · 更新于 {formatRelativeTime(c.updated_at)}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: "4px 10px", fontSize: 12 }}
                      onClick={() => onSendToStudio(c)}
                    >
                      <Sparkles size={13} />
                      送入深思工坊
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "4px 10px", fontSize: 12 }}
                      onClick={() => void handleExpand(c.id)}
                    >
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {isExpanded ? "收起信源明细" : `查看 ${c.item_count} 条关联信源`}
                    </button>
                  </div>
                </div>

                {isExpanded && detail && (
                  <div className="cluster-items-box">
                    {detail.items.map((it) => {
                      const pinned = pinnedHashes.has(it.item_hash);
                      return (
                        <div key={it.item_hash} className="cluster-subitem">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <span className="pill pill-platform" style={{ marginRight: 8 }}>
                              {getPlatformLabel(it.platform)}
                            </span>
                            {it.url ? (
                              <a href={it.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 500 }}>
                                {it.title}
                              </a>
                            ) : (
                              <span style={{ fontWeight: 500 }}>{it.title}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`micro-btn ${pinned ? "active" : ""}`}
                            onClick={() => onTogglePin(it)}
                          >
                            {pinned ? "已入篮" : "+ 入篮"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
