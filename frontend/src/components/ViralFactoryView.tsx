import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Clock,
  ExternalLink,
  Flame,
  Palette,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import { fetchItems, triggerCollect } from "../api/client";
import type { RawItem } from "../types/api";
import { formatRelativeTime, getPlatformLabel, getPlatformTheme } from "../utils/exportBrief";
import {
  VIRAL_GOAL_META,
  VIRAL_GOAL_ORDER_DEFAULT,
  VIRAL_PRIORITY_WEIGHTS,
  aiScreenTopCandidates,
  evaluateItemViralProfile,
  rankItemsByViralGoal,
  type AiScreenedPick,
  type RankedViralItem,
  type ViralGoalId,
  type ViralSortMode,
} from "../utils/viralEngine";
import type { PublishSeed } from "./PublishCenterView";
import type { StudioSeed } from "./StudioView";

interface ViralFactoryViewProps {
  seedItems: RawItem[];
  pinnedHashes: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onDispatchToStudio: (seed: StudioSeed) => void;
  onDispatchToPublish: (seed: PublishSeed) => void;
  onSyncGlobal?: () => Promise<void> | void;
}

const AUTO_REFRESH_STORAGE_KEY = "meridian_viral_auto_refresh_v1";
const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

function formatClockTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

const SORT_TABS: Array<{ id: ViralSortMode; label: string; desc: string }> = [
  { id: "composite", label: "综合爆款潜能", desc: "按信息基因自动匹配最佳 P1→P4 综合分" },
  { id: "share", label: "↗ 高转发优先", desc: "社交货币 / 圈层谈资 / 利他提醒" },
  { id: "save", label: "★ 高收藏优先", desc: "工具清单 / 教程框架 / 高密度干货" },
  { id: "like", label: "♥ 高点赞优先", desc: "情绪共振 / 强反差嘴替 / 视觉爽感" },
  { id: "reach", label: "⚡ 高传播破圈", desc: "跨平台蓝海信息差 / 争议讨论 / 黄金窗口" },
];

export function ViralFactoryView({
  seedItems,
  pinnedHashes,
  onTogglePin,
  onDispatchToStudio,
  onDispatchToPublish,
  onSyncGlobal,
}: ViralFactoryViewProps) {
  const [poolItems, setPoolItems] = useState<RawItem[]>(seedItems);
  const [loading, setLoading] = useState(false);
  const [liveCollecting, setLiveCollecting] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const [sortMode, setSortMode] = useState<ViralSortMode>("composite");
  const [lockCustomPriority, setLockCustomPriority] = useState(false);
  const [customPriority, setCustomPriority] = useState<ViralGoalId[]>(VIRAL_GOAL_ORDER_DEFAULT);
  const [onlyBlueOcean, setOnlyBlueOcean] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");
  const [keyword, setKeyword] = useState("");
  const [displayLimit, setDisplayLimit] = useState(24);
  const [aiScreening, setAiScreening] = useState(false);
  const [aiScreenError, setAiScreenError] = useState("");
  const [aiScreenResult, setAiScreenResult] = useState<{
    picks: AiScreenedPick[];
    modelUsed: string;
    estimatedUsd: number;
    fallbackNotice?: string;
  } | null>(null);
  const inFlightRef = useRef(false);
  const lastSyncedTsRef = useRef<number>(0);
  const seedItemsRef = useRef<RawItem[]>(seedItems);
  const onSyncGlobalRef = useRef(onSyncGlobal);

  useEffect(() => {
    seedItemsRef.current = seedItems;
    if (seedItems.length > 0) {
      setPoolItems((prev) => {
        if (prev.length === 0) return seedItems;
        const seen = new Set(prev.map((x) => x.item_hash));
        const extras = seedItems.filter((x) => !seen.has(x.item_hash));
        return extras.length > 0 ? [...prev, ...extras] : prev;
      });
    }
  }, [seedItems]);

  useEffect(() => {
    onSyncGlobalRef.current = onSyncGlobal;
  }, [onSyncGlobal]);

  const toggleAutoRefresh = () => {
    setAutoRefresh((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const loadFullPool = useCallback(
    async (options?: { triggerUpstream?: boolean; silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const triggerUpstream = Boolean(options?.triggerUpstream);
      const silent = Boolean(options?.silent);

      if (!silent) setLoading(true);
      if (triggerUpstream) setLiveCollecting(true);

      try {
        if (triggerUpstream) {
          try {
            const results = await triggerCollect();
            const ok = results.filter((r) => r.status === "ok").length;
            const fetched = results.reduce((acc, r) => acc + r.fetched_count, 0);
            const inserted = results.reduce((acc, r) => acc + r.inserted_count, 0);
            if (ok > 0) {
              setSyncNotice(
                `${silent ? "后台定时直采" : "实时直采"}完成：${ok}/${results.length} 信源在线，捕获 ${fetched} 条（新增 ${inserted} 条），已按四维爆款模型重排。`
              );
            } else if (!silent) {
              const firstErr = results.find((r) => r.error_message)?.error_message;
              setSyncNotice(
                firstErr
                  ? `上游直采暂未返回新数据（${firstErr}），已刷新当前可用信号池。`
                  : "上游直采暂未返回新数据，已刷新当前可用信号池。"
              );
            }
            if (onSyncGlobalRef.current) {
              void Promise.resolve(onSyncGlobalRef.current()).catch(() => {});
            }
          } catch (err) {
            if (!silent) {
              setSyncNotice(
                `上游直采受限（${err instanceof Error ? err.message : "网络异常"}），已回退刷新本地/云端信号池。`
              );
            }
          }
        }

        const currentSeeds = seedItemsRef.current;
        const res = await fetchItems({ limit: 180, sort_by: "hot_score" });
        if (res.items.length > 0) {
          // Merge with seedItems deduplicated by item_hash (freshly fetched items take precedence)
          const seen = new Set<string>();
          const merged: RawItem[] = [];
          for (const it of [...res.items, ...currentSeeds]) {
            if (!seen.has(it.item_hash)) {
              seen.add(it.item_hash);
              merged.push(it);
            }
          }
          setPoolItems(merged);
        } else if (currentSeeds.length > 0) {
          setPoolItems(currentSeeds);
        }
        const nowIso = new Date().toISOString();
        lastSyncedTsRef.current = Date.now();
        setLastSyncedAt(nowIso);
      } catch {
        if (seedItemsRef.current.length > 0) setPoolItems(seedItemsRef.current);
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setLiveCollecting(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadFullPool({ triggerUpstream: false });
  }, [loadFullPool]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void loadFullPool({ triggerUpstream: true, silent: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncedTsRef.current >= AUTO_REFRESH_INTERVAL_MS) {
        void loadFullPool({ triggerUpstream: true, silent: true });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [autoRefresh, loadFullPool]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of poolItems) {
      const cat = it.category || "综合";
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return [
      "全部",
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([k]) => k),
    ];
  }, [poolItems]);

  const rankedAll = useMemo(() => {
    const effectiveCustom = lockCustomPriority ? customPriority : null;
    return rankItemsByViralGoal(poolItems, sortMode, effectiveCustom);
  }, [poolItems, sortMode, lockCustomPriority, customPriority]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return rankedAll.filter(({ item, profile }) => {
      if (onlyBlueOcean && !profile.isBlueOcean) return false;
      if (categoryFilter !== "全部" && (item.category || "综合") !== categoryFilter) {
        return false;
      }
      if (kw) {
        const hay = `${item.title} ${item.summary} ${item.category} ${item.platform} ${profile.archetype}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [rankedAll, onlyBlueOcean, categoryFilter, keyword]);

  // 4-axis top snapshots (independent of current sortMode so user always sees all 4 quadrants)
  const quadrantHighlights = useMemo(() => {
    const evaluated = poolItems.map((item) => ({
      item,
      profile: evaluateItemViralProfile(item),
    }));
    const goals: ViralGoalId[] = ["share", "save", "like", "reach"];
    return goals.map((g) => {
      const sorted = [...evaluated].sort((a, b) => b.profile.scores[g] - a.profile.scores[g]);
      const strongCount = evaluated.filter((x) => x.profile.scores[g] >= 78).length;
      return {
        goal: g,
        meta: VIRAL_GOAL_META[g],
        strongCount,
        top: sorted[0] || null,
      };
    });
  }, [poolItems]);

  const promoteGoal = (goal: ViralGoalId) => {
    setLockCustomPriority(true);
    setCustomPriority((prev) => {
      const idx = prev.indexOf(goal);
      if (idx <= 0) return prev;
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      next.splice(idx - 1, 0, picked);
      return next;
    });
  };

  const makePrimaryGoal = (goal: ViralGoalId) => {
    setLockCustomPriority(true);
    setCustomPriority((prev) => [goal, ...prev.filter((g) => g !== goal)]);
  };

  const handleAiScreen = async () => {
    if (filtered.length === 0) return;
    setAiScreening(true);
    setAiScreenError("");
    try {
      const res = await aiScreenTopCandidates(filtered, sortMode);
      setAiScreenResult(res);
    } catch (err) {
      setAiScreenError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiScreening(false);
    }
  };

  const handleDispatchStudio = (entry: RankedViralItem, extraAngle?: string) => {
    const { item, profile } = entry;
    const p1 = VIRAL_GOAL_META[profile.primaryGoal];
    const p2 = VIRAL_GOAL_META[profile.secondaryGoal];
    onDispatchToStudio({
      clusterId: null,
      itemHashes: [item.item_hash],
      topicTitle: item.title,
      presetFormats: profile.recommendedFormats,
      presetChannels: profile.recommendedChannels,
      presetVideoDuration: profile.recommendedVideoDuration,
      presetVideoCast: profile.recommendedVideoCast,
      presetViralPriority: profile.priorityOrder,
      presetCustomInstruction: extraAngle
        ? `AI 精选切入角：${extraAngle}｜爆款战术：P1 主攻「${p1.label}」→ P2 协同「${p2.label}」`
        : `爆款战术：P1 主攻「${p1.label}」→ P2 协同「${p2.label}」｜信息基因：${profile.archetype}｜建议开场钩子：${profile.hookBlueprint}`,
    });
  };

  const handleDispatchPublish = (entry: RankedViralItem) => {
    const { item, profile } = entry;
    const p1 = VIRAL_GOAL_META[profile.primaryGoal];
    const p2 = VIRAL_GOAL_META[profile.secondaryGoal];
    // Pull 3 related items from same category/primary goal to make a rich poster deck
    const companions = rankedAll
      .filter(
        (x) =>
          x.item.item_hash !== item.item_hash &&
          (x.item.category === item.category || x.profile.primaryGoal === profile.primaryGoal)
      )
      .slice(0, 3)
      .map((x) => x.item);

    onDispatchToPublish({
      title: item.title.slice(0, 34),
      subtitle: `P1 ${p1.label} × P2 ${p2.label} · ${profile.archetype}`,
      items: [item, ...companions],
      viralPriority: profile.priorityOrder,
      recommendedStyle: profile.recommendedPoster.styleId,
      recommendedPalette: profile.recommendedPoster.paletteId,
      recommendedRatio: profile.recommendedPoster.ratioId,
      recommendedEngineMode: profile.recommendedPoster.engineMode,
      ts: Date.now(),
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* 顶部英雄条 */}
      <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 17, fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Zap size={18} style={{ color: "var(--accent)" }} />
                超级爆款制造台 · 四维目标智能路由引擎
              </span>
              <span className="stage-badge stage-golden">
                已评估 {poolItems.length} 条全域信号
              </span>
              {lastSyncedAt && (
                <span
                  style={{
                    fontSize: 11.5,
                    color: autoRefresh ? "#047857" : "var(--ink-muted)",
                    background: autoRefresh ? "#ecfdf5" : "var(--bg-subtle)",
                    border: `1px solid ${autoRefresh ? "#a7f3d0" : "var(--border)"}`,
                    padding: "2px 8px",
                    borderRadius: 999,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontWeight: 600,
                  }}
                  title={autoRefresh ? "每 5 分钟自动触发全网直采并重算四维爆款分" : "自动刷新已关闭，可手动点击右侧按钮直采"}
                >
                  <Clock size={11.5} />
                  最后同步 {formatClockTime(lastSyncedAt)}
                  {liveCollecting ? " · 实时直采中..." : ""}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-muted)", marginTop: 4 }}>
              自动解析每条信息的传播基因，按「高转发 / 高收藏 / 高点赞 / 高传播」智能排定 P1→P4 优先级，并匹配最佳载体与爆款钩子一键生产。
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={aiScreening || filtered.length === 0}
              onClick={() => void handleAiScreen()}
              title="调用 DeepSeek / Gemini 对当前 Top 15 候选做编辑部级价值复筛，淘汰标题党并给出差异化切入角"
            >
              <Sparkles size={13.5} className={aiScreening ? "spin" : ""} />
              {aiScreening ? "AI 复筛 Top 15 中..." : "AI 精选复筛 Top 5"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={toggleAutoRefresh}
              style={{
                borderColor: autoRefresh ? "#10b981" : "var(--border)",
                background: autoRefresh ? "#ecfdf5" : "var(--surface)",
                color: autoRefresh ? "#047857" : "var(--ink-muted)",
                fontWeight: 600,
              }}
              title="开启后，页面可见时每 5 分钟自动执行全网直采并重算爆款优先级"
            >
              <Radio size={13.5} style={{ color: autoRefresh ? "#10b981" : "var(--ink-muted)" }} />
              自动刷新 (5m): {autoRefresh ? "开" : "关"}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading || liveCollecting}
              onClick={() => void loadFullPool({ triggerUpstream: true })}
              title="立即触发上游全网信源实时采集，并按四维爆款模型重排"
            >
              <RefreshCw size={13.5} className={loading || liveCollecting ? "spin" : ""} />
              {liveCollecting ? "全网直采中..." : loading ? "重算中..." : "实时直采刷新"}
            </button>
          </div>
        </div>

        {syncNotice && (
          <div
            style={{
              fontSize: 12,
              color: "#1e40af",
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              borderRadius: 8,
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              style={{
                border: "none",
                background: "transparent",
                color: "#3b82f6",
                cursor: "pointer",
                fontSize: 12,
                padding: "0 4px",
              }}
              aria-label="关闭同步提示"
            >
              ✕
            </button>
          </div>
        )}

        {aiScreenError && (
          <div className="banner banner-error" style={{ margin: 0 }}>
            <span>AI 精选复筛失败：{aiScreenError}</span>
          </div>
        )}

        {aiScreenResult && aiScreenResult.picks.length > 0 && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-subtle)",
              border: "1.2px solid var(--accent)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={14} style={{ color: "var(--accent)" }} />
                AI 编辑部精选 Top {aiScreenResult.picks.length}（{aiScreenResult.modelUsed} · 本次约 ${aiScreenResult.estimatedUsd.toFixed(4)}）
              </strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAiScreenResult(null)}
              >
                收起精选
              </button>
            </div>
            {aiScreenResult.fallbackNotice && (
              <div style={{ fontSize: 11.5, color: "#b45309" }}>{aiScreenResult.fallbackNotice}</div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
              {aiScreenResult.picks.map((pick, idx) => {
                const matched = filtered.find((x) => x.item.item_hash === pick.item_hash);
                return (
                  <div
                    key={pick.item_hash}
                    style={{
                      padding: "9px 10px",
                      borderRadius: 8,
                      background: "var(--bg-card)",
                      border: "1px solid var(--line)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 999,
                          background: pick.verdict === "强推" ? "rgba(185,28,28,0.12)" : "rgba(5,150,105,0.12)",
                          color: pick.verdict === "强推" ? "#b91c1c" : "#047857",
                        }}
                      >
                        #{idx + 1} {pick.verdict} · {pick.recommended_format}
                      </span>
                      {matched && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleDispatchStudio(matched, pick.differentiated_angle)}
                        >
                          带此角度创作 →
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.35 }}>{pick.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                      <strong>为何值得做：</strong>{pick.why_now}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink)" }}>
                      <strong>差异化切入角：</strong>{pick.differentiated_angle}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 四大爆款象限速览卡 */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
          }}
        >
          {quadrantHighlights.map(({ goal, meta, strongCount, top }) => {
            const active = sortMode === goal;
            return (
              <button
                key={goal}
                type="button"
                onClick={() => setSortMode(goal)}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: `1.5px solid ${active ? meta.color : "var(--border)"}`,
                  background: active ? meta.bgTint : "var(--bg-subtle)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: meta.color }}>
                    {meta.badgeText} · {meta.label}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 99,
                      background: meta.bgTint,
                      color: meta.color,
                    }}
                  >
                    高潜 {strongCount} 条
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--ink)",
                    fontWeight: 600,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  title={top?.item.title || ""}
                >
                  Top1: {top ? top.item.title : "暂无信号"}
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  {meta.psychology.split("（")[0]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 优先级调度与筛选栏 */}
      <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* 5 个智能排序榜单 */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)", marginRight: 4 }}>
            智能排序榜单：
          </span>
          {SORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`studio-chip ${sortMode === tab.id ? "active" : ""}`}
              onClick={() => setSortMode(tab.id)}
              title={tab.desc}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 优先级模式：智能自适应 vs 手动全局 P1→P4 锁定 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-subtle)",
            border: "1px solid var(--border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <SlidersHorizontal size={14} style={{ color: "var(--accent)" }} />
            <span style={{ fontSize: 12, fontWeight: 700 }}>优先级策略：</span>
            <button
              type="button"
              className={`studio-chip ${!lockCustomPriority ? "active" : ""}`}
              onClick={() => setLockCustomPriority(false)}
            >
              智能自适应（千题千策）
            </button>
            <button
              type="button"
              className={`studio-chip ${lockCustomPriority ? "active" : ""}`}
              onClick={() => setLockCustomPriority(true)}
            >
              全局自定义排序
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {customPriority.map((g, idx) => {
              const meta = VIRAL_GOAL_META[g];
              return (
                <div
                  key={g}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "3px 8px",
                    borderRadius: 99,
                    fontSize: 11.5,
                    fontWeight: 700,
                    background: lockCustomPriority ? meta.bgTint : "transparent",
                    border: `1px solid ${lockCustomPriority ? meta.borderTint : "var(--border)"}`,
                    color: lockCustomPriority ? meta.color : "var(--ink-muted)",
                    opacity: lockCustomPriority ? 1 : 0.72,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => makePrimaryGoal(g)}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      color: "inherit",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                    title={`点击将「${meta.label}」设为 P1 主攻`}
                  >
                    P{idx + 1} {meta.shortLabel} ({VIRAL_PRIORITY_WEIGHTS[idx]}%)
                  </button>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => promoteGoal(g)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        color: "inherit",
                        cursor: "pointer",
                        display: "inline-flex",
                      }}
                      title="提升优先级"
                    >
                      <ArrowUp size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 过滤条 */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <input
            className="search-input"
            style={{ paddingLeft: 12, paddingRight: 12, maxWidth: 260, fontSize: 12.5 }}
            placeholder="过滤关键词 / 赛道 / 爆款类型..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`studio-chip ${categoryFilter === cat ? "active" : ""}`}
                style={{ fontSize: 11.5 }}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <label
            style={{
              marginLeft: "auto",
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              color: onlyBlueOcean ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            <input
              type="checkbox"
              checked={onlyBlueOcean}
              onChange={(e) => setOnlyBlueOcean(e.target.checked)}
            />
            仅看跨平台蓝海信息差
          </label>
        </div>
      </div>

      {/* 爆款候选生产队列 */}
      {filtered.length === 0 ? (
        <div className="empty-state">当前筛选条件下暂无爆款候选信号，请放宽条件或点击上方刷新信号池。</div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(430px, 1fr))",
            gap: 12,
          }}
        >
          {filtered.slice(0, displayLimit).map((entry, idx) => {
            const { item, profile, rankScore } = entry;
            const platTheme = getPlatformTheme(item.platform);
            const p1Meta = VIRAL_GOAL_META[profile.primaryGoal];
            const p2Meta = VIRAL_GOAL_META[profile.secondaryGoal];
            const pinned = pinnedHashes.has(item.item_hash);

            return (
              <article
                key={item.item_hash}
                className="panel"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  borderTop: `3px solid ${p1Meta.color}`,
                }}
              >
                {/* 头部：排名 + 来源 + 基因 + 总分 */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className={`rank-num ${idx < 3 ? `rank-${idx + 1}` : ""}`}>
                      {idx + 1}
                    </span>
                    <span
                      className="plat-badge"
                      style={{ background: platTheme.bg, color: platTheme.text }}
                    >
                      <span className="plat-dot" style={{ background: platTheme.dot }} />
                      {getPlatformLabel(item.platform)}
                    </span>
                    <span className="pill pill-category">{item.category || "综合"}</span>
                    {profile.isBlueOcean && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 99,
                          background: "rgba(124, 58, 237, 0.12)",
                          color: "#7c3aed",
                        }}
                      >
                        蓝海抢跑
                      </span>
                    )}
                  </div>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 13,
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: 99,
                      background: p1Meta.bgTint,
                      color: p1Meta.color,
                      flexShrink: 0,
                    }}
                    title="当前排序模式下的爆款潜能分"
                  >
                    <Flame size={13} />
                    {rankScore} 分
                  </span>
                </div>

                {/* 标题 */}
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: 14.5,
                        fontWeight: 700,
                        lineHeight: 1.45,
                        color: "var(--ink)",
                        textDecoration: "none",
                      }}
                    >
                      {item.title}
                      <ExternalLink size={12} style={{ marginLeft: 5, opacity: 0.6, verticalAlign: "middle" }} />
                    </a>
                  ) : (
                    <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.45 }}>
                      {item.title}
                    </div>
                  )}
                </div>

                {/* 基因标签 + 智能优先级排序 */}
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                  <span style={{ fontWeight: 700, color: p1Meta.color }}>
                    {profile.archetype}
                  </span>
                  <span style={{ color: "var(--ink-muted)" }}>｜</span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    优先级：
                    {profile.priorityOrder.map((g, i) => (
                      <span
                        key={g}
                        style={{
                          fontWeight: i < 2 ? 700 : 500,
                          color: i === 0 ? p1Meta.color : i === 1 ? p2Meta.color : "var(--ink-muted)",
                        }}
                      >
                        {i > 0 ? " → " : ""}P{i + 1}
                        {VIRAL_GOAL_META[g].shortLabel}
                      </span>
                    ))}
                  </span>
                </div>

                {/* 四维爆款得分条 */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                  {(["share", "save", "like", "reach"] as ViralGoalId[]).map((g) => {
                    const m = VIRAL_GOAL_META[g];
                    const score = profile.scores[g];
                    const isP1 = profile.primaryGoal === g;
                    return (
                      <div
                        key={g}
                        style={{
                          padding: "5px 7px",
                          borderRadius: 7,
                          background: isP1 ? m.bgTint : "var(--bg-subtle)",
                          border: `1px solid ${isP1 ? m.borderTint : "var(--border)"}`,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 700, color: isP1 ? m.color : "var(--ink-muted)" }}>
                          <span>{m.shortLabel}</span>
                          <span>{score}</span>
                        </div>
                        <div
                          style={{
                            height: 4,
                            borderRadius: 99,
                            background: "rgba(148, 163, 184, 0.22)",
                            marginTop: 4,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${score}%`,
                              height: "100%",
                              background: m.color,
                              borderRadius: 99,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 爆款配方预览 */}
                <div
                  style={{
                    fontSize: 12,
                    lineHeight: 1.55,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--bg-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div>
                    <strong style={{ color: "var(--ink)" }}>推荐载体：</strong>
                    <span>
                      {profile.recommendedFormats.join(" + ")}（{profile.recommendedVideoDuration}s 短视频）
                    </span>
                    <span style={{ color: "var(--ink-muted)" }}> · 渠道：{profile.recommendedChannels.join("/")}</span>
                  </div>
                  <div style={{ color: "var(--ink-muted)" }}>
                    <strong style={{ color: "var(--ink)" }}>首句钩子：</strong>
                    {profile.hookBlueprint}
                  </div>
                  <div style={{ color: "var(--ink-muted)" }}>
                    <strong style={{ color: "var(--ink)" }}>基因诊断：</strong>
                    {profile.diagnosisReasons[0]}
                  </div>
                </div>

                {/* 底部操作区 */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    marginTop: "auto",
                    paddingTop: 2,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                    {formatRelativeTime(item.published_at || item.fetched_at)}
                  </span>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn ${pinned ? "btn-teal" : ""}`}
                      style={{ padding: "5px 9px", fontSize: 12 }}
                      onClick={() => onTogglePin(item)}
                      title={pinned ? "移出选题篮" : "加入选题篮"}
                    >
                      {pinned ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}
                      {pinned ? "已收藏" : "选题篮"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "5px 9px", fontSize: 12 }}
                      onClick={() => handleDispatchPublish(entry)}
                    >
                      <Palette size={13} />
                      爆款海报
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: "5px 10px", fontSize: 12 }}
                      onClick={() => handleDispatchStudio(entry)}
                    >
                      <Sparkles size={13} />
                      按配方生产
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filtered.length > displayLimit && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            className="btn"
            onClick={() => setDisplayLimit((n) => n + 24)}
          >
            展开更多爆款候选（当前显示 {displayLimit} / {filtered.length}）
          </button>
        </div>
      )}
    </div>
  );
}
