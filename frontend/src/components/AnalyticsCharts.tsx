import { getPlatformLabel, getPlatformTheme } from "../utils/exportBrief";

interface AiAnalyticsBoardProps {
  total: number;
  byRegion: Record<string, number>;
  bySubSector: Record<string, number>;
  byPlatform: Record<string, number>;
}

const SECTOR_COLORS: Record<string, string> = {
  具身智能与机器人: "#0ea5e9",
  大模型与Agent: "#6366f1",
  算力芯片与产业: "#f59e0b",
  投融资与政策: "#10b981",
  AI应用与生态: "#ec4899",
};

export function AiAnalyticsBoard({
  total,
  byRegion,
  bySubSector,
  byPlatform,
}: AiAnalyticsBoardProps) {
  const us = byRegion.US || 0;
  const cn = byRegion.CN || 0;
  const globalCount = byRegion.GLOBAL || 0;
  const regionSum = Math.max(1, us + cn + globalCount);

  const usPct = Math.round((us / regionSum) * 100);
  const cnPct = Math.round((cn / regionSum) * 100);
  const glPct = Math.max(0, 100 - usPct - cnPct);

  const sectors = Object.entries(bySubSector)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxSector = Math.max(1, ...sectors.map(([, v]) => v));

  const platforms = Object.entries(byPlatform)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxPlat = Math.max(1, ...platforms.map(([, v]) => v));

  // SVG Donut ring geometry
  const r = 34;
  const circ = 2 * Math.PI * r;
  const usDash = (us / regionSum) * circ;
  const cnDash = (cn / regionSum) * circ;
  const glDash = (globalCount / regionSum) * circ;

  return (
    <div className="viz-grid">
      {/* 1. 中美 vs 全球声量占比环图 */}
      <div className="viz-card">
        <div className="viz-card-head">
          <span className="viz-card-title">全球 / 中美 AI 情报占比</span>
          <span className="viz-card-badge">总计 {total} 条</span>
        </div>
        <div className="viz-donut-wrap">
          <svg viewBox="0 0 96 96" className="viz-donut-svg" aria-label="中美与全球AI声量占比">
            <circle cx="48" cy="48" r={r} fill="none" stroke="var(--border)" strokeWidth="11" />
            <circle
              cx="48"
              cy="48"
              r={r}
              fill="none"
              stroke="#2563eb"
              strokeWidth="11"
              strokeDasharray={`${usDash} ${circ}`}
              strokeDashoffset={0}
              transform="rotate(-90 48 48)"
            />
            <circle
              cx="48"
              cy="48"
              r={r}
              fill="none"
              stroke="#e11d48"
              strokeWidth="11"
              strokeDasharray={`${cnDash} ${circ}`}
              strokeDashoffset={-usDash}
              transform="rotate(-90 48 48)"
            />
            <circle
              cx="48"
              cy="48"
              r={r}
              fill="none"
              stroke="#7c3aed"
              strokeWidth="11"
              strokeDasharray={`${glDash} ${circ}`}
              strokeDashoffset={-(usDash + cnDash)}
              transform="rotate(-90 48 48)"
            />
            <text x="48" y="45" textAnchor="middle" className="viz-donut-num">
              {total}
            </text>
            <text x="48" y="59" textAnchor="middle" className="viz-donut-sub">
              AI 信号
            </text>
          </svg>

          <div className="viz-legend-list">
            <div className="viz-legend-row">
              <span className="viz-dot" style={{ background: "#2563eb" }} />
              <span className="viz-legend-name">美国前沿 (US)</span>
              <span className="viz-legend-val">
                {us} · {usPct}%
              </span>
            </div>
            <div className="viz-legend-row">
              <span className="viz-dot" style={{ background: "#e11d48" }} />
              <span className="viz-legend-name">中国产业 (CN)</span>
              <span className="viz-legend-val">
                {cn} · {cnPct}%
              </span>
            </div>
            <div className="viz-legend-row">
              <span className="viz-dot" style={{ background: "#7c3aed" }} />
              <span className="viz-legend-name">全球开源/学术</span>
              <span className="viz-legend-val">
                {globalCount} · {glPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 细分产业赛道分布 */}
      <div className="viz-card">
        <div className="viz-card-head">
          <span className="viz-card-title">AI 与具身智能细分赛道</span>
          <span className="viz-card-badge">按热度入库</span>
        </div>
        <div className="viz-bars">
          {sectors.length === 0 ? (
            <div className="viz-empty">点击右上角“采集 AI 专栏”获取最新分布</div>
          ) : (
            sectors.map(([name, count]) => (
              <div key={name} className="viz-bar-row">
                <div className="viz-bar-label">
                  <span>{name}</span>
                  <span className="viz-bar-num">{count}</span>
                </div>
                <div className="viz-bar-track">
                  <div
                    className="viz-bar-fill"
                    style={{
                      width: `${Math.max(8, (count / maxSector) * 100)}%`,
                      background: SECTOR_COLORS[name] || "#3b82f6",
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. 信源贡献排行 */}
      <div className="viz-card">
        <div className="viz-card-head">
          <span className="viz-card-title">活跃信源情报密度</span>
          <span className="viz-card-badge">Top 6</span>
        </div>
        <div className="viz-bars">
          {platforms.length === 0 ? (
            <div className="viz-empty">暂无 AI 信源数据</div>
          ) : (
            platforms.map(([plat, count]) => {
              const theme = getPlatformTheme(plat);
              return (
                <div key={plat} className="viz-bar-row">
                  <div className="viz-bar-label">
                    <span>{getPlatformLabel(plat)}</span>
                    <span className="viz-bar-num">{count}</span>
                  </div>
                  <div className="viz-bar-track">
                    <div
                      className="viz-bar-fill"
                      style={{
                        width: `${Math.max(8, (count / maxPlat) * 100)}%`,
                        background: theme.dot,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface FeedDistributionStripProps {
  byCategory: Record<string, number>;
  total: number;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
}

const CAT_COLORS = ["#2563eb", "#e11d48", "#0d9488", "#d97706", "#7c3aed", "#059669", "#db2777"];

export function FeedDistributionStrip({
  byCategory,
  total,
  selectedCategory,
  onSelectCategory,
}: FeedDistributionStripProps) {
  const entries = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7);
  if (entries.length === 0 || total === 0) return null;

  return (
    <div className="dist-strip">
      <div className="dist-strip-head">
        <span className="dist-strip-title">全域频道声量分布</span>
        <span className="dist-strip-sub">点击任意频道即可快速筛选</span>
      </div>
      <div className="dist-stacked-bar">
        {entries.map(([cat, count], idx) => (
          <button
            key={cat}
            type="button"
            className={`dist-segment ${selectedCategory === cat ? "active" : ""}`}
            style={{
              width: `${Math.max(5, (count / total) * 100)}%`,
              background: CAT_COLORS[idx % CAT_COLORS.length],
            }}
            title={`${cat}：${count} 条 (${Math.round((count / total) * 100)}%)`}
            onClick={() => onSelectCategory(selectedCategory === cat ? "" : cat)}
          />
        ))}
      </div>
      <div className="dist-chips">
        {entries.map(([cat, count], idx) => (
          <button
            key={cat}
            type="button"
            className={`dist-chip ${selectedCategory === cat ? "active" : ""}`}
            onClick={() => onSelectCategory(selectedCategory === cat ? "" : cat)}
          >
            <span className="viz-dot" style={{ background: CAT_COLORS[idx % CAT_COLORS.length] }} />
            <span>{cat}</span>
            <span className="dist-chip-num">{count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
