import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Clapperboard,
  Compass,
  ExternalLink,
  Flame,
  Music2,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  fetchApifyDouyinData,
  fetchDouyinRadarData,
  getApifyDouyinConfig,
  loadCachedApifyDouyinItems,
  setApifyDouyinConfig,
} from "../api/client";
import type { RawItem } from "../types/api";
import {
  analyzeDouyinTrends,
  type DouyinAnalyzedItem,
  type DouyinDimension,
  type DouyinTrack,
  type DouyinTrendReport,
} from "../utils/douyinTrendEngine";
import { formatRelativeTime } from "../utils/exportBrief";

interface DouyinRadarViewProps {
  pinnedHashes: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onSendToVideoStudio: (entry: DouyinAnalyzedItem) => void;
}

const DIMENSION_TABS: Array<{
  id: "predictions" | DouyinDimension;
  label: string;
  desc: string;
}> = [
  { id: "predictions", label: "🔮 24-72h 爆款预测 Top5", desc: "综合热度×跨平台共振×可拍性，优先推荐高潜力低竞争选题" },
  { id: "blue_ocean", label: "🌊 跨平台蓝海差集", desc: "微博/头条/B站/AI圈已起势，抖音尚稀缺的领先6-24h抢跑选题" },
  { id: "hot_video", label: "🎬 抖音热门视频榜", desc: "当前高互动爆款视频，支持同题异角二次创作" },
  { id: "hot_word", label: "🔥 抖音实时热点词", desc: "抖音站内搜索与上升词榜，精准承接自然搜索流量" },
  { id: "hot_music", label: "🎵 起量爆款 BGM", desc: "正在起量的背景音乐与卡点原声，借势音频池冷启动" },
];

const TRACK_FILTERS: Array<"全部赛道" | DouyinTrack> = [
  "全部赛道",
  "AI与硬核科技",
  "商业与财经",
  "社会与职场",
  "影视与文娱",
  "生活与情感",
  "好物与消费",
];

function getLifecycleClass(lifecycle: DouyinAnalyzedItem["lifecycle"]): string {
  if (lifecycle === "blue_ocean") return "dy-stage-blue";
  if (lifecycle === "rising") return "dy-stage-rising";
  if (lifecycle === "peak") return "dy-stage-peak";
  return "dy-stage-tail";
}

export function DouyinRadarView({
  pinnedHashes,
  onTogglePin,
  onSendToVideoStudio,
}: DouyinRadarViewProps) {
  const [report, setReport] = useState<DouyinTrendReport | null>(null);
  const [sourceMode, setSourceMode] = useState<"live_api" | "edge_worker" | "browser_snapshot">("browser_snapshot");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeDim, setActiveDim] = useState<"predictions" | DouyinDimension>("predictions");
  const [selectedTrack, setSelectedTrack] = useState<"全部赛道" | DouyinTrack>("全部赛道");

  // Apify 深度数据源配置（仅存本地浏览器）
  const [apifyOpen, setApifyOpen] = useState(false);
  const [apifyCfg, setApifyCfg] = useState(() => getApifyDouyinConfig());
  const [apifyLoading, setApifyLoading] = useState<"last" | "sync" | null>(null);
  const [apifyNotice, setApifyNotice] = useState<{ type: "info" | "error"; text: string } | null>(null);
  const [apifyCachedCount, setApifyCachedCount] = useState(() => loadCachedApifyDouyinItems().length);
  const [apifyActiveCount, setApifyActiveCount] = useState(0);

  const handleFetchApify = async (mode: "last" | "sync") => {
    setApifyDouyinConfig(apifyCfg);
    setApifyLoading(mode);
    setApifyNotice(null);
    try {
      const res = await fetchApifyDouyinData(mode, apifyCfg);
      setApifyCachedCount(loadCachedApifyDouyinItems().length);
      setApifyNotice({ type: "info", text: res.message });
      await loadData(false);
    } catch (err) {
      setApifyNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setApifyLoading(null);
    }
  };

  const loadData = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const { douyinItems, crossPlatformItems, sourceMode: mode } = await fetchDouyinRadarData(force);
      setSourceMode(mode);
      setApifyActiveCount(
        douyinItems.filter((it) => String(it.metrics?.provider || "").toLowerCase() === "apify").length
      );
      setReport(analyzeDouyinTrends(douyinItems, crossPlatformItems));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const currentList = useMemo(() => {
    if (!report) return [];
    let raw: DouyinAnalyzedItem[] = [];
    if (activeDim === "predictions") raw = report.predictionsTop5;
    else if (activeDim === "blue_ocean") raw = report.blueOcean;
    else if (activeDim === "hot_video") raw = report.hotVideos;
    else if (activeDim === "hot_word") raw = report.hotWords;
    else raw = report.hotMusic;

    if (selectedTrack === "全部赛道" || activeDim === "hot_music") return raw;
    return raw.filter((x) => x.track === selectedTrack);
  }, [report, activeDim, selectedTrack]);

  if (loading && !report) {
    return <div className="empty-state">正在扫描抖音多维热榜与跨平台蓝海信号...</div>;
  }

  const apifyTotalCount = Math.max(apifyActiveCount, apifyCachedCount);
  const apifyConnected = apifyTotalCount > 0;
  const apifyStatus = apifyConnected
    ? {
        dotColor: "#10b981",
        borderColor: "rgba(16, 185, 129, 0.45)",
        bgColor: "rgba(16, 185, 129, 0.08)",
        textColor: "#047857",
        btnLabel:
          apifyCachedCount > 0 && apifyActiveCount > apifyCachedCount
            ? `Apify 已连接 · 云端+本地 ${apifyTotalCount}条`
            : apifyCachedCount > 0
              ? `Apify 已连接 · 本地 ${apifyTotalCount}条`
              : `Apify 已连接 · 云端 ${apifyTotalCount}条`,
        panelBanner:
          apifyCachedCount > 0
            ? `当前状态：已连接（已加载 ${apifyTotalCount} 条 Apify 抖音深度视频/BGM 数据）。`
            : `当前状态：云端已连接（已通过 GitHub Actions 云端快照自动接入 ${apifyTotalCount} 条 Apify 深度数据，无需在下方重复填写 Token）。`,
      }
    : apifyCfg.token.trim()
      ? {
          dotColor: "#2563eb",
          borderColor: "rgba(37, 99, 235, 0.4)",
          bgColor: "rgba(37, 99, 235, 0.06)",
          textColor: "#1d4ed8",
          btnLabel: "Apify 已配置（待拉取）",
          panelBanner: "当前状态：本机已配置 Token，但尚未拉取数据；点击下方按钮即可读取上次缓存或触发采集。",
        }
      : {
          dotColor: "#94a3b8",
          borderColor: undefined,
          bgColor: undefined,
          textColor: undefined,
          btnLabel: "Apify 未连接",
          panelBanner: "当前状态：未连接（云端快照中暂未检测到 Apify 数据，且本机未填写 Token）。",
        };

  return (
    <div className="dy-workspace">
      {/* 顶部总览与预测研判 */}
      <section className="dy-hero-card">
        <div className="dy-hero-top">
          <div>
            <div className="dy-hero-title-row">
              <Clapperboard size={18} />
              <h2>抖音多维爆款雷达 · 趋势分析与预测</h2>
              <span className="pill pill-platform">
                {sourceMode === "edge_worker"
                  ? "边缘实时直采"
                  : sourceMode === "live_api"
                    ? "后端实时热榜"
                    : "实时跨平台融合模式"}
              </span>
            </div>
            <p className="dy-hero-summary">
              {report?.executiveForecast || "正在生成多维度趋势预测..."}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              style={{
                borderColor: apifyStatus.borderColor,
                background: apifyStatus.bgColor,
                color: apifyStatus.textColor,
              }}
              onClick={() => setApifyOpen((v) => !v)}
            >
              <span
                style={{
                  display: "inline-block",
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: apifyStatus.dotColor,
                  boxShadow: apifyConnected ? "0 0 0 3px rgba(16, 185, 129, 0.2)" : undefined,
                  flexShrink: 0,
                }}
              />
              {apifyStatus.btnLabel}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={refreshing}
              onClick={() => void loadData(true)}
            >
              <RefreshCw size={14} className={refreshing ? "spin" : ""} />
              {refreshing ? "刷新多维数据..." : "刷新实时信号"}
            </button>
          </div>
        </div>

        {/* Apify 抖音热门视频 & 热门音乐接入面板 */}
        {apifyOpen && (
          <div className="dy-apify-box">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "7px 10px",
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                background: apifyConnected
                  ? "rgba(16, 185, 129, 0.1)"
                  : apifyCfg.token.trim()
                    ? "rgba(37, 99, 235, 0.08)"
                    : "rgba(148, 163, 184, 0.12)",
                color: apifyStatus.textColor || "var(--ink-muted)",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: apifyStatus.dotColor,
                  flexShrink: 0,
                }}
              />
              <span>{apifyStatus.panelBanner}</span>
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              Apify 抖音热门音乐 / 视频深度接入（支持 Douyin Trending Sounds Scraper 等任意 Actor）
            </div>
            <p style={{ fontSize: 11.5, color: "var(--ink-muted)", margin: 0, lineHeight: 1.55 }}>
              每月享 $5 永久免费额度。若已通过 GitHub Actions Secret 配置 <code>APIFY_TOKEN</code>，云端会自动同步最新数据，无需在浏览器重复填写；此处仅用于本机手动按需拉取（Token 仅存本地浏览器，绝不写入代码库）。
            </p>
            <div className="dy-apify-grid">
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10, height: 34, fontSize: 12 }}
                placeholder="热门视频 Actor ID（如：clockworks/douyin-scraper）"
                value={apifyCfg.videoActor}
                onChange={(e) => setApifyCfg({ ...apifyCfg, videoActor: e.target.value })}
              />
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10, height: 34, fontSize: 12 }}
                placeholder="热门音乐 Actor ID（如：xxx/douyin-trending-sounds-scraper）"
                value={apifyCfg.musicActor}
                onChange={(e) => setApifyCfg({ ...apifyCfg, musicActor: e.target.value })}
              />
              <input
                type="password"
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10, height: 34, fontSize: 12 }}
                placeholder="Apify API Token（apify_api_...，仅存本机）"
                value={apifyCfg.token}
                onChange={(e) => setApifyCfg({ ...apifyCfg, token: e.target.value })}
              />
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={apifyLoading !== null}
                onClick={() => void handleFetchApify("last")}
              >
                {apifyLoading === "last" ? "读取中..." : "读取上次缓存 Dataset（0算力）"}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-teal"
                disabled={apifyLoading !== null}
                onClick={() => void handleFetchApify("sync")}
              >
                {apifyLoading === "sync" ? "实时采集中(约20-60s)..." : "触发一次实时采集"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setApifyDouyinConfig(apifyCfg);
                  setApifyNotice({ type: "info", text: "已保存 Apify 配置到本地浏览器。" });
                }}
              >
                仅保存配置
              </button>
            </div>
            {apifyNotice && (
              <div className={`banner ${apifyNotice.type === "error" ? "banner-error" : "banner-info"}`} style={{ margin: 0 }}>
                <span>{apifyNotice.text}</span>
              </div>
            )}
          </div>
        )}

        {/* 4 维关键指标卡 */}
        {report && (
          <div className="dy-kpi-grid">
            <div className="dy-kpi-box">
              <span className="dy-kpi-label">跨平台蓝海抢跑选题</span>
              <strong>{report.blueOcean.length}</strong>
              <span className="dy-kpi-sub">外站已爆 · 抖音尚未饱和</span>
            </div>
            <div className="dy-kpi-box">
              <span className="dy-kpi-label">抖音热门视频 / 热词</span>
              <strong>
                {report.hotVideos.length} / {report.hotWords.length}
              </strong>
              <span className="dy-kpi-sub">站内高完播与搜索承接池</span>
            </div>
            <div className="dy-kpi-box">
              <span className="dy-kpi-label">起量爆款 BGM 池</span>
              <strong>{report.hotMusic.length}</strong>
              <span className="dy-kpi-sub">借势热门音频冷启动</span>
            </div>
            <div className="dy-kpi-box">
              <span className="dy-kpi-label">黄金完播时长建议</span>
              <strong>
                30s ({report.goldenDurationMix.d30}) · 45s ({report.goldenDurationMix.d45})
              </strong>
              <span className="dy-kpi-sub">优先 30-45s 高密度节奏</span>
            </div>
          </div>
        )}
      </section>

      {/* 趋势分析双栏：赛道风向 + 高频开场钩子 & 热词 */}
      {report && (
        <section className="dy-analytics-grid">
          <div className="dy-panel">
            <div className="dy-panel-head">
              <TrendingUp size={15} />
              <span>垂直赛道热度分布与潜力均值</span>
            </div>
            <div className="dy-bar-list">
              {report.trackStats.map((st) => (
                <div key={st.track} className="dy-bar-row">
                  <div className="dy-bar-meta">
                    <strong>{st.track}</strong>
                    <span>
                      {st.count} 条 ({st.sharePct}%) · 均分 {st.avgViralScore}
                    </span>
                  </div>
                  <div className="dy-bar-track">
                    <div
                      className="dy-bar-fill"
                      style={{ width: `${Math.max(10, st.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="dy-panel">
            <div className="dy-panel-head">
              <Compass size={15} />
              <span>高完播开场钩子结构 & 高频爆词</span>
            </div>
            <div className="dy-hook-pills">
              {report.hookStats.map((h) => (
                <span key={h.hookType} className="pill">
                  {h.hookType} · {h.sharePct}%
                </span>
              ))}
            </div>
            <div className="dy-kw-cloud">
              {report.hotKeywords.map((kw) => (
                <span key={kw.word} className="dy-kw-tag">
                  #{kw.word} <em>{kw.count}</em>
                </span>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 维度切换条 + 赛道过滤 */}
      <section className="dy-controls-bar">
        <div className="dy-dim-tabs">
          {DIMENSION_TABS.map((tab) => {
            const count =
              !report
                ? 0
                : tab.id === "predictions"
                  ? report.predictionsTop5.length
                  : tab.id === "blue_ocean"
                    ? report.blueOcean.length
                    : tab.id === "hot_video"
                      ? report.hotVideos.length
                      : tab.id === "hot_word"
                        ? report.hotWords.length
                        : report.hotMusic.length;
            return (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${activeDim === tab.id ? "btn-primary" : ""}`}
                onClick={() => setActiveDim(tab.id)}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {activeDim !== "hot_music" && (
          <div className="dy-track-filters">
            {TRACK_FILTERS.map((tr) => (
              <button
                key={tr}
                type="button"
                className={`pill ${selectedTrack === tr ? "pill-active" : ""}`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedTrack(tr)}
              >
                {tr}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 当前维度说明 */}
      <div className="dy-dim-desc">
        {DIMENSION_TABS.find((t) => t.id === activeDim)?.desc}
      </div>

      {/* 多维爆款卡片列表 */}
      {currentList.length === 0 ? (
        <div className="empty-state" style={{ padding: "36px 20px" }}>
          {activeDim === "hot_video" || activeDim === "hot_music" ? (
            <p style={{ maxWidth: 520, margin: "0 auto", lineHeight: 1.6 }}>
              当前为静态快照模式，暂未采集到该抖音细分榜实时数据。可切换到「🔮 24-72h 爆款预测」或「🌊 跨平台蓝海差集」立即选题，或在顶部「开放 API」接入本地后端 / Cloudflare Worker 解锁毫秒级抖音视频榜与 BGM 榜。
            </p>
          ) : (
            <p>当前赛道筛选下暂无匹配选题，请切换「全部赛道」或点击右上角刷新。</p>
          )}
        </div>
      ) : (
        <div className="dy-card-grid">
          {currentList.map((entry, idx) => {
            const pinned = pinnedHashes.has(entry.item.item_hash);
            return (
              <article key={`${entry.dimension}-${entry.item.item_hash}-${idx}`} className="dy-card">
                <div className="dy-card-top">
                  <div className="dy-card-badges">
                    <span className="dy-rank-badge">#{idx + 1}</span>
                    <span className={`dy-stage-pill ${getLifecycleClass(entry.lifecycle)}`}>
                      {entry.lifecycleLabel}
                    </span>
                    <span className="pill">{entry.track}</span>
                  </div>
                  <div className="dy-score-ring" title="爆款潜力综合预测分">
                    <Flame size={13} />
                    <strong>{entry.viralScore}</strong>
                  </div>
                </div>

                <a
                  href={entry.item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dy-card-title"
                >
                  {entry.item.title}
                </a>

                <p className="dy-card-why">{entry.whyViral}</p>

                {/* 4 维评分归因 */}
                <div className="dy-attribution-row">
                  <span>热度 {entry.scoreBreakdown.heat}/35</span>
                  <span>共振 {entry.scoreBreakdown.resonance}/25</span>
                  <span>可拍性 {entry.scoreBreakdown.visualizability}/25</span>
                  <span>时效 {entry.scoreBreakdown.freshness}/15</span>
                </div>

                {/* 爆款开场钩子与拍摄建议 */}
                <div className="dy-hook-box">
                  <div className="dy-hook-label">
                    🎯 推荐前 3 秒开场钩子（{entry.hookType}）
                  </div>
                  <div className="dy-hook-text">{entry.openingHook}</div>
                  <div className="dy-prod-tags">
                    <span>⏱ 黄金时长 {entry.recommendedDuration}s</span>
                    <span>🎥 {entry.recommendedCastLabel}</span>
                    <span>
                      <Music2 size={11} style={{ display: "inline", verticalAlign: "-1px" }} />{" "}
                      {entry.bgmStyle}
                    </span>
                  </div>
                </div>

                <div className="dy-card-footer">
                  <span className="dy-card-time">
                    {entry.item.platform.toUpperCase()} ·{" "}
                    {formatRelativeTime(entry.item.published_at || entry.item.fetched_at)}
                  </span>
                  <div className="dy-card-actions">
                    <button
                      type="button"
                      className={`btn btn-sm ${pinned ? "btn-primary" : ""}`}
                      onClick={() => onTogglePin(entry.item)}
                    >
                      <Bookmark size={12.5} />
                      {pinned ? "已入篮" : "入选题篮"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-teal"
                      onClick={() => onSendToVideoStudio(entry)}
                    >
                      <Sparkles size={12.5} />
                      一键生成抖音脚本
                    </button>
                    <a
                      href={entry.item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-icon"
                      title="打开原视频/原话题"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
