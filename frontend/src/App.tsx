import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Bot,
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
  Star,
  Sun,
  Zap,
} from "lucide-react";
import {
  fetchClusters,
  fetchHealth,
  fetchItems,
  fetchSources,
  fetchStats,
  getDataSourceOriginInfo,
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
import { LlmSettingsModal } from "./components/LlmSettingsModal";
import { PublishCenterView, type PublishSeed } from "./components/PublishCenterView";
import { SearchBar } from "./components/SearchBar";
import { SkillStarBoardView } from "./components/SkillStarBoardView";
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
  LLM_CONFIG_CHANGED_EVENT,
  getLlmStatusSummary,
  refreshManagedLlmStatus,
} from "./utils/llmClient";
import { consumeMobilePairFromHash } from "./ops/sync";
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
  const [llmModalOpen, setLlmModalOpen] = useState<boolean>(false);
  const [llmStatus, setLlmStatus] = useState(() => getLlmStatusSummary());
  const [staticMode, setStaticMode] = useState<boolean>(false);
  const [autoRefreshAttempted, setAutoRefreshAttempted] = useState<boolean>(false);
  const [liveSearching, setLiveSearching] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"desk" | "feed" | "viral" | "l2" | "ai" | "douyin" | "skills" | "radar" | "studio" | "publish">("desk");
  const [feedViralSort, setFeedViralSort] = useState<"default" | ViralSortMode>("default");
  const [studioSeed, setStudioSeed] = useState<StudioSeed | null>(null);
  const [publishSeed, setPublishSeed] = useState<PublishSeed | null>(null);
  const [thinkTankFocusSeed, setThinkTankFocusSeed] = useState<{ text: string; ts: number } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("whimsy_theme", theme);
  }, [theme]);

  useEffect(() => {
    const syncLlm = () => setLlmStatus(getLlmStatusSummary());
    window.addEventListener(LLM_CONFIG_CHANGED_EVENT, syncLlm);
    return () => window.removeEventListener(LLM_CONFIG_CHANGED_EVENT, syncLlm);
  }, []);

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
    const paired = consumeMobilePairFromHash();
    if (paired.paired) {
      setActiveTab("desk");
      setBanner({
        type: "info",
        text: `已完成手机 / iPad 同步中心绑定${paired.passwordConfigured ? "并解锁 AI 访问密码" : ""}，地址栏密钥已自动清除，正在同步最新经营数据…`,
      });
    } else if (paired.error) {
      setBanner({
        type: "error",
        text: `移动端配对失败：${paired.error}`,
      });
    }
    void loadMetadata();
    void refreshManagedLlmStatus();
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
            className={`tab-btn ${
              activeTab === "feed" ||
              activeTab === "viral" ||
              activeTab === "radar" ||
              activeTab === "ai" ||
              activeTab === "douyin" ||
              activeTab === "skills"
                ? "active"
                : ""
            }`}
            onClick={() => {
              if (
                activeTab !== "feed" &&
                activeTab !== "viral" &&
                activeTab !== "radar" &&
                activeTab !== "ai" &&
                activeTab !== "douyin" &&
                activeTab !== "skills"
              ) {
                setActiveTab("feed");
              }
            }}
          >
            <Radio size={14} />
            1. 情报雷达
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "l2" ? "active" : ""}`}
            onClick={() => setActiveTab("l2")}
            title="对标账号矩阵订阅 + AI 指导选题、评价选题、复盘选题与个人规则库"
          >
            <Rss size={14} />
            2. 选题智囊团
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "studio" ? "active" : ""}`}
            onClick={() => setActiveTab("studio")}
          >
            <Sparkles size={14} />
            3. AI 创作工坊
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "publish" ? "active" : ""}`}
            onClick={() => setActiveTab("publish")}
          >
            <Palette size={14} />
            4. 发布中心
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
            className={`btn ${llmStatus.configured ? "" : "btn-teal"}`}
            onClick={() => setLlmModalOpen(true)}
            title={`当前 AI 引擎：${llmStatus.badgeText}（${llmStatus.modelName}），点击配置 DeepSeek / Gemini 预算护栏`}
            style={
              llmStatus.budgetWarn
                ? { borderColor: "#d97706", color: "#b45309" }
                : undefined
            }
          >
            <Bot size={13.5} />
            {llmStatus.badgeText}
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

            {(() => {
              const origin = getDataSourceOriginInfo();
              const isFallbackSnapshot = origin.mode === "static_snapshot";
              return (
                <span
                  className="status-pill"
                  title={origin.detail}
                  style={
                    isFallbackSnapshot && backendOnline
                      ? { borderColor: "rgba(217,119,6,0.45)", color: "#b45309" }
                      : undefined
                  }
                >
                  <span className={`status-dot ${backendOnline ? "" : "offline"}`} />
                  {!backendOnline
                    ? "数据源离线"
                    : !stats?.last_fetched_at
                      ? "等待数据同步"
                      : `${origin.label} · ${formatRelativeTime(stats?.last_fetched_at ?? null)}`}
                </span>
              );
            })()}
          </div>

          {/* 情报雷达二级频道切换（收敛原 5 个平级顶栏入口，减少视觉干扰） */}
          {(activeTab === "feed" ||
            activeTab === "viral" ||
            activeTab === "radar" ||
            activeTab === "ai" ||
            activeTab === "douyin" ||
            activeTab === "skills") && (
            <div className="radar-subnav" role="tablist" aria-label="情报雷达视图切换">
              <button
                type="button"
                className={`radar-subpill ${activeTab === "feed" ? "active" : ""}`}
                onClick={() => setActiveTab("feed")}
              >
                <Radio size={13} />
                实时热点流
              </button>
              <button
                type="button"
                className={`radar-subpill ${activeTab === "viral" ? "active" : ""}`}
                onClick={() => setActiveTab("viral")}
              >
                <Zap size={13} />
                爆款制造台
              </button>
              <button
                type="button"
                className={`radar-subpill ${activeTab === "radar" ? "active" : ""}`}
                onClick={() => setActiveTab("radar")}
              >
                <Flame size={13} />
                五维趋势 ({goldenCount})
              </button>
              <button
                type="button"
                className={`radar-subpill ${activeTab === "ai" ? "active" : ""}`}
                onClick={() => setActiveTab("ai")}
              >
                <Cpu size={13} />
                AI 与具身智能
              </button>
              <button
                type="button"
                className={`radar-subpill ${activeTab === "douyin" ? "active" : ""}`}
                onClick={() => setActiveTab("douyin")}
              >
                <Clapperboard size={13} />
                抖音爆款
              </button>
              <button
                type="button"
                className={`radar-subpill ${activeTab === "skills" ? "active" : ""}`}
                onClick={() => setActiveTab("skills")}
              >
                <Star size={13} />
                开源 Skill 摘星榜
              </button>
            </div>
          )}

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
          ) : activeTab === "skills" ? (
            <SkillStarBoardView
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSendToStudio={(seed) => {
                setStudioSeed(seed);
                setActiveTab("studio");
              }}
              onSendToPublish={(title, subtitle, skillItems) => {
                setPublishSeed({ title, subtitle, items: skillItems, ts: Date.now() });
                setActiveTab("publish");
              }}
              onSendToThinkTank={(focusText) => {
                setThinkTankFocusSeed({ text: focusText, ts: Date.now() });
                setActiveTab("l2");
              }}
              onOpenLlmSettings={() => setLlmModalOpen(true)}
            />
          ) : activeTab === "l2" ? (
            <L2SubscriptionsView
              l1Items={items}
              pinnedHashes={pinnedSet}
              initialFocusSeed={thinkTankFocusSeed}
              onClearFocusSeed={() => setThinkTankFocusSeed(null)}
              onTogglePin={togglePin}
              onSendItemToStudio={(it) => {
                setStudioSeed({
                  clusterId: null,
                  itemHashes: [it.item_hash],
                  topicTitle: it.title,
                });
                setActiveTab("studio");
              }}
              onDispatchToStudio={(seed) => {
                setStudioSeed(seed);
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
              onOpenLlmSettings={() => setLlmModalOpen(true)}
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
              onOpenLlmSettings={() => setLlmModalOpen(true)}
            />
          ) : activeTab === "radar" ? (
            <TrendRadarView
              selectedCategory={selectedCategory}
              pinnedHashes={pinnedSet}
              onTogglePin={togglePin}
              onSendToStudio={(cluster: TopicCluster, tacticalHint?: string) => {
                setStudioSeed({
                  clusterId: cluster.id,
                  topicTitle: cluster.title,
                  presetCustomInstruction: tacticalHint,
                });
                setActiveTab("studio");
              }}
              onSendToThinkTank={(cluster: TopicCluster, tacticalHint: string) => {
                setThinkTankFocusSeed({
                  text: `重点研判五维趋势「${cluster.title}」（${cluster.window_stage}，${tacticalHint}）`,
                  ts: Date.now(),
                });
                setActiveTab("l2");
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

      <LlmSettingsModal
        open={llmModalOpen}
        onClose={() => setLlmModalOpen(false)}
      />
    </>
  );
}
