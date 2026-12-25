import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bookmark,
  BookOpenCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Filter,
  Flame,
  Layers,
  Lightbulb,
  Palette,
  Plus,
  RefreshCw,
  Rss,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  addCustomFeed,
  addManualSampleToFeed,
  batchImportCustomFeeds,
  collectCustomFeeds,
  collectSingleCustomFeed,
  deleteCustomFeed,
  fetchClusters,
  fetchCustomFeedItems,
  fetchCustomFeeds,
  getWeWeRssBase,
  isWechatAccountPseudoUrl,
  isWechatSingleArticleUrl,
  setWeWeRssBase,
} from "../api/client";
import {
  BENCHMARK_ACCOUNT_PRESETS,
  BENCHMARK_DOMAINS,
  findBenchmarkPresetByName,
  getPresetFeedUrl,
  type BenchmarkAccountPreset,
} from "../data/benchmarkAccounts";
import type { CustomFeed, RawItem, TopicCluster } from "../types/api";
import {
  buildBenchmarkClusters,
  cleanAndTagBenchmarkItems,
  computeDailyBriefStats,
  computeDomainSignals,
  computeMatrixHealth,
  enrichClusterWithAi,
  enrichTopClustersBatch,
  loadMutedFeedIds,
  toggleMutedFeedId,
  type BenchmarkCluster,
  type BenchmarkFormatTag,
  type BenchmarkTier,
} from "../utils/benchmarkIntelEngine";
import { formatRelativeTime, getPlatformLabel } from "../utils/exportBrief";
import { isLlmConfigured } from "../utils/llmClient";
import {
  analyzeBenchmarkResonance,
  loadEvaluationHistory,
  loadLatestAdvisorReport,
  loadPlaybookRules,
  loadRetrospectiveHistory,
  type PlaybookRule,
  type RetrospectiveRecord,
  type ThinkTankAdvisorReport,
  type TopicEvaluationRecord,
} from "../utils/thinkTankEngine";
import { BenchmarkClusterDrawer } from "./BenchmarkClusterDrawer";
import { MatrixHealthView } from "./MatrixHealthView";
import type { StudioSeed } from "./StudioView";
import {
  AdvisorPanel,
  BenchmarkImportModal,
  EvaluatorPanel,
  RetrospectivePanel,
} from "./ThinkTankPanels";

interface L2SubscriptionsViewProps {
  l1Items?: RawItem[];
  pinnedHashes: Set<string>;
  initialFocusSeed?: { text: string; ts: number } | null;
  onClearFocusSeed?: () => void;
  onTogglePin: (item: RawItem) => void;
  onSendItemToStudio: (item: RawItem) => void;
  onDispatchToStudio?: (seed: StudioSeed) => void;
  onSendToPublish: (title: string, subtitle: string, items: RawItem[]) => void;
  onOpenLlmSettings?: () => void;
}

type ThinkTankMode = "feed" | "health" | "advisor" | "evaluate" | "retrospective";
type WorkbenchSubView = "clusters" | "articles";
type TierFilter = "ALL" | BenchmarkTier;
type FormatFilter = "ALL" | BenchmarkFormatTag;
type SortMode = "score" | "resonance" | "latest";

export function L2SubscriptionsView({
  l1Items = [],
  pinnedHashes,
  initialFocusSeed = null,
  onClearFocusSeed,
  onTogglePin,
  onSendItemToStudio,
  onDispatchToStudio,
  onSendToPublish,
  onOpenLlmSettings,
}: L2SubscriptionsViewProps) {
  const [mode, setMode] = useState<ThinkTankMode>("feed");
  const [subView, setSubView] = useState<WorkbenchSubView>("clusters");
  const [feeds, setFeeds] = useState<CustomFeed[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>("全部领域");
  const [selectedFeedId, setSelectedFeedId] = useState<number | "all">("all");
  const [itemsByFeed, setItemsByFeed] = useState<Record<number, RawItem[]>>({});
  const [mutedFeedIds, setMutedFeedIds] = useState<number[]>(() => loadMutedFeedIds());
  const [hideNoise, setHideNoise] = useState(true);

  // Filters & sorting
  const [searchKeyword, setSearchKeyword] = useState("");
  const [tierFilter, setTierFilter] = useState<TierFilter>("ALL");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("score");

  // Selection, expand & drawer
  const [selectedClusterIds, setSelectedClusterIds] = useState<Set<string>>(new Set());
  const [expandedClusterIds, setExpandedClusterIds] = useState<Set<string>>(new Set());
  const [drawerClusterId, setDrawerClusterId] = useState<string | null>(null);
  const [clusterOverrides, setClusterOverrides] = useState<Record<string, BenchmarkCluster>>({});
  const [enrichingClusterId, setEnrichingClusterId] = useState<string | null>(null);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [aiBatchHint, setAiBatchHint] = useState<string | null>(null);
  const [noiseDrawerOpen, setNoiseDrawerOpen] = useState(false);

  // Cross-tab batch handoff seed for AdvisorPanel
  const [batchAdvisorSeed, setBatchAdvisorSeed] = useState<{ text: string; ts: number } | null>(null);

  // Feed configuration panels
  const [weweBase, setWeweBase] = useState(() => getWeWeRssBase());
  const [weweExpanded, setWeweExpanded] = useState(false);
  const [addFormExpanded, setAddFormExpanded] = useState(false);
  const [manualPasteOpen, setManualPasteOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Add feed form state
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("wechat_mp");
  const [category, setCategory] = useState("AI前沿");
  const [feedUrl, setFeedUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Manual viral article paste state
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteUrl, setPasteUrl] = useState("");
  const [pasteSummary, setPasteSummary] = useState("");
  const [pasteIsSticker, setPasteIsSticker] = useState(false);

  // Think Tank persistent states
  const [playbookRules, setPlaybookRules] = useState<PlaybookRule[]>(() => loadPlaybookRules());
  const [advisorReport, setAdvisorReport] = useState<ThinkTankAdvisorReport | null>(() =>
    loadLatestAdvisorReport()
  );
  const [evalHistory, setEvalHistory] = useState<TopicEvaluationRecord[]>(() =>
    loadEvaluationHistory()
  );
  const [retroHistory, setRetroHistory] = useState<RetrospectiveRecord[]>(() =>
    loadRetrospectiveHistory()
  );
  const [evalDraft, setEvalDraft] = useState<{
    title: string;
    angle: string;
    domain: string;
    format: string;
  } | null>(null);

  const [refreshingId, setRefreshingId] = useState<number | "all" | "domain" | null>(null);
  const [refreshProgress, setRefreshProgress] = useState<{
    completed: number;
    total: number;
    currentName: string;
    okCount: number;
    insertedCount: number;
  } | null>(null);
  const [lastFailedFeedIds, setLastFailedFeedIds] = useState<number[]>([]);
  const [trendClusters, setTrendClusters] = useState<TopicCluster[]>([]);
  const [notice, setNotice] = useState<{ type: "info" | "error"; text: string } | null>(null);

  const rssFallbackByName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of BENCHMARK_ACCOUNT_PRESETS) {
      if (p.directRssUrl) {
        map[p.name.trim().toLowerCase()] = p.directRssUrl;
      }
    }
    return map;
  }, []);

  const mutedSet = useMemo(() => new Set(mutedFeedIds), [mutedFeedIds]);

  const loadAllFeedsAndItems = useCallback(async () => {
    try {
      const list = await fetchCustomFeeds();
      setFeeds(list);
      const entries = await Promise.all(
        list.map(async (f) => {
          const items = await fetchCustomFeedItems(f.id);
          return [f.id, items] as const;
        })
      );
      const nextMap: Record<number, RawItem[]> = {};
      for (const [id, listItems] of entries) {
        nextMap[id] = listItems;
      }
      setItemsByFeed(nextMap);
      setSelectedFeedId((prev) => {
        if (prev !== "all" && list.some((f) => f.id === prev)) return prev;
        return "all";
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  useEffect(() => {
    void loadAllFeedsAndItems();
    void fetchClusters({ limit: 40 })
      .then((res) => setTrendClusters(res.clusters || []))
      .catch(() => {});
  }, [loadAllFeedsAndItems]);

  useEffect(() => {
    if (initialFocusSeed?.text) {
      setMode("advisor");
    }
  }, [initialFocusSeed]);

  // All raw items from NON-MUTED feeds (for main radar & resonance)
  const activeRawItems = useMemo(() => {
    return feeds
      .filter((f) => !mutedSet.has(f.id))
      .flatMap((f) => itemsByFeed[f.id] || [])
      .sort((a, b) =>
        (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
      );
  }, [feeds, itemsByFeed, mutedSet]);

  // Stage 1: Clean & Tag (never deletes raw items)
  const allCleanedItems = useMemo(
    () => cleanAndTagBenchmarkItems(activeRawItems),
    [activeRawItems]
  );

  // Scoped cleaned items (respecting selectedDomain / selectedFeedId)
  const scopedCleanedItems = useMemo(() => {
    if (selectedFeedId !== "all") {
      const targetRaw = itemsByFeed[selectedFeedId] || [];
      return cleanAndTagBenchmarkItems(targetRaw);
    }
    if (selectedDomain === "全部领域") return allCleanedItems;
    return allCleanedItems.filter((i) => i.domain === selectedDomain);
  }, [allCleanedItems, itemsByFeed, selectedDomain, selectedFeedId]);

  const noiseItemsInScope = useMemo(
    () => scopedCleanedItems.filter((i) => i.isNoise),
    [scopedCleanedItems]
  );

  // Stage 2: Build global clusters (from all non-muted active feeds) and scoped clusters
  const globalClusterData = useMemo(
    () => buildBenchmarkClusters(allCleanedItems),
    [allCleanedItems]
  );

  const scopedClusterData = useMemo(
    () =>
      selectedDomain === "全部领域" && selectedFeedId === "all"
        ? globalClusterData
        : buildBenchmarkClusters(scopedCleanedItems),
    [globalClusterData, scopedCleanedItems, selectedDomain, selectedFeedId]
  );

  // Merge in-memory AI enrichment overrides (cache hits are already merged in buildBenchmarkClusters)
  const clustersWithAi = useMemo(() => {
    return scopedClusterData.clusters.map((c) => {
      const ov = clusterOverrides[`${c.id}::${c.contentHash}`];
      return ov || c;
    });
  }, [scopedClusterData.clusters, clusterOverrides]);

  const allGlobalClustersWithAi = useMemo(() => {
    return globalClusterData.clusters.map((c) => {
      const ov = clusterOverrides[`${c.id}::${c.contentHash}`];
      return ov || c;
    });
  }, [globalClusterData.clusters, clusterOverrides]);

  // Resonance analysis for existing AdvisorPanel (fed with clean non-muted raw items!)
  const cleanL2RawItems = useMemo(
    () => allCleanedItems.filter((i) => !i.isNoise).map((i) => i.raw),
    [allCleanedItems]
  );

  const resonance = useMemo(
    () => analyzeBenchmarkResonance(feeds, cleanL2RawItems, l1Items, selectedDomain),
    [feeds, cleanL2RawItems, l1Items, selectedDomain]
  );

  // Top KPI banner stats
  const briefStats = useMemo(
    () => computeDailyBriefStats(clustersWithAi, scopedCleanedItems),
    [clustersWithAi, scopedCleanedItems]
  );

  // Sidebar domain signal summaries
  const domainSignals = useMemo(
    () => computeDomainSignals(feeds, mutedSet, allCleanedItems, allGlobalClustersWithAi),
    [feeds, mutedSet, allCleanedItems, allGlobalClustersWithAi]
  );

  // Matrix Health view data (includes ALL feeds including muted)
  const matrixHealthList = useMemo(
    () => computeMatrixHealth(feeds, itemsByFeed, mutedSet, allGlobalClustersWithAi),
    [feeds, itemsByFeed, mutedSet, allGlobalClustersWithAi]
  );

  const healthOverview = useMemo(() => {
    const activeAccounts = matrixHealthList.filter((a) => !a.isMuted && a.cleanCount > 0).length;
    const zeroOrIssue = matrixHealthList.filter(
      (a) => !a.isMuted && (a.status === "idle" || a.status === "noisy")
    ).length;
    return { activeAccounts, zeroOrIssue };
  }, [matrixHealthList]);

  // Filtered & sorted clusters
  const visibleClusters = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    const list = clustersWithAi.filter((c) => {
      if (tierFilter !== "ALL" && c.tier !== tierFilter) return false;
      if (formatFilter !== "ALL" && !c.formats.includes(formatFilter)) return false;
      if (!kw) return true;
      const hay = `${c.title} ${c.summary} ${c.differentiationAngle} ${c.crossDomains.join(" ")} ${c.sources
        .map((s) => `${s.account} ${s.title}`)
        .join(" ")}`.toLowerCase();
      return hay.includes(kw);
    });

    return [...list].sort((a, b) => {
      if (sortMode === "resonance") {
        if (b.resonanceCount !== a.resonanceCount) return b.resonanceCount - a.resonanceCount;
        return b.score - a.score;
      }
      if (sortMode === "latest") {
        return b.latestTimestampMs - a.latestTimestampMs;
      }
      if (b.score !== a.score) return b.score - a.score;
      if (b.resonanceCount !== a.resonanceCount) return b.resonanceCount - a.resonanceCount;
      return b.latestTimestampMs - a.latestTimestampMs;
    });
  }, [clustersWithAi, searchKeyword, tierFilter, formatFilter, sortMode]);

  // Filtered & sorted single articles
  const visibleArticles = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    const list = scopedClusterData.rankedArticles.filter((a) => {
      if (tierFilter !== "ALL" && a.tier !== tierFilter) return false;
      if (formatFilter !== "ALL" && !a.item.formats.includes(formatFilter)) return false;
      if (!kw) return true;
      const hay = `${a.item.cleanedTitle} ${a.item.cleanedSummary} ${a.item.authorKey} ${a.item.domain}`.toLowerCase();
      return hay.includes(kw);
    });

    return [...list].sort((a, b) => {
      if (sortMode === "resonance") {
        if (b.clusterResonanceCount !== a.clusterResonanceCount) {
          return b.clusterResonanceCount - a.clusterResonanceCount;
        }
        return b.score - a.score;
      }
      if (sortMode === "latest") {
        return b.item.timestampMs - a.item.timestampMs;
      }
      if (b.score !== a.score) return b.score - a.score;
      return b.item.timestampMs - a.item.timestampMs;
    });
  }, [scopedClusterData.rankedArticles, searchKeyword, tierFilter, formatFilter, sortMode]);

  const activeFeed = useMemo(
    () => (selectedFeedId === "all" ? null : feeds.find((f) => f.id === selectedFeedId) || null),
    [feeds, selectedFeedId]
  );

  const activePreset = useMemo(
    () => (activeFeed ? findBenchmarkPresetByName(activeFeed.name) : undefined),
    [activeFeed]
  );

  const feedsInSelectedDomain = useMemo(
    () =>
      selectedDomain === "全部领域"
        ? feeds
        : feeds.filter((f) => (f.category || "未分类") === selectedDomain),
    [feeds, selectedDomain]
  );

  const drawerCluster = useMemo(
    () =>
      drawerClusterId
        ? clustersWithAi.find((c) => c.id === drawerClusterId) ||
          allGlobalClustersWithAi.find((c) => c.id === drawerClusterId) ||
          null
        : null,
    [drawerClusterId, clustersWithAi, allGlobalClustersWithAi]
  );

  const isClusterPooled = useCallback(
    (cluster: BenchmarkCluster) => {
      const leadHash = cluster.sources[0]?.item.raw.item_hash;
      return Boolean(leadHash && pinnedHashes.has(leadHash));
    },
    [pinnedHashes]
  );

  const toggleClusterInPool = useCallback(
    (cluster: BenchmarkCluster) => {
      const lead = cluster.sources[0]?.item.raw;
      if (lead) onTogglePin(lead);
    },
    [onTogglePin]
  );

  const dispatchStudio = useCallback(
    (seed: StudioSeed) => {
      if (onDispatchToStudio) {
        onDispatchToStudio(seed);
      } else {
        onSendItemToStudio({
          id: Date.now(),
          item_hash: `tt_${Date.now()}`,
          source_id: "think_tank",
          platform: "wechat_mp",
          category: selectedDomain === "全部领域" ? "AI前沿" : selectedDomain,
          title: seed.topicTitle || "",
          summary: seed.presetCustomInstruction || "",
          url: "",
          author: "DAVYLAB 智囊团",
          rank: 1,
          hot_score: 95,
          metrics: {},
          published_at: new Date().toISOString(),
          fetched_at: new Date().toISOString(),
        });
      }
    },
    [onDispatchToStudio, onSendItemToStudio, selectedDomain]
  );

  // ==================== 刷新与 AI 按需提炼 ====================

  const runBatchRefreshTargets = async (
    targets: CustomFeed[],
    label: string,
    scopeKey: "all" | "domain",
    alsoEnrichTopAi = false
  ) => {
    if (targets.length === 0) return;
    setRefreshingId(scopeKey);
    setLastFailedFeedIds([]);
    setNotice(null);
    setAiBatchHint(null);
    setRefreshProgress({
      completed: 0,
      total: targets.length,
      currentName: targets[0]?.name || "",
      okCount: 0,
      insertedCount: 0,
    });

    let okCount = 0;
    let insertedCount = 0;
    const failedIds: number[] = [];
    const refreshedItemsSnapshot: Record<number, RawItem[]> = { ...itemsByFeed };

    try {
      const results = await collectCustomFeeds(
        targets.map((f) => f.id),
        rssFallbackByName,
        (prog) => {
          refreshedItemsSnapshot[prog.feed.id] = prog.items;
          setItemsByFeed((prev) => ({ ...prev, [prog.feed.id]: prog.items }));
          if (prog.result.status === "ok") {
            okCount += 1;
            insertedCount += prog.result.inserted_count;
          } else {
            failedIds.push(prog.feed.id);
          }
          setRefreshProgress({
            completed: prog.completed,
            total: prog.total,
            currentName: prog.feed.name,
            okCount,
            insertedCount,
          });
        }
      );
      setLastFailedFeedIds(failedIds);

      let extraText = "";
      if (alsoEnrichTopAi && isLlmConfigured()) {
        const nextRaw = feeds
          .filter((f) => !mutedSet.has(f.id))
          .flatMap((f) => refreshedItemsSnapshot[f.id] || []);
        const nextCleaned = cleanAndTagBenchmarkItems(nextRaw);
        const { clusters: nextClusters } = buildBenchmarkClusters(nextCleaned);
        setAiBatchHint("正在为 Top 3 热点议题集群按需调用 AI 深度提炼…");
        const { updatedCount } = await enrichTopClustersBatch(nextClusters, 3, (updated) => {
          if (updated.aiEnhanced) {
            setClusterOverrides((prev) => ({
              ...prev,
              [`${updated.id}::${updated.contentHash}`]: updated,
            }));
          }
        });
        setAiBatchHint(null);
        extraText = updatedCount > 0 ? `，已完成 Top ${updatedCount} 集群 AI 精炼` : "";
      }

      setNotice({
        type: okCount === 0 && results.length > 0 ? "error" : "info",
        text: `${label}完成：成功 ${okCount}/${results.length} 个号，新增 ${insertedCount} 篇文章${extraText}${
          failedIds.length > 0 ? `（${failedIds.length} 个号暂不可达或超时，可一键重试）` : "。"
        }`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setAiBatchHint(null);
      setRefreshingId(null);
      setRefreshProgress(null);
    }
  };

  const handleEnrichCluster = async (cluster: BenchmarkCluster) => {
    setEnrichingClusterId(cluster.id);
    setEnrichError(null);
    try {
      const updated = await enrichClusterWithAi(cluster);
      setClusterOverrides((prev) => ({
        ...prev,
        [`${updated.id}::${updated.contentHash}`]: updated,
      }));
    } catch (err) {
      setEnrichError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnrichingClusterId(null);
    }
  };

  const handleOpenClusterDrawer = (cluster: BenchmarkCluster) => {
    setEnrichError(null);
    setDrawerClusterId(cluster.id);
  };

  const handleImportPresets = async (presets: BenchmarkAccountPreset[]) => {
    setNotice(null);
    const { added, skipped, all } = await batchImportCustomFeeds(
      presets.map((p) => ({
        name: p.name,
        platform: p.platform,
        category: p.domain,
        feed_url: getPresetFeedUrl(p),
      }))
    );
    setFeeds(all);
    if (added.length > 0) {
      await runBatchRefreshTargets(
        added,
        `导入 ${added.length} 个对标账号（跳过 ${skipped} 重复）并全量抓取`,
        "all"
      );
    } else {
      setNotice({ type: "info", text: `所选账号均已在订阅矩阵中（跳过 ${skipped} 个）。` });
    }
  };

  const handleQuickImportPhase1 = async () => {
    const phase1 = BENCHMARK_ACCOUNT_PRESETS.filter((p) => p.tier === "phase1");
    await handleImportPresets(phase1);
  };

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const resolvedFeedUrl =
      feedUrl.trim() ||
      (platform === "wechat_mp" ? `wechat://account/${encodeURIComponent(name.trim())}` : "");
    if (!resolvedFeedUrl) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await addCustomFeed({
        name: name.trim(),
        platform,
        category: category.trim() || "AI前沿",
        feed_url: resolvedFeedUrl,
      });
      setName("");
      setFeedUrl("");
      setFeeds((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setSelectedFeedId(created.id);
      setSelectedDomain(created.category || "全部领域");

      setRefreshingId(created.id);
      const { result, items } = await collectSingleCustomFeed(
        created,
        rssFallbackByName[created.name.trim().toLowerCase()]
      );
      setItemsByFeed((prev) => ({ ...prev, [created.id]: items }));
      if (result.status === "ok") {
        setNotice({
          type: "info",
          text: `已订阅「${created.name}」并拉取 ${items.length} 篇文章（新增 ${result.inserted_count} 篇）。`,
        });
      } else {
        setNotice({
          type: "error",
          text: `已保存订阅「${created.name}」，但拉取失败：${result.error_message || "请检查订阅链接或手动粘贴样文"}`,
        });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
      setRefreshingId(null);
    }
  };

  const handleRefreshSingle = async (feed: CustomFeed) => {
    setRefreshingId(feed.id);
    setNotice(null);
    try {
      const { result, items } = await collectSingleCustomFeed(
        feed,
        rssFallbackByName[feed.name.trim().toLowerCase()]
      );
      setItemsByFeed((prev) => ({ ...prev, [feed.id]: items }));
      if (result.status === "ok") {
        setNotice({
          type: "info",
          text: `「${feed.name}」刷新完成：共 ${items.length} 篇文章（本次新增 ${result.inserted_count} 篇）。`,
        });
      } else {
        setNotice({
          type: "error",
          text: `「${feed.name}」拉取失败：${result.error_message || "订阅源暂不可达"}`,
        });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefreshBatch = async (scope: "all" | "domain", alsoEnrichAi = false) => {
    const targets = scope === "domain" ? feedsInSelectedDomain : feeds;
    const label =
      scope === "domain"
        ? `「${selectedDomain}」对标号刷新`
        : alsoEnrichAi
          ? "智能刷新 & 聚类"
          : "全部对标公众号一键刷新";
    await runBatchRefreshTargets(targets, label, scope, alsoEnrichAi);
  };

  const handleRetryFailedFeeds = async () => {
    if (lastFailedFeedIds.length === 0) return;
    const idSet = new Set(lastFailedFeedIds);
    const targets = feeds.filter((f) => idSet.has(f.id));
    await runBatchRefreshTargets(targets, "失败对标号重试刷新", "all");
  };

  const handleToggleMute = (feedId: number) => {
    setMutedFeedIds((prev) => toggleMutedFeedId(prev, feedId));
  };

  const handleDelete = async (feed: CustomFeed) => {
    await deleteCustomFeed(feed.id);
    setFeeds((prev) => {
      const next = prev.filter((f) => f.id !== feed.id);
      if (selectedFeedId === feed.id) setSelectedFeedId("all");
      return next;
    });
    setItemsByFeed((prev) => {
      const copy = { ...prev };
      delete copy[feed.id];
      return copy;
    });
  };

  const handleManualPaste = (e: React.FormEvent) => {
    e.preventDefault();
    const targetFeed = activeFeed || feedsInSelectedDomain[0] || feeds[0];
    if (!targetFeed || !pasteTitle.trim()) return;
    const added = addManualSampleToFeed(targetFeed, {
      title: pasteTitle,
      url: pasteUrl,
      summary: pasteSummary || `${targetFeed.name} · 手动录入爆款样文`,
      isSticker: pasteIsSticker,
    });
    setItemsByFeed((prev) => ({
      ...prev,
      [targetFeed.id]: [added, ...(prev[targetFeed.id] || [])],
    }));
    setPasteTitle("");
    setPasteUrl("");
    setPasteSummary("");
    setManualPasteOpen(false);
    setNotice({
      type: "info",
      text: `已将样文《${added.title}》录入「${targetFeed.name}」，清洗聚类与 AI 智囊将立即引用此样本。`,
    });
  };

  // Selection & Batch actions
  const toggleSelectCluster = (id: string) => {
    setSelectedClusterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandCluster = (id: string) => {
    setExpandedClusterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedClusters = useMemo(
    () => clustersWithAi.filter((c) => selectedClusterIds.has(c.id)),
    [clustersWithAi, selectedClusterIds]
  );

  const handleBatchAddToPool = () => {
    let addedCount = 0;
    for (const c of selectedClusters) {
      const lead = c.sources[0]?.item.raw;
      if (lead && !pinnedHashes.has(lead.item_hash)) {
        onTogglePin(lead);
        addedCount++;
      }
    }
    setNotice({
      type: "info",
      text:
        addedCount > 0
          ? `已将选中的 ${addedCount} 个议题主标杆加入选题池。`
          : "所选议题均已在选题池中。",
    });
    setSelectedClusterIds(new Set());
  };

  const handleBatchSynthesizeInAdvisor = () => {
    if (selectedClusters.length === 0) return;
    const summaryLines = selectedClusters
      .map(
        (c, i) =>
          `${i + 1}. [${c.tier}级·${c.score}分·${c.resonanceCount}号共振] ${c.title}（切口：${c.differentiationAngle.slice(
            0,
            60
          )}）`
      )
      .join("\n");
    setBatchAdvisorSeed({
      text: `请基于以下我勾选的 ${selectedClusters.length} 个高潜共振议题，做一次跨篇综合选题研判与差异化爆款规划：\n${summaryLines}`,
      ts: Date.now(),
    });
    setSelectedClusterIds(new Set());
    setMode("advisor");
  };

  const openEvaluatorWith = (
    titleText: string,
    angleText: string,
    dom: string,
    fmt = "公众号长文"
  ) => {
    setEvalDraft({ title: titleText, angle: angleText, domain: dom, format: fmt });
    setDrawerClusterId(null);
    setMode("evaluate");
  };

  const handleQuickFilterSTier = () => {
    setSubView("clusters");
    setTierFilter((prev) => (prev === "S" ? "ALL" : "S"));
  };

  const handleQuickFilterSticker = () => {
    setFormatFilter((prev) => (prev === "小绿书/贴图" ? "ALL" : "小绿书/贴图"));
  };

  const activeAdvisorSeed = batchAdvisorSeed || initialFocusSeed;
  const consumeAdvisorSeed = useCallback(() => {
    if (batchAdvisorSeed) setBatchAdvisorSeed(null);
    else onClearFocusSeed?.();
  }, [batchAdvisorSeed, onClearFocusSeed]);

  return (
    <div className="l2-workspace bm-workspace">
      {/* ==================== 左侧瘦身矩阵栏 ==================== */}
      <aside className="l2-sidebar bm-sidebar">
        {/* 三联概览数卡 */}
        <div className="l2-card bm-overview-card">
          <div className="l2-card-head" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Layers size={15} />
              <span>智囊矩阵概览</span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setMode("health")}
              title="打开矩阵健康度治理视图"
            >
              <Activity size={12} />
              管理
            </button>
          </div>

          <div className="bm-triple-kpi">
            <button
              type="button"
              className="bm-tkpi-cell"
              onClick={() => setMode("health")}
            >
              <strong>{feeds.length}</strong>
              <span>已订阅号</span>
            </button>
            <button
              type="button"
              className="bm-tkpi-cell bm-tkpi-blue"
              onClick={() => {
                setSelectedDomain("全部领域");
                setSelectedFeedId("all");
                setMode("feed");
              }}
            >
              <strong>{healthOverview.activeAccounts}</strong>
              <span>活跃产出</span>
            </button>
            <button
              type="button"
              className={`bm-tkpi-cell ${healthOverview.zeroOrIssue > 0 ? "bm-tkpi-amber" : ""}`}
              onClick={() => setMode("health")}
            >
              <strong>{healthOverview.zeroOrIssue}</strong>
              <span>零更待检</span>
            </button>
          </div>

          {feeds.length === 0 && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", marginTop: 8 }}
              disabled={refreshingId !== null}
              onClick={() => void handleQuickImportPhase1()}
            >
              <Sparkles size={14} />
              一键导入首期 24 个标杆号
            </button>
          )}

          <div className="bm-sidebar-actions">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ width: "100%" }}
              disabled={feeds.length === 0 || refreshingId !== null}
              onClick={() => void handleRefreshBatch("all", true)}
              title="并发刷新全部对标号，本地重新聚类，并按需为 Top 3 热点议题补充 AI 提炼"
            >
              <RefreshCw size={12.5} className={refreshingId === "all" ? "spin" : ""} />
              {refreshProgress && refreshingId === "all"
                ? `刷新中 ${refreshProgress.completed}/${refreshProgress.total}`
                : "智能刷新 & 聚类"}
            </button>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ flex: 1 }}
                onClick={() => setImportModalOpen(true)}
              >
                <Plus size={12.5} />
                矩阵库
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ flex: 1 }}
                onClick={() => setAddFormExpanded((v) => !v)}
              >
                <Plus size={12.5} />
                {addFormExpanded ? "收起" : "新增号"}
              </button>
            </div>
          </div>

          {addFormExpanded && (
            <form onSubmit={handleAddFeed} className="l2-form" style={{ marginTop: 10 }}>
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10 }}
                placeholder="公众号 / 标杆号名称"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <select
                  className="select-ctrl"
                  style={{ height: 34 }}
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                >
                  <option value="wechat_mp">微信公众号</option>
                  <option value="custom_rss">标准 RSS / Atom</option>
                  <option value="wechat_video">微信视频号</option>
                  <option value="xiaohongshu">小红书</option>
                </select>
                <select
                  className="select-ctrl"
                  style={{ height: 34 }}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {BENCHMARK_DOMAINS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10 }}
                placeholder={
                  platform === "wechat_mp"
                    ? "可选：RSS / 微信文章链接（留空自动 Edge 聚合）"
                    : "必填：https://.../feed.xml 或 .atom"
                }
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                required={platform !== "wechat_mp"}
              />
              <button type="submit" className="btn btn-sm btn-primary" disabled={submitting}>
                {submitting ? "正在添加并抓取..." : "保存并拉取"}
              </button>
            </form>
          )}

          {/* WeWe-RSS 全量桥接配置（保留原能力） */}
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: "100%", justifyContent: "space-between" }}
              onClick={() => setWeweExpanded((v) => !v)}
            >
              <span>🔌 WeWe-RSS 桥接</span>
              <span style={{ fontSize: 11, color: weweBase ? "var(--teal)" : "var(--ink-muted)" }}>
                {weweBase ? "已配置" : "Edge 聚合"}
              </span>
            </button>
            {weweExpanded && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                <p style={{ fontSize: 11.5, color: "var(--ink-muted)", margin: 0, lineHeight: 1.5 }}>
                  默认走自建 Edge 多源聚合。若部署了 <strong>WeWe-RSS</strong>，填入地址可全量同步历史文章与贴图。
                </p>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="search-input"
                    style={{ paddingLeft: 8, paddingRight: 8, height: 32, fontSize: 12 }}
                    placeholder="https://your-wewe-rss.zeabur.app"
                    value={weweBase}
                    onChange={(e) => setWeweBase(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setWeWeRssBase(weweBase);
                      setNotice({
                        type: "info",
                        text: weweBase.trim()
                          ? "已保存 WeWe-RSS 地址，刷新对标号将优先同步全量历史与贴图。"
                          : "已切换回 Edge 零配置聚合模式。",
                      });
                    }}
                  >
                    保存
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 中部：领域信号分布（替代原 39 号全量长列表） */}
        <div className="l2-card bm-domain-card">
          <div className="l2-card-head" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Flame size={14} />
              领域信号分布
            </span>
            <span className="bm-muted-mini">{allGlobalClustersWithAi.length} 簇</span>
          </div>

          <div className="bm-domain-list">
            <button
              type="button"
              className={`bm-domain-row ${
                selectedDomain === "全部领域" && selectedFeedId === "all" && mode === "feed"
                  ? "active"
                  : ""
              }`}
              onClick={() => {
                setSelectedDomain("全部领域");
                setSelectedFeedId("all");
                if (mode === "health") setMode("feed");
              }}
            >
              <div className="bm-domain-main">
                <strong>全部领域</strong>
                <span>
                  {feeds.length} 号 · {allGlobalClustersWithAi.filter((c) => c.resonanceCount >= 2).length} 共振
                </span>
              </div>
              <span className="l2-count-badge">{cleanL2RawItems.length}</span>
            </button>

            {domainSignals.length === 0 ? (
              <div className="l2-empty-mini">
                暂无领域信号，导入矩阵库后自动聚合。
              </div>
            ) : (
              domainSignals.map((ds) => {
                const isActive =
                  selectedDomain === ds.domain && selectedFeedId === "all" && mode === "feed";
                return (
                  <button
                    key={ds.domain}
                    type="button"
                    className={`bm-domain-row ${isActive ? "active" : ""}`}
                    onClick={() => {
                      setSelectedDomain(ds.domain);
                      setSelectedFeedId("all");
                      if (mode === "health") setMode("feed");
                    }}
                  >
                    <div className="bm-domain-main">
                      <strong>
                        {ds.hasHotSignal && <span className="bm-hot-dot" title="含多号共振或 S 级热点" />}
                        {ds.domain}
                      </strong>
                      <span>
                        {ds.accountCount} 号 · {ds.clusterCount} 簇
                      </span>
                    </div>
                    <span className="l2-count-badge">{ds.cleanArticleCount}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 底部：自动降噪开关 */}
        <div className="l2-card bm-noise-card">
          <label className="bm-switch-row">
            <div style={{ minWidth: 0 }}>
              <div className="bm-switch-title">
                <ShieldCheck size={14} />
                过滤 [已绑定] 占位与乱码
              </div>
              <div className="bm-switch-sub">
                已自动折叠 <strong>{noiseItemsInScope.length}</strong> 条占位/重复/推广样本
              </div>
            </div>
            <input
              type="checkbox"
              className="bm-toggle-input"
              checked={hideNoise}
              onChange={(e) => setHideNoise(e.target.checked)}
            />
          </label>
          {mutedFeedIds.length > 0 && (
            <button
              type="button"
              className="bm-muted-hint-btn"
              onClick={() => setMode("health")}
            >
              已有 {mutedFeedIds.length} 个账号处于静音状态，点击管理 →
            </button>
          )}
        </div>
      </aside>

      {/* ==================== 右侧 V2 情报作战台 ==================== */}
      <section className="l2-content bm-content">
        {/* 顶部模块导航（保留所有现有入口） */}
        <div className="tt-mode-bar bm-mode-bar">
          <div className="tt-mode-tabs" role="tablist">
            <button
              type="button"
              className={`tt-mode-tab ${mode === "feed" ? "active" : ""}`}
              onClick={() => setMode("feed")}
            >
              <Rss size={14} />
              情报作战台 ({visibleClusters.length} 簇)
            </button>
            <button
              type="button"
              className={`tt-mode-tab ${mode === "health" ? "active" : ""}`}
              onClick={() => setMode("health")}
            >
              <Activity size={14} />
              矩阵健康度
              {healthOverview.zeroOrIssue > 0 && (
                <span className="tt-tab-badge">{healthOverview.zeroOrIssue}待检</span>
              )}
            </button>
            <button
              type="button"
              className={`tt-mode-tab ${mode === "advisor" ? "active" : ""}`}
              onClick={() => setMode("advisor")}
            >
              <Lightbulb size={14} />
              AI 指导选题
              {resonance.convergences.length > 0 && (
                <span className="tt-tab-badge">{resonance.convergences.length}共振</span>
              )}
            </button>
            <button
              type="button"
              className={`tt-mode-tab ${mode === "evaluate" ? "active" : ""}`}
              onClick={() => setMode("evaluate")}
            >
              <ClipboardCheck size={14} />
              AI 评价选题
              {evalHistory.length > 0 && <span className="tt-tab-badge">{evalHistory.length}</span>}
            </button>
            <button
              type="button"
              className={`tt-mode-tab ${mode === "retrospective" ? "active" : ""}`}
              onClick={() => setMode("retrospective")}
            >
              <BookOpenCheck size={14} />
              AI 复盘 &amp; 规则库 ({playbookRules.filter((r) => r.enabled).length})
            </button>
          </div>

          <div className="bm-top-right-actions">
            {mode === "feed" && feeds.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setManualPasteOpen((v) => !v)}
                >
                  <Plus size={13} />
                  粘贴爆文
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-teal"
                  onClick={() =>
                    onSendToPublish(
                      activeFeed
                        ? `${activeFeed.name} · 精选速览`
                        : `${selectedDomain} · 标杆精选`,
                      `共聚合 ${visibleClusters.length} 个议题集群 · MERIDIAN V2`,
                      visibleClusters
                        .slice(0, 6)
                        .map((c) => c.sources[0]?.item.raw)
                        .filter((x): x is RawItem => Boolean(x))
                    )
                  }
                >
                  <Palette size={13} />
                  一键海报
                </button>
              </>
            )}
          </div>
        </div>

        {/* 刷新进度条 */}
        {refreshProgress && (
          <div className="tt-progress-wrap">
            <div className="tt-progress-head">
              <span>
                正在并发刷新对标公众号：<strong>{refreshProgress.currentName}</strong>（
                {refreshProgress.completed}/{refreshProgress.total}）
              </span>
              <span>
                已成功 {refreshProgress.okCount} 个 · 新增 {refreshProgress.insertedCount} 篇
              </span>
            </div>
            <div className="tt-progress-bar">
              <div
                className="tt-progress-fill"
                style={{
                  width: `${Math.max(
                    4,
                    Math.round((refreshProgress.completed / Math.max(1, refreshProgress.total)) * 100)
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {aiBatchHint && (
          <div className="banner banner-info">
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Sparkles size={14} className="spin" />
              {aiBatchHint}
            </span>
          </div>
        )}

        {notice && (
          <div className={`banner ${notice.type === "error" ? "banner-error" : "banner-info"}`}>
            <span>{notice.text}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {lastFailedFeedIds.length > 0 && refreshingId === null && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleRetryFailedFeeds()}
                >
                  <RefreshCw size={12} />
                  重试失败的 {lastFailedFeedIds.length} 个号
                </button>
              )}
              <button type="button" className="btn-icon" onClick={() => setNotice(null)}>
                ×
              </button>
            </div>
          </div>
        )}

        {/* ==================== 分支视图 ==================== */}
        {mode === "health" ? (
          <MatrixHealthView
            accounts={matrixHealthList}
            refreshingId={refreshingId}
            onToggleMute={handleToggleMute}
            onRetestSingle={(f) => void handleRefreshSingle(f)}
            onDeleteFeed={(f) => void handleDelete(f)}
            onInspectFeed={(f) => {
              setSelectedDomain(f.category || "全部领域");
              setSelectedFeedId(f.id);
              setSubView("articles");
              setMode("feed");
            }}
            onBatchRefreshAll={() => void handleRefreshBatch("all", false)}
          />
        ) : mode === "advisor" ? (
          <AdvisorPanel
            selectedDomain={selectedDomain}
            onDomainChange={setSelectedDomain}
            l2Items={cleanL2RawItems}
            l1Items={l1Items}
            trendClusters={trendClusters}
            resonance={resonance}
            playbookRules={playbookRules}
            latestReport={advisorReport}
            externalFocusSeed={activeAdvisorSeed}
            onConsumeFocusSeed={consumeAdvisorSeed}
            onReportGenerated={setAdvisorReport}
            onSendToEvaluator={openEvaluatorWith}
            onDispatchToStudio={dispatchStudio}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : mode === "evaluate" ? (
          <EvaluatorPanel
            initialDraft={evalDraft}
            l2Items={cleanL2RawItems}
            l1Items={l1Items}
            playbookRules={playbookRules}
            history={evalHistory}
            onHistoryChange={setEvalHistory}
            onDispatchToStudio={dispatchStudio}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : mode === "retrospective" ? (
          <RetrospectivePanel
            l2Items={cleanL2RawItems}
            playbookRules={playbookRules}
            onPlaybookChange={setPlaybookRules}
            history={retroHistory}
            onHistoryChange={setRetroHistory}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : (
          /* ==================== 三层漏斗主工作台 ==================== */
          <div className="bm-funnel">
            {/* 手动补充爆文面板（按需展开） */}
            {manualPasteOpen && feeds.length > 0 && (
              <form onSubmit={handleManualPaste} className="tt-card">
                <div className="tt-card-head" style={{ justifyContent: "space-between" }}>
                  <strong>
                    手工补充爆文样本（归入：
                    {activeFeed?.name || feedsInSelectedDomain[0]?.name || feeds[0]?.name}）
                  </strong>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => setManualPasteOpen(false)}
                  >
                    ×
                  </button>
                </div>
                <div className="bm-paste-grid">
                  <input
                    className="search-input"
                    style={{ paddingLeft: 10, paddingRight: 10 }}
                    placeholder="爆文标题（必填）"
                    value={pasteTitle}
                    onChange={(e) => setPasteTitle(e.target.value)}
                    required
                  />
                  <input
                    className="search-input"
                    style={{ paddingLeft: 10, paddingRight: 10 }}
                    placeholder="原文链接（可选）"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                  />
                </div>
                <textarea
                  className="tt-textarea"
                  rows={2}
                  style={{ marginTop: 8 }}
                  placeholder="粘贴核心要点、数据摘录或切入结构，聚类与 AI 拆解时会重点引用"
                  value={pasteSummary}
                  onChange={(e) => setPasteSummary(e.target.value)}
                />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 8,
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={pasteIsSticker}
                      onChange={(e) => setPasteIsSticker(e.target.checked)}
                    />
                    标记为贴图 / 小绿书样本
                  </label>
                  <button type="submit" className="btn btn-sm btn-primary">
                    录入样本库
                  </button>
                </div>
              </form>
            )}

            {/* 第一层：今日 AI 情报战报 Banner */}
            <div className="bm-brief-banner">
              <div className="bm-brief-left">
                <div className="bm-brief-eyebrow">
                  <Sparkles size={13} />
                  <span>
                    今日 AI 情报战报
                    {selectedDomain !== "全部领域" ? ` · ${selectedDomain}` : ""}
                    {activeFeed ? ` · ${activeFeed.name}` : ""}
                  </span>
                </div>
                <p className="bm-brief-headline">{briefStats.headline}</p>
                <div className="bm-brief-kpis">
                  <div className="bm-bkpi">
                    <strong>{briefStats.resonanceClusterCount}</strong>
                    <span>多号共振议题</span>
                  </div>
                  <div className="bm-bkpi">
                    <strong>{briefStats.sTierCount}</strong>
                    <span>S 级高潜选题</span>
                  </div>
                  <div className="bm-bkpi">
                    <strong>{briefStats.stickerFitCount}</strong>
                    <span>贴图/小绿书适配</span>
                  </div>
                  <div className="bm-bkpi">
                    <strong>{briefStats.compressionRate}%</strong>
                    <span>降噪压缩率</span>
                  </div>
                </div>
              </div>

              <div className="bm-brief-actions">
                <button
                  type="button"
                  className={`bm-quick-pill ${tierFilter === "S" ? "active" : ""}`}
                  onClick={handleQuickFilterSTier}
                >
                  <Flame size={13} />
                  只看 S 级必做
                </button>
                <button
                  type="button"
                  className={`bm-quick-pill ${formatFilter === "小绿书/贴图" ? "active" : ""}`}
                  onClick={handleQuickFilterSticker}
                >
                  <Target size={13} />
                  高潜小绿书/贴图
                </button>
              </div>
            </div>

            {activeFeed && (
              <div className="bm-active-feed-strip">
                <div style={{ minWidth: 0 }}>
                  <strong>正在聚焦账号：{activeFeed.name}</strong>
                  <span>
                    {activePreset
                      ? ` · 学习重点：${activePreset.studyFocus}`
                      : isWechatSingleArticleUrl(activeFeed.feed_url) ||
                          isWechatAccountPseudoUrl(activeFeed.feed_url)
                        ? weweBase
                          ? ` · WeWe-RSS 全量模式`
                          : ` · Edge 聚合模式`
                        : ` · ${getPlatformLabel(activeFeed.platform)}`}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={refreshingId !== null}
                    onClick={() => void handleRefreshSingle(activeFeed)}
                  >
                    <RefreshCw
                      size={12}
                      className={refreshingId === activeFeed.id ? "spin" : ""}
                    />
                    重测该号
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedFeedId("all")}
                  >
                    <X size={12} />
                    返回全部账号
                  </button>
                </div>
              </div>
            )}

            {/* 第二层：双视图切换 + 多维筛选条 */}
            <div className="bm-toolbar">
              <div className="bm-seg-group" role="tablist">
                <button
                  type="button"
                  className={`bm-seg-btn ${subView === "clusters" ? "active" : ""}`}
                  onClick={() => setSubView("clusters")}
                >
                  <Layers size={13} />
                  热点共振集群 ({visibleClusters.length})
                </button>
                <button
                  type="button"
                  className={`bm-seg-btn ${subView === "articles" ? "active" : ""}`}
                  onClick={() => setSubView("articles")}
                >
                  <Rss size={13} />
                  单篇 AI 精选榜 ({visibleArticles.length})
                </button>
              </div>

              <div className="bm-filter-controls">
                <div className="bm-search-wrap">
                  <Search size={13.5} className="bm-search-icon" />
                  <input
                    className="bm-search-input"
                    placeholder="搜索议题、账号、关键词…"
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                  />
                </div>

                <div className="bm-select-row">
                  <Filter size={13} className="bm-filter-ico" />
                  <select
                    className="select-ctrl bm-select"
                    value={tierFilter}
                    onChange={(e) => setTierFilter(e.target.value as TierFilter)}
                    aria-label="按评级筛选"
                  >
                    <option value="ALL">评级: 全部</option>
                    <option value="S">S 级 (≥90)</option>
                    <option value="A">A 级 (80–89)</option>
                    <option value="B">B 级 (&lt;80)</option>
                  </select>
                  <select
                    className="select-ctrl bm-select"
                    value={formatFilter}
                    onChange={(e) => setFormatFilter(e.target.value as FormatFilter)}
                    aria-label="按适配形式筛选"
                  >
                    <option value="ALL">形式: 不限</option>
                    <option value="小绿书/贴图">小绿书/贴图</option>
                    <option value="深度长文">深度长文</option>
                    <option value="快评/短视频">快评/短视频</option>
                  </select>
                  <select
                    className="select-ctrl bm-select"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="排序方式"
                  >
                    <option value="score">排序: AI 价值分</option>
                    <option value="resonance">排序: 共振号数</option>
                    <option value="latest">排序: 最新时间</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 第三层：议题集群卡 / 单篇 AI 精选榜 */}
            {feeds.length === 0 ? (
              <div className="empty-state" style={{ padding: "48px 24px" }}>
                <Layers size={30} style={{ opacity: 0.45, marginBottom: 8 }} />
                <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
                  尚未激活「子午线 V2」对标智囊矩阵
                </p>
                <p
                  style={{
                    fontSize: 12.5,
                    color: "var(--ink-muted)",
                    maxWidth: 500,
                    margin: "0 auto 14px",
                  }}
                >
                  一键导入首期 24 个标杆公众号，自动完成 HTML 清洗、占位降噪与多号主题共振聚类。
                </p>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={refreshingId !== null}
                    onClick={() => void handleQuickImportPhase1()}
                  >
                    <Sparkles size={14} />
                    一键导入首期 24 个标杆号并抓取
                  </button>
                  <button type="button" className="btn" onClick={() => setImportModalOpen(true)}>
                    浏览完整矩阵库
                  </button>
                </div>
              </div>
            ) : subView === "clusters" ? (
              visibleClusters.length === 0 ? (
                <div className="empty-state" style={{ padding: "40px 24px" }}>
                  <p style={{ marginBottom: 10 }}>
                    {searchKeyword || tierFilter !== "ALL" || formatFilter !== "ALL"
                      ? "当前筛选条件下没有匹配的共振议题。"
                      : "暂无有效样本，点击下方按钮立即经 Edge 聚合抓取并聚类。"}
                  </p>
                  {searchKeyword || tierFilter !== "ALL" || formatFilter !== "ALL" ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSearchKeyword("");
                        setTierFilter("ALL");
                        setFormatFilter("ALL");
                      }}
                    >
                      重置筛选条件
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={refreshingId !== null}
                      onClick={() => void handleRefreshBatch("all", true)}
                    >
                      <RefreshCw size={14} className={refreshingId !== null ? "spin" : ""} />
                      智能刷新 &amp; 聚类
                    </button>
                  )}
                </div>
              ) : (
                <div className="bm-cluster-list">
                  {visibleClusters.map((cluster) => {
                    const checked = selectedClusterIds.has(cluster.id);
                    const expanded = expandedClusterIds.has(cluster.id);
                    const pooled = isClusterPooled(cluster);
                    const isEnriching = enrichingClusterId === cluster.id;

                    return (
                      <article
                        key={cluster.id}
                        className={`bm-cluster-card ${checked ? "selected" : ""} ${
                          cluster.tier === "S" ? "bm-card-s" : ""
                        }`}
                      >
                        {/* 顶部元数据行 */}
                        <div className="bm-cluster-top">
                          <label className="bm-check-wrap" title="勾选以批量加入选题池或跨篇综合研判">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectCluster(cluster.id)}
                            />
                          </label>
                          <div className="bm-badge-row">
                            <span className={`bm-tier-badge bm-tier-${cluster.tier.toLowerCase()}`}>
                              {cluster.tier} 级 · {cluster.score}
                            </span>
                            <span
                              className={`bm-chip ${
                                cluster.resonanceCount >= 2 ? "bm-chip-blue" : "bm-chip-soft"
                              }`}
                            >
                              {cluster.resonanceCount} 号共振
                            </span>
                            {cluster.formats.map((f) => (
                              <span
                                key={f}
                                className={`bm-chip ${f === "小绿书/贴图" ? "bm-chip-violet" : ""}`}
                              >
                                {f}
                              </span>
                            ))}
                            {cluster.aiEnhanced && (
                              <span className="bm-chip bm-chip-emerald">
                                <Sparkles size={10.5} />
                                AI 精炼
                              </span>
                            )}
                          </div>
                          <div className="bm-cluster-meta-right">
                            <span>{cluster.crossDomains.join(" × ")}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(cluster.latestIso)}</span>
                          </div>
                        </div>

                        {/* 可点击打开抽屉的主标题 */}
                        <button
                          type="button"
                          className="bm-cluster-title"
                          onClick={() => handleOpenClusterDrawer(cluster)}
                        >
                          {cluster.title}
                        </button>

                        {/* 中部左右双栏提炼块 */}
                        <div className="bm-dual-box">
                          <div className="bm-box-fact">
                            <div className="bm-box-label">
                              AI 事实提炼（已合并 {cluster.sources.length} 篇标杆）
                            </div>
                            <p>{cluster.summary}</p>
                          </div>
                          <div className="bm-box-angle">
                            <div className="bm-box-label bm-label-blue">建议差异化切入角</div>
                            <p>{cluster.differentiationAngle}</p>
                          </div>
                        </div>

                        {/* 底部操作条 + 原样本展开按钮 */}
                        <div className="bm-cluster-foot">
                          <button
                            type="button"
                            className="bm-expand-btn"
                            onClick={() => toggleExpandCluster(cluster.id)}
                          >
                            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            关联原标杆样本对比（{cluster.sources.length}）
                          </button>

                          <div className="bm-cluster-actions">
                            <button
                              type="button"
                              className={`btn btn-sm ${pooled ? "btn-primary" : ""}`}
                              onClick={() => toggleClusterInPool(cluster)}
                            >
                              <Bookmark size={12.5} />
                              {pooled ? "已入选题池" : "采纳进选题池"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleOpenClusterDrawer(cluster)}
                            >
                              <Sparkles size={12.5} className={isEnriching ? "spin" : ""} />
                              深度拆解 &amp; 改写标题
                            </button>
                          </div>
                        </div>

                        {/* 默认折叠的关联原标杆样本 */}
                        {expanded && (
                          <div className="bm-sources-collapse">
                            {cluster.sources.map((src, idx) => (
                              <div key={`${src.item.raw.item_hash}-${idx}`} className="bm-source-row">
                                <span className="bm-src-account">{src.account}</span>
                                <span className="bm-chip bm-chip-soft">{src.stance}</span>
                                {src.url ? (
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="bm-src-title"
                                  >
                                    {src.title}
                                    <ExternalLink size={11} />
                                  </a>
                                ) : (
                                  <span className="bm-src-title">{src.title}</span>
                                )}
                                <span className="bm-src-time">
                                  {formatRelativeTime(src.publishedAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )
            ) : (
              /* ==================== 单篇 AI 精选榜 ==================== */
              visibleArticles.length === 0 ? (
                <div className="empty-state" style={{ padding: "40px 24px" }}>
                  当前筛选条件下暂无清洗后的单篇样本。
                </div>
              ) : (
                <div className="bm-article-rank-list">
                  {visibleArticles.map((entry, idx) => {
                    const { item, score, tier, clusterId, clusterResonanceCount } = entry;
                    const pinned = pinnedHashes.has(item.raw.item_hash);
                    return (
                      <article key={item.raw.item_hash} className="bm-rank-card">
                        <div className={`bm-rank-score bm-score-${tier.toLowerCase()}`}>
                          <strong>{score}</strong>
                          <span>{tier} 级</span>
                        </div>
                        <div className="bm-rank-body">
                          <div className="bm-badge-row">
                            <span className="l2-article-index">#{idx + 1}</span>
                            <span className="bm-chip bm-chip-blue">{item.authorKey}</span>
                            <span className="bm-chip">{item.domain}</span>
                            {clusterResonanceCount >= 2 && (
                              <span className="bm-chip bm-chip-soft">
                                所属集群 {clusterResonanceCount} 号共振
                              </span>
                            )}
                            {item.formats.map((f) => (
                              <span
                                key={f}
                                className={`bm-chip ${f === "小绿书/贴图" ? "bm-chip-violet" : ""}`}
                              >
                                {f}
                              </span>
                            ))}
                            <span className="l2-article-time">
                              {formatRelativeTime(item.raw.published_at || item.raw.fetched_at)}
                            </span>
                          </div>
                          <a
                            href={item.raw.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bm-rank-title"
                          >
                            {item.cleanedTitle}
                          </a>
                          {item.cleanedSummary && (
                            <p className="bm-rank-summary">{item.cleanedSummary}</p>
                          )}
                          <div className="bm-rank-actions">
                            <button
                              type="button"
                              className={`btn btn-sm ${pinned ? "btn-primary" : ""}`}
                              onClick={() => onTogglePin(item.raw)}
                            >
                              <Bookmark size={12.5} />
                              {pinned ? "已入选题池" : "加入选题池"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                const target = clustersWithAi.find((c) => c.id === clusterId);
                                if (target) handleOpenClusterDrawer(target);
                                else onSendItemToStudio(item.raw);
                              }}
                            >
                              <Sparkles size={12.5} />
                              深度拆解
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                openEvaluatorWith(
                                  item.cleanedTitle,
                                  `参考标杆号「${item.authorKey}」高分单篇，寻找 DAVYLAB 差异化切口`,
                                  item.domain
                                )
                              }
                            >
                              <ClipboardCheck size={12.5} />
                              评价改题
                            </button>
                            <a
                              href={item.raw.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-sm"
                            >
                              <ExternalLink size={12.5} />
                              原文
                            </a>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            )}

            {/* 底部噪音折叠区（仅关闭开关时默认展开，或点击展开核查） */}
            {noiseItemsInScope.length > 0 && (
              <div className="bm-noise-fold">
                <button
                  type="button"
                  className="bm-noise-fold-head"
                  onClick={() => setNoiseDrawerOpen((v) => !v)}
                >
                  <span>
                    <ShieldCheck size={14} />
                    已过滤噪音样本 <strong>{noiseItemsInScope.length}</strong> 条
                    （系统占位提示语 / 高度重复抓取 / 低价值推广）
                  </span>
                  <span className="bm-noise-fold-toggle">
                    {!hideNoise || noiseDrawerOpen ? "收起明细" : "展开查看"}
                    {!hideNoise || noiseDrawerOpen ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </span>
                </button>
                {(!hideNoise || noiseDrawerOpen) && (
                  <div className="bm-noise-list">
                    {noiseItemsInScope.slice(0, 80).map((n, idx) => (
                      <div key={`${n.raw.item_hash}-noise-${idx}`} className="bm-noise-item">
                        <span className="bm-noise-reason">{n.noiseReason}</span>
                        <span className="bm-noise-account">{n.authorKey}</span>
                        <span className="bm-noise-title">{n.cleanedTitle || n.raw.title}</span>
                      </div>
                    ))}
                    {noiseItemsInScope.length > 80 && (
                      <div className="bm-noise-more">
                        仅展示前 80 条被折叠样本（共 {noiseItemsInScope.length} 条）。
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 勾选 ≥ 1 条议题时底部悬浮批量操作条 */}
      {mode === "feed" && selectedClusters.length > 0 && (
        <div className="bm-batch-bar" role="region" aria-label="批量操作栏">
          <div className="bm-batch-info">
            <CheckSquare size={15} />
            <span>
              已勾选 <strong>{selectedClusters.length}</strong> 个共振议题
            </span>
          </div>
          <div className="bm-batch-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedClusterIds(new Set())}
            >
              清空
            </button>
            <button type="button" className="btn btn-sm" onClick={handleBatchAddToPool}>
              <Bookmark size={13} />
              批量加入选题池
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={handleBatchSynthesizeInAdvisor}
            >
              <Lightbulb size={13} />
              AI 跨篇综合选题
            </button>
          </div>
        </div>
      )}

      {/* 右侧滑出式 AI 深度拆解 & 改题抽屉 */}
      <BenchmarkClusterDrawer
        cluster={drawerCluster}
        enriching={Boolean(drawerCluster && enrichingClusterId === drawerCluster.id)}
        enrichError={enrichError}
        isPooled={Boolean(drawerCluster && isClusterPooled(drawerCluster))}
        onClose={() => setDrawerClusterId(null)}
        onEnrichWithAi={(c) => void handleEnrichCluster(c)}
        onTogglePool={toggleClusterInPool}
        onSendToEvaluator={(c) =>
          openEvaluatorWith(
            c.rewriteTitles[1]?.title || c.title,
            c.differentiationAngle,
            c.domain,
            c.formats[0] || "公众号长文"
          )
        }
        onSendToPoster={(c) =>
          onSendToPublish(
            c.rewriteTitles[0]?.title || c.title.slice(0, 18),
            `${c.resonanceCount} 号共振 · ${c.tier}级 ${c.score}分`,
            c.sources.slice(0, 6).map((s) => s.item.raw)
          )
        }
      />

      <BenchmarkImportModal
        open={importModalOpen}
        existingFeeds={feeds}
        onClose={() => setImportModalOpen(false)}
        onImportPresets={handleImportPresets}
      />
    </div>
  );
}
