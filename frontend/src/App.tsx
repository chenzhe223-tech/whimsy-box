import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Clapperboard,
  Code2,
  Cpu,
  Download,
  Flame,
  Moon,
  Palette,
  Radio,
  RefreshCw,
  Rss,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import {
  fetchClusters,
  fetchHealth,
  fetchItems,
  fetchSources,
  fetchStats,
  isLiveBrowserRefreshed,
  isStaticSnapshotMode,
  liveFederatedSearch,
  searchItems,
  triggerCollect,
} from "./api/client";
import { AiRadarView } from "./components/AiRadarView";
import { FeedDistributionStrip } from "./components/AnalyticsCharts";
import { ApiAccessModal } from "./components/ApiAccessModal";
import { BriefDrawer } from "./components/BriefDrawer";
import { MeridianLogo } from "./components/DavyLabLogo";
import { DouyinRadarView } from "./components/DouyinRadarView";
import { HotItemCard } from "./components/HotItemCard";
import { L2SubscriptionsView } from "./components/L2SubscriptionsView";
import { PublishCenterView, type PublishSeed } from "./components/PublishCenterView";
import { SearchBar } from "./components/SearchBar";
import { SourceSidebar } from "./components/SourceSidebar";
import { StudioView, type StudioSeed } from "./components/StudioView";
import { TrendRadarView } from "./components/TrendRadarView";
import { ViralFactoryView } from "./components/ViralFactoryView";
import type { RawItem, SourceMeta, StatsResponse, TopicCluster } from "./types/api";
import {
  buildBriefMarkdown,
  downloadMarkdown,
  formatRelativeTime,
} from "./utils/exportBrief";
import {
  VIRAL_GOAL_META,
  evaluateItemViralProfile,
  rankItemsByViralGoal,
  type ViralSortMode,
} from "./utils/viralEngine";

const Desk = lazy(() => import("./ops/Desk"));

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("whimsy_theme");
    return saved === "dark" ? "dark" : "light";
  });
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [sources, setSources] = useState<SourceMeta[]>([]);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [goldenCount, setGoldenCount] = useState<number>(0);
  const [items, setItems] = useState<RawItem[]>([]);
  const [total, setTotal] = useState<number>(0);

  const [query, setQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [sortBy, setSortBy] = useState<"hot_score" | "fetched_at">("hot_score");
  const [hours, setHours] = useState<number | undefined>(24);

  const [loading, setLoading] = useState<boolean>(false);
  const [collectingSourceId, setCollectingSourceId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "info" | "error"; text: string } | null>(null);

  const [pinnedItems, setPinnedItems] = useState<RawItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [apiModalOpen, setApiModalOpen] = useState<boolean>(false);
  const [staticMode, setStaticMode] = useState<boolean>(false);
  const [liveRefreshed, setLiveRefreshed] = useState<boolean>(false);
  const [autoRefreshAttempted, setAutoRefreshAttempted] = useState<boolean>(false);
  const [liveSearching, setLiveSearching] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"desk" | "feed" | "viral" | "l2" | "ai" | "douyin" | "radar" | "studio" | "publish">("desk");
  const [feedViralSort, setFeedViralSort] = useState<"default" | ViralSortMode>("default");
  const [studioSeed, setStudioSeed] = useState<StudioSeed | null>(null);
  const [publishSeed, setPublishSeed] = useState<PublishSeed | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("whimsy_theme", theme);
  }, [theme]);

  const loadMetadata = useCallback(async () => {
    try {
      await fetchHealth();
      setBackendOnline(true);
      const [srcList, statData, goldenRes] = await Promise.all([
        fetchSources(),
        fetchStats(),
        fetchClusters({ window_stage: "黄金窗口", limit: 1 }).catch(() => ({
          total: 0,
          clusters: [],
        })),
      ]);
      setSources(srcList);
      setStats(statData);
      setGoldenCount(goldenRes.total);
      setStaticMode(isStaticSnapshotMode());
      setLiveRefreshed(isLiveBrowserRefreshed());
    } catch (err) {
      setBackendOnline(false);
      setBanner({
        type: "error",
        text: `无法连接后端服务（127.0.0.1:8000）：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, []);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      if (query.trim()) {
        const res = await searchItems({
          q: query.trim(),
          category: selectedCategory || undefined,
          limit: 90,
        });
        const filtered = selectedSourceId
          ? res.items.filter((i) => i.source_id === selectedSourceId)
          : res.items;
        setItems(filtered);
        setTotal(selectedSourceId ? filtered.length : res.total);
      } else {
        const res = await fetchItems({
          category: selectedCategory || undefined,
          source_id: selectedSourceId || undefined,
          hours,
          sort_by: sortBy,
          limit: 90,
        });
        setItems(res.items);
        setTotal(res.total);
      }
      setBackendOnline(true);
    } catch (err) {
      setBackendOnline(false);
      setBanner({
        type: "error",
        text: `加载热点列表失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setLoading(false);
    }
  }, [query, selectedCategory, selectedSourceId, hours, sortBy]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  // 静态快照超过 30 分钟未更新时，自动发起一次浏览器端全网实时直采，确保打开即见今日最新热点
  useEffect(() => {
    if (!staticMode || autoRefreshAttempted || !stats?.last_fetched_at) return;
    const ageMin = (Date.now() - Date.parse(stats.last_fetched_at)) / 60000;
    if (Number.isFinite(ageMin) && ageMin > 30) {
      setAutoRefreshAttempted(true);
      void (async () => {
        setCollectingSourceId("__all__");
        try {
          const results = await triggerCollect();
          const ok = results.filter((r) => r.status === "ok").length;
          const fetched = results.reduce((acc, r) => acc + r.fetched_count, 0);
          if (ok > 0 && fetched > 0) {
            setBanner({
              type: "info",
              text: `检测到云端快照滞后，已自动完成浏览器实时直采：${ok}/${results.length} 实时信源在线，抓取 ${fetched} 条最新热点！`,
            });
            await Promise.all([loadMetadata(), loadFeed()]);
          }
        } finally {
          setCollectingSourceId(null);
        }
      })();
    }
  }, [staticMode, autoRefreshAttempted, stats?.last_fetched_at, loadMetadata, loadFeed]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadFeed();
    }, 160);
    return () => clearTimeout(timer);
  }, [loadFeed]);

  const handleCollect = async (sourceId?: string) => {
    setCollectingSourceId(sourceId ?? "__all__");
    setBanner({
      type: "info",
      text: sourceId ? `正在刷新信源 ${sourceId}...` : "正在并发采集全量 L1 热点与权威 RSS 信源...",
    });
    try {
      const results = await triggerCollect(sourceId);
      const ok = results.filter((r) => r.status === "ok").length;
      const inserted = results.reduce((acc, r) => acc + r.inserted_count, 0);
      const fetched = results.reduce((acc, r) => acc + r.fetched_count, 0);
      if (ok === 0) {
        const firstErr = results.find((r) => r.error_message)?.error_message || "所有直采通道均未返回新数据";
        setBanner({
          type: "error",
          text: `刷新未获取到新数据（0/${results.length} 成功）：${firstErr}`,
        });
      } else {
        setBanner({
          type: "info",
          text: `采集完成：${ok}/${results.length} 信源成功，共捕获 ${fetched} 条（新增 ${inserted} 条），已同步更新信源时间与趋势雷达。`,
        });
      }
      await Promise.all([loadMetadata(), loadFeed()]);
    } catch (err) {
      setBanner({
        type: "error",
        text: `触发采集失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setCollectingSourceId(null);
    }
  };

  const handleLiveSearch = async () => {
    const kw = query.trim();
    if (!kw) return;
    setLiveSearching(true);
    setBanner({ type: "info", text: `正在执行“${kw}”双轨联网联邦搜索...` });
    try {
      const res = await liveFederatedSearch(kw, 50);
      setItems(res.items);
      setTotal(res.items.length);
      setBanner({
        type: "info",
        text: `联邦搜索完成：本地命中 ${res.local_count} 条，联网补全 ${res.live_fetched_count} 条（新入库 ${res.live_inserted_count} 条）。`,
      });
      await loadMetadata();
    } catch (err) {
      setBanner({
        type: "error",
        text: `联邦搜索失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setLiveSearching(false);
    }
  };

  const togglePin = (item: RawItem) => {
    setPinnedItems((prev) => {
      const exists = prev.some((p) => p.item_hash === item.item_hash);
      if (exists) {
        return prev.filter((p) => p.item_hash !== item.item_hash);
      }
      return [item, ...prev];
    });
  };

  const handleQuickExportTop = () => {
    const target = pinnedItems.length > 0 ? pinnedItems : items.slice(0, 20);
    if (target.length === 0) return;
    const md = buildBriefMarkdown(
      target,
      pinnedItems.length > 0 ? "精选选题简报" : "当前雷达Top热点简报"
    );
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    downloadMarkdown(md, `[WhimsyBox]_${today}_热点选题简报.md`);
  };

  const pinnedSet = new Set(pinnedItems.map((p) => p.item_hash));

  const displayedFeedItems = useMemo(() => {
    if (feedViralSort === "default") return items;
    return rankItemsByViralGoal(items, feedViralSort).map((r) => r.item);
  }, [items, feedViralSort]);

  return (
    <>
      <header className={activeTab==="desk"?"topbar ops-top":"topbar"}>
        <div className="brand">
          <MeridianLogo size={38} />
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">
              <span style={{ letterSpacing: "0.06em" }}>MERIDIAN</span>
              <span className="brand-badge">子午线</span>
              <span className="davylab-tag">BY DAVYLAB</span>
            </div>
            <div className="brand-sub">全球与中美热点 · AI 与具身智能情报雷达（Whimsy-Box）</div>
          </div>
        </div>

        <nav className="topbar-nav" aria-label="主视图切换">
          <button className={`tab-btn ${activeTab === "desk" ? "active" : ""}`} onClick={() => setActiveTab("desk")}>
            <Zap size={14}/> 经营工作台
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "feed" ? "active" : ""}`}
            onClick={() => setActiveTab("feed")}
          >
            <Radio size={14} />
            实时热点流
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "viral" ? "active" : ""}`}
            onClick={() => setActiveTab("viral")}
          >
            <Zap size={14} />
            爆款制造台
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "ai" ? "active" : ""}`}
            onClick={() => setActiveTab("ai")}
          >
            <Cpu size={14} />
            AI与具身智能
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "douyin" ? "active" : ""}`}
            onClick={() => setActiveTab("douyin")}
          >
            <Clapperboard size={14} />
            抖音爆款
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "radar" ? "active" : ""}`}
            onClick={() => setActiveTab("radar")}
          >
            <Flame size={14} />
            五维趋势雷达
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "studio" ? "active" : ""}`}
            onClick={() => setActiveTab("studio")}
          >
            <Sparkles size={14} />
            深思脚本工坊
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "publish" ? "active" : ""}`}
            onClick={() => setActiveTab("publish")}
          >
            <Palette size={14} />
            发布中心
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            title={theme === "light" ? "切换暗夜情报雷达主题" : "切换白昼极简杂志主题"}
          >
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setApiModalOpen(true)}
            title="获取供其他 DAVYLAB 应用调用的开放 API 与代码"
          >
            <Code2 size={13.5} />
            开放 API
          </button>

          <button
            type="button"
            className={`btn ${activeTab === "l2" ? "btn-primary" : ""}`}
            onClick={() => setActiveTab("l2")}
            title="独立查看已订阅的公众号与标杆源全部内容（不与全网热点混合）"
          >
            <Rss size={13.5} />
            L2 订阅
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setDrawerOpen(true)}
          >
            <Bookmark size={13.5} />
            选题篮 ({pinnedItems.length})
          </button>

          <button
            type="button"
            className="btn btn-teal"
            disabled={items.length === 0 && pinnedItems.length === 0}
            onClick={handleQuickExportTop}
          >
            <Download size={13.5} />
            导出简报
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={collectingSourceId !== null}
            onClick={() => handleCollect()}
          >
            <RefreshCw size={13.5} className={collectingSourceId !== null ? "spin" : ""} />
            {collectingSourceId !== null ? "采集中" : "立即采集"}
          </button>
        </div>
      </header>

      <main className={`workspace ${activeTab !== "feed" && activeTab !== "radar" ? "workspace-wide" : ""}`}>
        {(activeTab === "feed" || activeTab === "radar") && (
          <SourceSidebar
            sources={sources}
            stats={stats}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            selectedSourceId={selectedSourceId}
            onSelectSourceId={setSelectedSourceId}
            collectingSourceId={collectingSourceId}
            onRefreshSource={(sid) => handleCollect(sid)}
          />
        )}

        <section className="main-col">
          {/* 紧凑情报脉搏状态条，替代原先 4 个臃肿 KPI 卡片 */}
          <div className="pulse-strip">
            <div className="pulse-metrics">
              <div className="pulse-item">
                <span className="pulse-label">累计情报</span>
                <span className="pulse-val">{stats?.total_items ?? 0}</span>
              </div>
              <span className="pulse-divider" />
              <div className="pulse-item">
                <span className="pulse-label">接入信源</span>
                <span className="pulse-val">{sources.length}</span>
              </div>
              <span className="pulse-divider" />
              <div className="pulse-item">
                <span className="pulse-label">当前命中</span>
                <span className="pulse-val">{total}</span>
              </div>
              <span className="pulse-divider" />
              <button
                type="button"
                className="pulse-item"
                style={{ background: "transparent", border: "none", padding: 0 }}
                onClick={() => setActiveTab("radar")}
                title="点击查看 6-18h 黄金窗口高潜选题"
              >
                <span className="pulse-label">黄金窗口 (6-18h)</span>
                <span className="pulse-val accent">{goldenCount}</span>
              </button>
            </div>

            <span className="status-pill">
              <span className={`status-dot ${backendOnline ? "" : "offline"}`} />
              {!backendOnline
                ? "后端离线"
                : !stats?.last_fetched_at ? "等待数据同步"
                : liveRefreshed
                  ? `实时直采在线 · ${formatRelativeTime(stats?.last_fetched_at ?? null)}`
                  : staticMode
                    ? `云端快照 · ${formatRelativeTime(stats?.last_fetched_at ?? null)}`
                    : `实时在线 · 更新于 ${formatRelativeTime(stats?.last_fetched_at ?? null)}`}
            </span>
          </div>

          {banner && (
            <div className={`banner ${banner.type === "error" ? "banner-error" : "banner-info"}`}>
              <span>{banner.text}</span>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setBanner(null)}
              >
                ✕
              </button>
            </div>
          )}

          {activeTab === "desk" ? (
            <Suspense fallback={<p>正在打开经营工作台…</p>}>
              <Desk items={items} pins={pinnedItems} toggle={togglePin} sources={sources}
                last={stats?.last_fetched_at} feed={() => setActiveTab("feed")}
                refresh={() => void Promise.all([loadFeed(), loadMetadata()])}
                studio={(seed) => { setStudioSeed(seed); setActiveTab("studio"); }} />
            </Suspense>
          ) : activeTab === "viral" ? (
            <ViralFactoryView
              seedItems={items}
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSyncGlobal={() => {
                void Promise.all([loadMetadata(), loadFeed()]);
              }}
              onDispatchToStudio={(nextSeed) => {
                setStudioSeed(nextSeed);
                setActiveTab("studio");
              }}
              onDispatchToPublish={(nextPublishSeed) => {
                setPublishSeed(nextPublishSeed);
                setActiveTab("publish");
              }}
            />
          ) : activeTab === "douyin" ? (
            <DouyinRadarView
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSendToVideoStudio={(entry) => {
                setStudioSeed({
                  clusterId: null,
                  itemHashes: [entry.item.item_hash],
                  topicTitle: entry.item.title,
                  presetFormats: ["短视频"],
                  presetVideoDuration: entry.recommendedDuration,
                  presetVideoCast: entry.recommendedCast,
                  presetCustomInstruction: `抖音爆款方向：${entry.track}｜生命周期：${entry.lifecycleLabel}｜推荐开场钩子：${entry.openingHook}｜BGM风格：${entry.bgmStyle}`,
                });
                setActiveTab("studio");
              }}
            />
          ) : activeTab === "l2" ? (
            <L2SubscriptionsView
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSendItemToStudio={(it) => {
                setStudioSeed({
                  clusterId: null,
                  itemHashes: [it.item_hash],
                  topicTitle: it.title,
                });
                setActiveTab("studio");
              }}
              onSendToPublish={(pubTitle, pubSubtitle, pubItems) => {
                setPublishSeed({
                  title: pubTitle,
                  subtitle: pubSubtitle,
                  items: pubItems,
                  ts: Date.now(),
                });
                setActiveTab("publish");
              }}
            />
          ) : activeTab === "publish" ? (
            <PublishCenterView
              seed={publishSeed}
              pinnedItems={pinnedItems}
              recentItems={items}
            />
          ) : activeTab === "ai" ? (
            <AiRadarView
              pinnedSet={pinnedSet}
              onTogglePin={togglePin}
              onDeepThinkItem={(it) => {
                setStudioSeed({
                  clusterId: null,
                  itemHashes: [it.item_hash],
                  topicTitle: it.title,
                });
                setActiveTab("studio");
              }}
              onSendToPublish={(payload) => {
                setPublishSeed({ ...payload, ts: Date.now() });
                setActiveTab("publish");
              }}
            />
          ) : activeTab === "studio" ? (
            <StudioView
              seed={studioSeed}
              pinnedItems={pinnedItems}
              onClearSeed={() => setStudioSeed(null)}
            />
          ) : activeTab === "radar" ? (
            <TrendRadarView
              selectedCategory={selectedCategory}
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSendToStudio={(cluster: TopicCluster) => {
                setStudioSeed({ clusterId: cluster.id, topicTitle: cluster.title });
                setActiveTab("studio");
              }}
            />
          ) : (
            <>
              <SearchBar
                query={query}
                onQueryChange={setQuery}
                onSubmit={() => void loadFeed()}
                onLiveSearch={() => void handleLiveSearch()}
                liveSearching={liveSearching}
                sortBy={sortBy}
                onSortByChange={setSortBy}
                hours={hours}
                onHoursChange={setHours}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
              />

              {stats && (
                <FeedDistributionStrip
                  byCategory={stats.by_category}
                  total={stats.total_items}
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                />
              )}

              {/* 四维爆款智能排序条 */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "7px 10px",
                  borderRadius: 10,
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)" }}>
                    爆款智能重排：
                  </span>
                  {(
                    [
                      { id: "default", label: "默认热度" },
                      { id: "composite", label: "综合爆款潜能" },
                      { id: "share", label: "↗ 高转发" },
                      { id: "save", label: "★ 高收藏" },
                      { id: "like", label: "♥ 高点赞" },
                      { id: "reach", label: "⚡ 高传播" },
                    ] as Array<{ id: "default" | ViralSortMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`studio-chip ${feedViralSort === opt.id ? "active" : ""}`}
                      style={{ fontSize: 11.5 }}
                      onClick={() => setFeedViralSort(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "4px 10px", fontSize: 12 }}
                  onClick={() => setActiveTab("viral")}
                >
                  <Zap size={13} />
                  进入超级爆款制造台
                </button>
              </div>

              {loading ? (
                <div className="empty-state">正在扫描全域热点情报...</div>
              ) : displayedFeedItems.length === 0 ? (
                <div className="empty-state">
                  <p>当前筛选条件下暂无热点信号。</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={collectingSourceId !== null}
                    onClick={() => handleCollect()}
                  >
                    <RefreshCw size={14} />
                    立即触发全量采集
                  </button>
                </div>
              ) : (
                <div className={viewMode === "grid" ? "feed-grid" : "feed-list"}>
                  {displayedFeedItems.map((item, idx) => (
                    <HotItemCard
                      key={item.item_hash}
                      item={item}
                      index={idx}
                      pinned={pinnedSet.has(item.item_hash)}
                      viewMode={viewMode}
                      onTogglePin={togglePin}
                      onSendItemToStudio={(it) => {
                        const profile = evaluateItemViralProfile(it);
                        const p1 = VIRAL_GOAL_META[profile.primaryGoal];
                        const p2 = VIRAL_GOAL_META[profile.secondaryGoal];
                        setStudioSeed({
                          clusterId: null,
                          itemHashes: [it.item_hash],
                          topicTitle: it.title,
                          presetFormats: profile.recommendedFormats,
                          presetChannels: profile.recommendedChannels,
                          presetVideoDuration: profile.recommendedVideoDuration,
                          presetVideoCast: profile.recommendedVideoCast,
                          presetViralPriority: profile.priorityOrder,
                          presetCustomInstruction: `爆款战术：P1 主攻「${p1.label}」→ P2 协同「${p2.label}」｜信息基因：${profile.archetype}`,
                        });
                        setActiveTab("studio");
                      }}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <footer className="davylab-footer">
        <MeridianLogo size={19} />
        <span><strong>MERIDIAN</strong> 子午线情报雷达 · Crafted by <strong>DAVYLAB</strong> · Whimsy-Box Suite</span>
      </footer>

      <BriefDrawer
        open={drawerOpen}
        items={pinnedItems}
        onClose={() => setDrawerOpen(false)}
        onRemoveItem={(hash) =>
          setPinnedItems((prev) => prev.filter((p) => p.item_hash !== hash))
        }
        onClearAll={() => setPinnedItems([])}
      />

      <ApiAccessModal
        open={apiModalOpen}
        onClose={() => setApiModalOpen(false)}
        onApiBaseSaved={() => {
          void Promise.all([loadMetadata(), loadFeed()]);
        }}
      />
    </>
  );
}
