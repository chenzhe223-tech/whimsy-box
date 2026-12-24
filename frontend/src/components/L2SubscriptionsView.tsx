import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpenCheck,
  ClipboardCheck,
  ExternalLink,
  Layers,
  Lightbulb,
  Palette,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Trash2,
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
import { formatRelativeTime, getPlatformLabel } from "../utils/exportBrief";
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

type ThinkTankMode = "feed" | "advisor" | "evaluate" | "retrospective";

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
  const [feeds, setFeeds] = useState<CustomFeed[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>("全部领域");
  const [selectedFeedId, setSelectedFeedId] = useState<number | "all">("all");
  const [itemsByFeed, setItemsByFeed] = useState<Record<number, RawItem[]>>({});
  const [searchKeyword, setSearchKeyword] = useState("");
  const [contentFilter, setContentFilter] = useState<"all" | "sticker_post">("all");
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

  const allL2Items = useMemo(
    () =>
      feeds
        .flatMap((f) => itemsByFeed[f.id] || [])
        .sort((a, b) =>
          (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
        ),
    [feeds, itemsByFeed]
  );

  const resonance = useMemo(
    () => analyzeBenchmarkResonance(feeds, allL2Items, l1Items, selectedDomain),
    [feeds, allL2Items, l1Items, selectedDomain]
  );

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

  const groupedFeeds = useMemo(() => {
    const groups = new Map<string, CustomFeed[]>();
    for (const d of BENCHMARK_DOMAINS) groups.set(d.id, []);
    for (const f of feeds) {
      const key = f.category || "其他订阅";
      const arr = groups.get(key) || [];
      arr.push(f);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).filter(([, arr]) => arr.length > 0);
  }, [feeds]);

  const visibleItems = useMemo(() => {
    const raw =
      selectedFeedId !== "all"
        ? itemsByFeed[selectedFeedId] || []
        : selectedDomain === "全部领域"
          ? allL2Items
          : allL2Items.filter((i) => (i.category || i.sub_sector) === selectedDomain);
    const sorted = [...raw].sort((a, b) =>
      (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
    );
    const kw = searchKeyword.trim().toLowerCase();
    return sorted.filter((i) => {
      if (contentFilter === "sticker_post" && i.metrics?.content_type !== "sticker_post") {
        return false;
      }
      if (!kw) return true;
      return `${i.title} ${i.summary} ${i.author || ""}`.toLowerCase().includes(kw);
    });
  }, [allL2Items, itemsByFeed, selectedFeedId, selectedDomain, searchKeyword, contentFilter]);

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

  const runBatchRefreshTargets = async (
    targets: CustomFeed[],
    label: string,
    scopeKey: "all" | "domain"
  ) => {
    if (targets.length === 0) return;
    setRefreshingId(scopeKey);
    setLastFailedFeedIds([]);
    setNotice(null);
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

    try {
      const results = await collectCustomFeeds(
        targets.map((f) => f.id),
        rssFallbackByName,
        (prog) => {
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
      setNotice({
        type: okCount === 0 && results.length > 0 ? "error" : "info",
        text: `${label}完成：成功 ${okCount}/${results.length} 个号，新增 ${insertedCount} 篇文章${
          failedIds.length > 0 ? `（${failedIds.length} 个号暂不可达或超时，可一键重试）` : "。"
        }`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRefreshingId(null);
      setRefreshProgress(null);
    }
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

  const handleRefreshBatch = async (scope: "all" | "domain") => {
    const targets = scope === "domain" ? feedsInSelectedDomain : feeds;
    const label = scope === "domain" ? `「${selectedDomain}」对标号刷新` : "全部对标公众号一键刷新";
    await runBatchRefreshTargets(targets, label, scope);
  };

  const handleRetryFailedFeeds = async () => {
    if (lastFailedFeedIds.length === 0) return;
    const idSet = new Set(lastFailedFeedIds);
    const targets = feeds.filter((f) => idSet.has(f.id));
    await runBatchRefreshTargets(targets, "失败对标号重试刷新", "all");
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
      text: `已将样文《${added.title}》录入「${targetFeed.name}」，AI 指导与评审将立即引用此样本。`,
    });
  };

  const openEvaluatorWith = (titleText: string, angleText: string, dom: string, fmt = "公众号长文") => {
    setEvalDraft({ title: titleText, angle: angleText, domain: dom, format: fmt });
    setMode("evaluate");
  };

  return (
    <div className="l2-workspace">
      {/* 左侧：对标账号矩阵（按领域分组） */}
      <aside className="l2-sidebar">
        <div className="l2-card">
          <div className="l2-card-head" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Layers size={15} />
              <span>对标智囊矩阵 ({feeds.length})</span>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setImportModalOpen(true)}
            >
              <Plus size={12.5} />
              矩阵库
            </button>
          </div>

          <p className="l2-hint">
            已内置首期 <strong>24 个标杆公众号</strong> + 21 个推荐/海外 RSS 扩展号，通过自建 Edge 聚合通道拉取，支持一键导入与按领域刷新。
          </p>

          {feeds.length === 0 && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", marginBottom: 8 }}
              disabled={refreshingId !== null}
              onClick={() => void handleQuickImportPhase1()}
            >
              <Sparkles size={14} />
              一键导入首期 24 个标杆号
            </button>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ width: "100%" }}
              disabled={feeds.length === 0 || refreshingId !== null}
              onClick={() => void handleRefreshBatch("all")}
            >
              <RefreshCw
                size={12.5}
                className={refreshingId === "all" ? "spin" : ""}
              />
              {refreshProgress && refreshingId === "all"
                ? `正在刷新 ${refreshProgress.completed}/${refreshProgress.total}...`
                : `一键全部刷新 (${feeds.length}个号)`}
            </button>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ flex: 1 }}
                onClick={() => setAddFormExpanded((v) => !v)}
              >
                <Plus size={12.5} />
                {addFormExpanded ? "收起自定义" : "手动新增号"}
              </button>
              {selectedDomain !== "全部领域" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  disabled={feedsInSelectedDomain.length === 0 || refreshingId !== null}
                  onClick={() => void handleRefreshBatch("domain")}
                >
                  <RefreshCw
                    size={12.5}
                    className={refreshingId === "domain" ? "spin" : ""}
                  />
                  仅刷{selectedDomain}
                </button>
              )}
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

          {/* WeWe-RSS 全量桥接配置 */}
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: "100%", justifyContent: "space-between" }}
              onClick={() => setWeweExpanded((v) => !v)}
            >
              <span>🔌 WeWe-RSS 全量桥接（可选）</span>
              <span style={{ fontSize: 11, color: weweBase ? "var(--teal)" : "var(--ink-muted)" }}>
                {weweBase ? "已配置" : "Edge 零配置模式"}
              </span>
            </button>
            {weweExpanded && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                <p style={{ fontSize: 11.5, color: "var(--ink-muted)", margin: 0, lineHeight: 1.5 }}>
                  默认使用自建 Edge 多源聚合（零配置即用）。若后续部署了免费 <strong>WeWe-RSS</strong>，填入地址即可通过 Edge 代理无跨域同步 100% 全部历史文章 + 贴图。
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

        {/* 按领域分组的对标账号列表 */}
        <div className="l2-card">
          <div className="l2-card-head" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Rss size={14} /> 领域与标杆目录
            </span>
            <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{allL2Items.length} 篇</span>
          </div>

          <div className="l2-feed-list" style={{ maxHeight: 540, overflowY: "auto" }}>
            <button
              type="button"
              className={`l2-feed-item ${selectedDomain === "全部领域" && selectedFeedId === "all" ? "active" : ""}`}
              onClick={() => {
                setSelectedDomain("全部领域");
                setSelectedFeedId("all");
              }}
            >
              <div className="l2-feed-item-main">
                <strong>全部对标情报</strong>
                <span>{feeds.length} 个号 · {resonance.convergences.length} 个多号共振</span>
              </div>
              <span className="l2-count-badge">{allL2Items.length}</span>
            </button>

            {groupedFeeds.length === 0 ? (
              <div className="l2-empty-mini">
                暂无对标账号，点击上方「一键导入首期 24 个标杆号」或「矩阵库」快速启用。
              </div>
            ) : (
              groupedFeeds.map(([domName, domFeeds]) => {
                const domArticleCount = domFeeds.reduce(
                  (sum, f) => sum + (itemsByFeed[f.id]?.length || 0),
                  0
                );
                const isDomActive = selectedDomain === domName && selectedFeedId === "all";
                return (
                  <div key={domName} className="tt-sidebar-group">
                    <button
                      type="button"
                      className={`tt-sidebar-group-btn ${isDomActive ? "active" : ""}`}
                      onClick={() => {
                        setSelectedDomain(domName);
                        setSelectedFeedId("all");
                      }}
                    >
                      <span>{domName} ({domFeeds.length})</span>
                      <span className="l2-count-badge">{domArticleCount}</span>
                    </button>
                    <div className="tt-sidebar-group-items">
                      {domFeeds.map((feed) => {
                        const count = itemsByFeed[feed.id]?.length || 0;
                        const isSelected = selectedFeedId === feed.id;
                        const isRefreshing =
                          refreshingId === feed.id ||
                          refreshingId === "all" ||
                          (refreshingId === "domain" && selectedDomain === domName);
                        return (
                          <div
                            key={feed.id}
                            className={`l2-feed-item compact ${isSelected ? "active" : ""}`}
                            onClick={() => {
                              setSelectedDomain(domName);
                              setSelectedFeedId(feed.id);
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                setSelectedDomain(domName);
                                setSelectedFeedId(feed.id);
                              }
                            }}
                          >
                            <div className="l2-feed-item-main">
                              <strong>{feed.name}</strong>
                              <span>{getPlatformLabel(feed.platform)}</span>
                            </div>
                            <div className="l2-feed-item-actions" onClick={(e) => e.stopPropagation()}>
                              <span className="l2-count-badge">{count}</span>
                              <button
                                type="button"
                                className="btn-icon"
                                title="刷新该对标号"
                                disabled={refreshingId !== null}
                                onClick={() => void handleRefreshSingle(feed)}
                              >
                                <RefreshCw size={12} className={isRefreshing ? "spin" : ""} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon"
                                title="移除订阅"
                                onClick={() => void handleDelete(feed)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* 右侧：选题智囊团四大核心工作区 */}
      <section className="l2-content">
        {/* 顶部工作区切换条 */}
        <div className="tt-mode-bar" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <div className="tt-mode-tabs" role="tablist">
            <button
              type="button"
              className={`tt-mode-tab ${mode === "feed" ? "active" : ""}`}
              onClick={() => setMode("feed")}
            >
              <Rss size={14} />
              对标情报流 ({visibleItems.length})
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

          {feeds.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={refreshingId !== null}
              onClick={() => void handleRefreshBatch("all")}
              title="并发一键刷新全部已订阅对标公众号"
            >
              <RefreshCw size={13} className={refreshingId === "all" ? "spin" : ""} />
              {refreshProgress
                ? `刷新中 ${refreshProgress.completed}/${refreshProgress.total}`
                : `一键全部刷新 (${feeds.length})`}
            </button>
          )}
        </div>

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
                  width: `${Math.max(4, Math.round((refreshProgress.completed / Math.max(1, refreshProgress.total)) * 100))}%`,
                }}
              />
            </div>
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

        {mode === "advisor" ? (
          <AdvisorPanel
            selectedDomain={selectedDomain}
            onDomainChange={setSelectedDomain}
            l2Items={allL2Items}
            l1Items={l1Items}
            trendClusters={trendClusters}
            resonance={resonance}
            playbookRules={playbookRules}
            latestReport={advisorReport}
            externalFocusSeed={initialFocusSeed}
            onConsumeFocusSeed={onClearFocusSeed}
            onReportGenerated={setAdvisorReport}
            onSendToEvaluator={openEvaluatorWith}
            onDispatchToStudio={dispatchStudio}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : mode === "evaluate" ? (
          <EvaluatorPanel
            initialDraft={evalDraft}
            l2Items={allL2Items}
            l1Items={l1Items}
            playbookRules={playbookRules}
            history={evalHistory}
            onHistoryChange={setEvalHistory}
            onDispatchToStudio={dispatchStudio}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : mode === "retrospective" ? (
          <RetrospectivePanel
            l2Items={allL2Items}
            playbookRules={playbookRules}
            onPlaybookChange={setPlaybookRules}
            history={retroHistory}
            onHistoryChange={setRetroHistory}
            onOpenLlmSettings={onOpenLlmSettings}
          />
        ) : (
          /* ==================== 对标情报流视图 ==================== */
          <>
            <div className="l2-content-header">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2 style={{ fontSize: 17, margin: 0 }}>
                    {activeFeed
                      ? activeFeed.name
                      : selectedDomain === "全部领域"
                        ? "全部对标情报流"
                        : `${selectedDomain} · 对标情报流`}
                  </h2>
                  {activeFeed && (
                    <span className="pill pill-platform">{getPlatformLabel(activeFeed.platform)}</span>
                  )}
                  {activePreset && (
                    <span className="pill">DAVYLAB 方案 {activePreset.brandTrack}</span>
                  )}
                  <span className="pill">共 {visibleItems.length} 篇样本</span>
                </div>
                {activePreset ? (
                  <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                    <strong>对标学习重点：</strong>
                    {activePreset.studyFocus}（{activePreset.signatureAngles.join(" / ")}）
                  </div>
                ) : activeFeed ? (
                  <a
                    href={activeFeed.feed_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="l2-source-link"
                  >
                    <ExternalLink size={12} />
                    {activeFeed.feed_url}
                  </a>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                    所有抓取到的标杆样本都会自动喂给「AI 指导选题」「AI 评价选题」与「AI 复盘」。
                  </div>
                )}
              </div>

              <div className="l2-header-actions">
                {feeds.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setManualPasteOpen((v) => !v)}
                  >
                    <Plus size={13} />
                    粘贴爆文样本
                  </button>
                )}
                {activeFeed && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={refreshingId !== null}
                    onClick={() => void handleRefreshSingle(activeFeed)}
                  >
                    <RefreshCw
                      size={13}
                      className={refreshingId === activeFeed.id ? "spin" : ""}
                    />
                    刷新该号
                  </button>
                )}
                {visibleItems.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => setMode("advisor")}
                    >
                      <Lightbulb size={13} />
                      AI 基于此批样本指导选题
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-teal"
                      onClick={() =>
                        onSendToPublish(
                          activeFeed ? `${activeFeed.name} · 精选速览` : `${selectedDomain} · 标杆精选`,
                          `共收录 ${visibleItems.length} 篇标杆样本 · MERIDIAN 选题智囊团`,
                          visibleItems.slice(0, 6)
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

            {manualPasteOpen && feeds.length > 0 && (
              <form onSubmit={handleManualPaste} className="tt-card" style={{ marginBottom: 10 }}>
                <div className="tt-card-head" style={{ justifyContent: "space-between" }}>
                  <strong>
                    手工补充爆文样本（归入：{activeFeed?.name || feedsInSelectedDomain[0]?.name || feeds[0]?.name}）
                  </strong>
                  <button type="button" className="btn-icon" onClick={() => setManualPasteOpen(false)}>
                    ×
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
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
                  placeholder="粘贴该爆文核心要点、数据摘录或切入结构，AI 分析时会重点参考"
                  value={pasteSummary}
                  onChange={(e) => setPasteSummary(e.target.value)}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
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

            {activeFeed &&
              (isWechatSingleArticleUrl(activeFeed.feed_url) ||
                isWechatAccountPseudoUrl(activeFeed.feed_url)) && (
                <div className="banner banner-info">
                  <span>
                    {weweBase
                      ? `已启用 WeWe-RSS 全量桥接（${weweBase}）：优先拉取「${activeFeed.name}」全部历史文章与贴图。`
                      : `当前为「Edge 零配置聚合模式」：通过自建 Cloudflare Edge 并发聚合「${activeFeed.name}」近期文章并抽取正文摘要。也可点击「粘贴爆文样本」补充特定原文。`}
                  </span>
                </div>
              )}

            <div className="l2-search-bar" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div style={{ position: "relative", flex: 1 }}>
                <Search size={14} className="l2-search-icon" />
                <input
                  className="search-input"
                  placeholder={
                    activeFeed
                      ? `在「${activeFeed.name}」的样本中检索...`
                      : "在已订阅的对标样本中检索关键词..."
                  }
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${contentFilter === "all" ? "btn-primary" : ""}`}
                  onClick={() => setContentFilter("all")}
                >
                  全部样本
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${contentFilter === "sticker_post" ? "btn-primary" : ""}`}
                  onClick={() => setContentFilter("sticker_post")}
                >
                  仅看贴图/小绿书
                </button>
              </div>
            </div>

            {feeds.length === 0 ? (
              <div className="empty-state" style={{ padding: "48px 24px" }}>
                <Layers size={30} style={{ opacity: 0.45, marginBottom: 8 }} />
                <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
                  尚未激活你的「选题智囊团」对标矩阵
                </p>
                <p style={{ fontSize: 12.5, color: "var(--ink-muted)", maxWidth: 500, margin: "0 auto 14px" }}>
                  一键导入首期 24 个标杆公众号（AI前沿 / 科技应用 / 财经商业 / 消费研究 / 知识科普 / 社会观察），或打开矩阵库自由勾选推荐扩展号与海外一手 RSS。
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
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setImportModalOpen(true)}
                  >
                    浏览完整 45 号矩阵库
                  </button>
                </div>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="empty-state" style={{ padding: "40px 24px" }}>
                <p style={{ marginBottom: 10 }}>
                  {searchKeyword
                    ? "当前关键词未匹配到对标样本。"
                    : "该视图下暂无已拉取文章，点击下方按钮立即经 Edge 聚合抓取。"}
                </p>
                {!searchKeyword && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={refreshingId !== null}
                    onClick={() =>
                      activeFeed
                        ? void handleRefreshSingle(activeFeed)
                        : void handleRefreshBatch(selectedDomain === "全部领域" ? "all" : "domain")
                    }
                  >
                    <RefreshCw size={14} className={refreshingId !== null ? "spin" : ""} />
                    {activeFeed ? `立即拉取「${activeFeed.name}」` : `拉取${selectedDomain}样本`}
                  </button>
                )}
              </div>
            ) : (
              <div className="l2-article-list">
                {visibleItems.map((item, idx) => {
                  const pinned = pinnedHashes.has(item.item_hash);
                  return (
                    <article key={item.item_hash} className="l2-article-card">
                      <div className="l2-article-meta">
                        <span className="l2-article-index">#{idx + 1}</span>
                        <span className="pill pill-platform">
                          {item.author || getPlatformLabel(item.platform)}
                        </span>
                        <span className="pill">{item.category}</span>
                        {item.metrics?.wechat_track === "manual_paste" && (
                          <span className="pill">✍️ 手工样本</span>
                        )}
                        {item.metrics?.wechat_track === "official_rss" && (
                          <span className="pill">⚡ 官方RSS</span>
                        )}
                        {item.metrics?.content_type === "sticker_post" && (
                          <span
                            className="pill"
                            style={{
                              background: "rgba(232,93,4,0.12)",
                              color: "#e85d04",
                              borderColor: "rgba(232,93,4,0.3)",
                            }}
                          >
                            🖼️ 贴图/小绿书
                          </span>
                        )}
                        <span className="l2-article-time">
                          {formatRelativeTime(item.published_at || item.fetched_at)}
                        </span>
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="l2-article-title"
                      >
                        {item.title}
                      </a>
                      {item.summary && <p className="l2-article-summary">{item.summary}</p>}
                      <div className="l2-article-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${pinned ? "btn-primary" : ""}`}
                          onClick={() => onTogglePin(item)}
                        >
                          <Bookmark size={12.5} />
                          {pinned ? "已入选题篮" : "加入选题篮"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            openEvaluatorWith(
                              item.title,
                              `参考标杆号「${item.author}」近期文章，寻找 DAVYLAB 差异化切口`,
                              item.category || "AI前沿"
                            )
                          }
                        >
                          <ClipboardCheck size={12.5} />
                          拿去评价改题
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSendItemToStudio(item)}
                        >
                          <Sparkles size={12.5} />
                          深思拆解
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm"
                        >
                          <ExternalLink size={12.5} />
                          原文
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      <BenchmarkImportModal
        open={importModalOpen}
        existingFeeds={feeds}
        onClose={() => setImportModalOpen(false)}
        onImportPresets={handleImportPresets}
      />
    </div>
  );
}
