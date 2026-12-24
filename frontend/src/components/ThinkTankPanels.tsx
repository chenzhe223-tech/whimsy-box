import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  Globe,
  Lightbulb,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  BENCHMARK_ACCOUNT_PRESETS,
  BENCHMARK_DOMAINS,
  getPresetFeedUrl,
  type BenchmarkAccountPreset,
} from "../data/benchmarkAccounts";
import { read as readOpsVault } from "../ops/vault";
import { fields as opsFields } from "../ops/model";
import type { CustomFeed, RawItem, TopicCluster } from "../types/api";
import {
  addPlaybookRules,
  buildAdvisorReportMarkdown,
  buildExternalAiProductionPrompt,
  deleteEvaluationRecord,
  deleteRetrospectiveRecord,
  evaluateCandidateTopic,
  generateTopicAdvisorBrief,
  runTopicRetrospective,
  savePlaybookRules,
  type AdvisorTopicIdea,
  type ExternalAiToolId,
  type PlaybookRule,
  type ProductionFormatId,
  type PublishedTopicMetricsInput,
  type ResonanceAnalysis,
  type RetrospectiveRecord,
  type ThinkTankAdvisorReport,
  type TopicEvaluationRecord,
} from "../utils/thinkTankEngine";
import { rankItemsByViralGoal, VIRAL_GOAL_ORDER_DEFAULT } from "../utils/viralEngine";
import type { StudioSeed } from "./StudioView";

function unicodeCharCount(str: string): number {
  return Array.from((str || "").trim()).length;
}

function mapFormatToStudioPreset(fmt: string): { formats: string[]; channels: string[] } {
  if (/小绿书|贴图|图文/.test(fmt)) {
    return { formats: ["公众号小绿书"], channels: ["微信", "小红书"] };
  }
  if (/短视频|分镜|视频/.test(fmt)) {
    return { formats: ["短视频"], channels: ["抖音", "视频号"] };
  }
  return { formats: ["微信公众号文章"], channels: ["微信"] };
}

// ==================== 1. 标杆账号矩阵一键导入弹窗 ====================

interface BenchmarkImportModalProps {
  open: boolean;
  existingFeeds: CustomFeed[];
  onClose: () => void;
  onImportPresets: (presets: BenchmarkAccountPreset[]) => Promise<void>;
}

export function BenchmarkImportModal({
  open,
  existingFeeds,
  onClose,
  onImportPresets,
}: BenchmarkImportModalProps) {
  const existingNames = useMemo(
    () => new Set(existingFeeds.map((f) => f.name.trim().toLowerCase())),
    [existingFeeds]
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () =>
      new Set(
        BENCHMARK_ACCOUNT_PRESETS.filter(
          (p) => p.tier === "phase1" && !existingNames.has(p.name.trim().toLowerCase())
        ).map((p) => p.id)
      )
  );
  const [tierFilter, setTierFilter] = useState<"all" | "phase1" | "recommended" | "global_rss">("all");
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const filteredPresets = BENCHMARK_ACCOUNT_PRESETS.filter((p) =>
    tierFilter === "all" ? true : p.tier === tierFilter
  );

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectByTier = (tier: "phase1" | "recommended" | "global_rss") => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of BENCHMARK_ACCOUNT_PRESETS) {
        if (p.tier === tier && !existingNames.has(p.name.trim().toLowerCase())) {
          next.add(p.id);
        }
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    const targets = BENCHMARK_ACCOUNT_PRESETS.filter(
      (p) => selectedIds.has(p.id) && !existingNames.has(p.name.trim().toLowerCase())
    );
    if (targets.length === 0) {
      onClose();
      return;
    }
    setImporting(true);
    try {
      await onImportPresets(targets);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  const pendingCount = BENCHMARK_ACCOUNT_PRESETS.filter(
    (p) => selectedIds.has(p.id) && !existingNames.has(p.name.trim().toLowerCase())
  ).length;

  const modal = (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel tt-import-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 880, width: "94vw", maxHeight: "88vh", display: "flex", flexDirection: "column" }}
      >
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>导入对标账号矩阵（选题智囊库）</h3>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ink-muted)" }}>
              内置首期 24 个附件标杆号 + 17 个精选中文扩展号 + 4 个海外一手 RSS，支持按需勾选一键订阅。
            </p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="tt-import-toolbar">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => selectByTier("phase1")}
            >
              全选首期 24 号
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => selectByTier("recommended")}
            >
              + 勾选 17 个推荐中文号
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => selectByTier("global_rss")}
            >
              + 勾选 4 个海外一手 RSS
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedIds(new Set())}
            >
              清空勾选
            </button>
          </div>

          <div style={{ display: "flex", gap: 4 }}>
            {(
              [
                { id: "all", label: "全部 (45)" },
                { id: "phase1", label: "首期必选 (24)" },
                { id: "recommended", label: "推荐扩展 (17)" },
                { id: "global_rss", label: "海外RSS (4)" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`studio-chip ${tierFilter === t.id ? "active" : ""}`}
                onClick={() => setTierFilter(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowY: "auto", padding: "12px 18px", flex: 1 }}>
          {BENCHMARK_DOMAINS.map((dom) => {
            const list = filteredPresets.filter((p) => p.domain === dom.id);
            if (list.length === 0) return null;
            return (
              <div key={dom.id} style={{ marginBottom: 16 }}>
                <div className="tt-domain-group-head">
                  <strong>{dom.label}</strong>
                  <span className={`pill ${dom.brandTrack === "A" ? "pill-platform" : ""}`}>
                    DAVYLAB 方案 {dom.brandTrack}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{dom.studyFocus}</span>
                </div>
                <div className="tt-preset-grid">
                  {list.map((p) => {
                    const already = existingNames.has(p.name.trim().toLowerCase());
                    const checked = already || selectedIds.has(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`tt-preset-card ${checked ? "selected" : ""} ${already ? "disabled" : ""}`}
                      >
                        <div className="tt-preset-card-top">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={already}
                            onChange={() => toggleOne(p.id)}
                          />
                          <strong style={{ fontSize: 13 }}>{p.name}</strong>
                          <span className="tt-tier-tag">
                            {already
                              ? "已订阅"
                              : p.tier === "phase1"
                                ? "首期"
                                : p.tier === "global_rss"
                                  ? "标准RSS"
                                  : "推荐"}
                          </span>
                        </div>
                        <div className="tt-preset-desc">{p.tagline}</div>
                        <div className="tt-preset-angles">
                          {p.signatureAngles.map((a) => (
                            <span key={a}>{a}</span>
                          ))}
                          {p.directRssUrl && <span className="tt-rss-ok">官方RSS直采</span>}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px", borderTop: "1px solid var(--border)" }}>
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            将新增 <strong>{pendingCount}</strong> 个对标账号（已自动跳过重复订阅）
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing || pendingCount === 0}
              onClick={() => void handleConfirm()}
            >
              {importing ? "正在批量导入..." : `确认导入 ${pendingCount} 个账号`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

// ==================== 2. AI 指导选题面板 ====================

interface AdvisorPanelProps {
  selectedDomain: string;
  onDomainChange: (dom: string) => void;
  l2Items: RawItem[];
  l1Items: RawItem[];
  trendClusters: TopicCluster[];
  resonance: ResonanceAnalysis;
  playbookRules: PlaybookRule[];
  latestReport: ThinkTankAdvisorReport | null;
  externalFocusSeed?: { text: string; ts: number } | null;
  onConsumeFocusSeed?: () => void;
  onReportGenerated: (r: ThinkTankAdvisorReport) => void;
  onSendToEvaluator: (title: string, angle: string, domain: string, format: string) => void;
  onDispatchToStudio: (seed: StudioSeed) => void;
  onOpenLlmSettings?: () => void;
}

const EXTERNAL_TOOL_OPTIONS: Array<{ id: ExternalAiToolId; label: string }> = [
  { id: "gemini", label: "Gemini 网页/App" },
  { id: "chatgpt", label: "ChatGPT" },
  { id: "antigravity", label: "Antigravity Agent" },
  { id: "davylab_studio", label: "DAVYLAB 0-Token 发文台" },
];

const PRODUCTION_FORMAT_OPTIONS: Array<{ id: ProductionFormatId; label: string }> = [
  { id: "wechat_article", label: "公众号深度文章" },
  { id: "wechat_sticker", label: "微信小绿书 (3:4贴图)" },
  { id: "short_video", label: "短视频分镜" },
];

function inferFormatId(recommendedFormat: string): ProductionFormatId {
  if (/贴图|小绿书/i.test(recommendedFormat)) return "wechat_sticker";
  if (/视频|分镜/i.test(recommendedFormat)) return "short_video";
  return "wechat_article";
}

export function AdvisorPanel({
  selectedDomain,
  onDomainChange,
  l2Items,
  l1Items,
  trendClusters,
  resonance,
  playbookRules,
  latestReport,
  externalFocusSeed,
  onConsumeFocusSeed,
  onReportGenerated,
  onSendToEvaluator,
  onDispatchToStudio,
  onOpenLlmSettings,
}: AdvisorPanelProps) {
  const [focusNote, setFocusNote] = useState("");
  const [useDeepThinking, setUseDeepThinking] = useState(true);
  const [enableSearchGrounding, setEnableSearchGrounding] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [promptModalState, setPromptModalState] = useState<{
    idea?: AdvisorTopicIdea;
    tool: ExternalAiToolId;
    format: ProductionFormatId;
  } | null>(null);

  useEffect(() => {
    if (externalFocusSeed?.text) {
      setFocusNote(externalFocusSeed.text);
      onConsumeFocusSeed?.();
    }
  }, [externalFocusSeed, onConsumeFocusSeed]);

  const activeRuleCount = playbookRules.filter((r) => r.enabled).length;
  const viralCandidateCount = useMemo(
    () => Math.min(10, rankItemsByViralGoal(l1Items, "composite", VIRAL_GOAL_ORDER_DEFAULT).length),
    [l1Items]
  );

  const generatedPromptText = useMemo(() => {
    if (!latestReport || !promptModalState) return "";
    return buildExternalAiProductionPrompt({
      report: latestReport,
      idea: promptModalState.idea,
      targetTool: promptModalState.tool,
      format: promptModalState.format,
    });
  }, [latestReport, promptModalState]);

  const copyTextWithBadge = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      setError("剪贴板复制失败，请手动选中文本框内容复制。");
    }
  };

  const handleDownloadBrief = () => {
    if (!latestReport) return;
    const md = buildAdvisorReportMarkdown(latestReport);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MERIDIAN_智囊团研判简报_${latestReport.domain}_${new Date(latestReport.generatedAt).toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const report = await generateTopicAdvisorBrief({
        domain: selectedDomain,
        l2Items,
        l1Items,
        trendClusters,
        focusNote,
        playbookRules,
        resonance,
        useDeepThinking,
        enableSearchGrounding,
      });
      onReportGenerated(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tt-panel-stack">
      {/* 零成本共振 & 蓝海空窗探测条 */}
      <div className="tt-card">
        <div className="tt-card-head">
          <TrendingUp size={15} />
          <strong>跨号共振 &amp; L1 蓝海空窗（零 AI 消耗实时扫描）</strong>
          <span className="pill">已扫描 {resonance.scannedL2Count} 篇标杆样本</span>
        </div>

        <div className="tt-signal-grid">
          <div className="tt-signal-box">
            <div className="tt-signal-title">🔥 多号共振焦点（≥2个对标号同写）</div>
            {resonance.convergences.length === 0 ? (
              <p className="tt-muted-note">
                暂未检测到多号同词共振。建议先点击左侧「刷新对标内容」拉取各号近期文章。
              </p>
            ) : (
              <div className="tt-chip-wrap">
                {resonance.convergences.slice(0, 6).map((c) => (
                  <button
                    key={c.keyword}
                    type="button"
                    className="tt-signal-chip"
                    title={c.samples.map((s) => `[${s.author}] ${s.title}`).join("\n")}
                    onClick={() =>
                      setFocusNote(`围绕多号共振主题「${c.keyword}」（${c.accounts.join("、")}均在写）寻找差异化切口`)
                    }
                  >
                    <strong>{c.keyword}</strong>
                    <span>{c.accounts.length}号共振</span>
                    {c.l1Matched && <em className="tt-hot-tag">L1同步爆</em>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="tt-signal-box">
            <div className="tt-signal-title">💎 L1 蓝海空窗（热榜已起势、对标号未覆盖）</div>
            {resonance.blueOceans.length === 0 ? (
              <p className="tt-muted-note">当前未发现明显蓝海空窗，可先刷新首页 L1 情报雷达。</p>
            ) : (
              <div className="tt-chip-wrap">
                {resonance.blueOceans.slice(0, 5).map((b) => (
                  <button
                    key={b.itemHash}
                    type="button"
                    className="tt-signal-chip blue"
                    onClick={() => onSendToEvaluator(b.title, b.reason, selectedDomain === "全部领域" ? "财经商业" : selectedDomain, "公众号长文")}
                    title="点击直接送入「AI 评价选题」做评审"
                  >
                    <strong>{b.title.slice(0, 18)}{b.title.length > 18 ? "…" : ""}</strong>
                    <span>热度 {b.hotScore.toFixed(0)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 指导选题控制区（四源情报 + Gemini Neon 深思） */}
      <div className="tt-card">
        <div className="tt-card-head" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Lightbulb size={15} />
            <strong>Gemini Neon 深思研判（实时热点 × 爆款 × 五维趋势 2.0 × 对标矩阵）</strong>
          </span>
          <span className="pill">已注入 {activeRuleCount} 条复盘规则</span>
        </div>

        <div className="tt-source-pills">
          <span className="pill">🔥 实时热点 L1：{l1Items.length} 条</span>
          <span className="pill">⚡ 爆款高潜候选：{viralCandidateCount} 条</span>
          <span className="pill">📊 五维趋势 2.0：{trendClusters.length} 簇</span>
          <span className="pill">🧭 对标公众号样本：{l2Items.length} 篇</span>
        </div>

        <div className="tt-controls-row">
          <select
            className="select-ctrl"
            value={selectedDomain}
            onChange={(e) => onDomainChange(e.target.value)}
            style={{ width: 170 }}
          >
            <option value="全部领域">全部领域联合研判</option>
            {BENCHMARK_DOMAINS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}（方案{d.brandTrack}）
              </option>
            ))}
          </select>

          <input
            className="search-input"
            style={{ flex: 1, paddingLeft: 12, paddingRight: 12 }}
            placeholder="可选：补充今日侧重方向（例如：侧重高收藏 AI 工具实测、或海南封关数据拆解）"
            value={focusNote}
            onChange={(e) => setFocusNote(e.target.value)}
          />

          <button
            type="button"
            className="btn btn-primary"
            disabled={loading}
            onClick={() => void handleGenerate()}
          >
            <Sparkles size={14} />
            {loading ? "Gemini Neon 深思研判中..." : "生成深思研判简报"}
          </button>
        </div>

        <div className="tt-neon-options">
          <label className="tt-check-label">
            <input
              type="checkbox"
              checked={useDeepThinking}
              onChange={(e) => setUseDeepThinking(e.target.checked)}
            />
            <span>启用 Gemini 4 Neon 深度思考（Thinking High · 推荐）</span>
          </label>
          <label className="tt-check-label">
            <input
              type="checkbox"
              checked={enableSearchGrounding}
              onChange={(e) => setEnableSearchGrounding(e.target.checked)}
            />
            <Globe size={12.5} />
            <span>同步开启 Google 联网核证（核查最新官方口径）</span>
          </label>
        </div>

        {error && (
          <div className="banner banner-error" style={{ marginTop: 10 }}>
            <span>{error}</span>
            {onOpenLlmSettings && /AI 引擎|API Key/i.test(error) && (
              <button type="button" className="btn btn-sm" onClick={onOpenLlmSettings}>
                配置 AI 引擎
              </button>
            )}
          </div>
        )}
      </div>

      {/* 简报输出区 */}
      {latestReport && (
        <div className="tt-card">
          <div className="tt-card-head" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Sparkles size={15} />
              <strong>智囊团深思研判简报 · {latestReport.domain}</strong>
              <span className="pill pill-platform">{latestReport.modelUsed}</span>
              <span className="pill">约 ${latestReport.estimatedUsd.toFixed(4)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void copyTextWithBadge("brief_md", buildAdvisorReportMarkdown(latestReport))
                }
              >
                {copiedKey === "brief_md" ? <Check size={13} /> : <Copy size={13} />}
                {copiedKey === "brief_md" ? "已复制简报" : "复制完整简报 (.md)"}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleDownloadBrief}>
                <Download size={13} />
                下载简报
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  setPromptModalState({
                    idea: latestReport.recommendations[0],
                    tool: "gemini",
                    format: inferFormatId(latestReport.recommendations[0]?.recommendedFormat || ""),
                  })
                }
              >
                <Sparkles size={13} />
                生成 AI 生产指令
              </button>
            </div>
          </div>

          {latestReport.fallbackNotice && (
            <div className="banner banner-info" style={{ marginTop: 8 }}>
              <span>{latestReport.fallbackNotice}</span>
            </div>
          )}

          {latestReport.executiveVerdict && (
            <div className="tt-verdict-box">
              <div className="tt-mini-label">总编深思研判结论</div>
              <p>{latestReport.executiveVerdict}</p>
            </div>
          )}

          <div className="tt-pulse-summary">{latestReport.marketPulse}</div>

          {latestReport.crossSignalInsights && latestReport.crossSignalInsights.length > 0 && (
            <div className="tt-patterns-box">
              <div className="tt-mini-label">四源交叉验证发现（热点 × 爆款 × 五维趋势 2.0 × 对标矩阵）</div>
              <ul>
                {latestReport.crossSignalInsights.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {latestReport.benchmarkPatterns.length > 0 && (
            <div className="tt-patterns-box">
              <div className="tt-mini-label">对标账号近期高频打法</div>
              <ul>
                {latestReport.benchmarkPatterns.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {latestReport.citations && latestReport.citations.length > 0 && (
            <div className="tt-facts-strip" style={{ marginTop: 8 }}>
              <span className="tt-mini-label">联网核证来源：</span>
              {latestReport.citations.slice(0, 6).map((c, i) => (
                <a
                  key={i}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pill"
                >
                  🔗 {c.title.slice(0, 26)}
                </a>
              ))}
            </div>
          )}

          {/* 外部 AI 生产指令生成面板 */}
          {promptModalState && (
            <div className="tt-prompt-box">
              <div className="tt-card-head" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <strong>
                  🤖 AI 生产指令生成器
                  {promptModalState.idea ? ` · ${promptModalState.idea.title.slice(0, 28)}` : ""}
                </strong>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setPromptModalState(null)}
                  aria-label="收起指令面板"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="tt-prompt-controls">
                <div className="tt-chip-wrap">
                  {EXTERNAL_TOOL_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`studio-chip ${promptModalState.tool === t.id ? "active" : ""}`}
                      onClick={() => setPromptModalState({ ...promptModalState, tool: t.id })}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="tt-chip-wrap">
                  {PRODUCTION_FORMAT_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`studio-chip ${promptModalState.format === f.id ? "active" : ""}`}
                      onClick={() => setPromptModalState({ ...promptModalState, format: f.id })}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                className="tt-textarea tt-prompt-textarea"
                rows={10}
                readOnly
                value={generatedPromptText}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                  已自动注入 DAVYLAB 方案分流、五高爆款机制、必查事实锚点与成品格式协议，复制即可直接粘贴给目标 AI 工具。
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void copyTextWithBadge("ext_prompt", generatedPromptText)}
                >
                  {copiedKey === "ext_prompt" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "ext_prompt" ? "已复制生产指令" : "一键复制 AI 生产指令"}
                </button>
              </div>
            </div>
          )}

          <div className="tt-idea-list">
            {latestReport.recommendations.map((idea, idx) => (
              <article key={idx} className="tt-idea-card">
                <div className="tt-idea-head">
                  <span className={`tt-prio-badge prio-${idea.priority.toLowerCase()}`}>
                    {idea.priority} 级推荐
                  </span>
                  <span className="pill pill-platform">DAVYLAB 方案 {idea.brandTrack}</span>
                  <span className="pill">{idea.domain}</span>
                  <span className="pill">{idea.recommendedFormat}</span>
                </div>

                <h4 className="tt-idea-title">{idea.title}</h4>
                <p className="tt-idea-why"><strong>为何现在做：</strong>{idea.whyNow}</p>

                <div className="tt-compare-grid">
                  <div className="tt-compare-col">
                    <div className="tt-mini-label">对标大号已用切口（避免撞车）</div>
                    <ul>
                      {idea.benchmarkAnglesUsed.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="tt-compare-col highlight">
                    <div className="tt-mini-label">DAVYLAB 差异化切口</div>
                    <p>{idea.differentiatedAngle}</p>
                  </div>
                </div>

                {idea.growthStrategy && (
                  <div className="tt-growth-strategy">
                    <strong>五高爆款打法（藏/赞/流/转/共鸣）：</strong>
                    <span>{idea.growthStrategy}</span>
                  </div>
                )}

                {idea.titleCandidates.length > 0 && (
                  <div className="tt-titles-box">
                    <div className="tt-mini-label">3 组候选主标题（微信/小绿书 ≤20 字校核）</div>
                    <div className="tt-title-rows">
                      {idea.titleCandidates.map((tc, i) => {
                        const len = unicodeCharCount(tc.headline);
                        const over = len > 20;
                        return (
                          <div key={i} className="tt-title-row">
                            <span className="tt-dir-tag">{tc.direction}</span>
                            <span className="tt-headline-text">{tc.headline}</span>
                            <span className={`tt-char-count ${over ? "over" : "ok"}`}>
                              {len}/20字
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {idea.factAnchors.length > 0 && (
                  <div className="tt-facts-strip">
                    <span className="tt-mini-label">动笔前必查事实锚点：</span>
                    {idea.factAnchors.map((f, i) => (
                      <span key={i} className="pill">🔎 {f}</span>
                    ))}
                  </div>
                )}

                <div className="tt-idea-footer">
                  <div className="tt-viral-mini">
                    <span>★ 收藏 {idea.viralPotential.save}</span>
                    <span>♥ 点赞 {idea.viralPotential.like}</span>
                    <span>⚡ 流量 {idea.viralPotential.reach}</span>
                    <span>↗ 转发 {idea.viralPotential.share}</span>
                    <span>◎ 共鸣 {idea.viralPotential.empathy ?? 80}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setPromptModalState({
                          idea,
                          tool: "gemini",
                          format: inferFormatId(idea.recommendedFormat),
                        })
                      }
                    >
                      <Copy size={13} />
                      生成生产指令
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onSendToEvaluator(
                          idea.titleCandidates[0]?.headline || idea.title,
                          idea.differentiatedAngle,
                          idea.domain,
                          idea.recommendedFormat
                        )
                      }
                    >
                      <ClipboardCheck size={13} />
                      送入评价器细评
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        const preset = mapFormatToStudioPreset(idea.recommendedFormat);
                        onDispatchToStudio({
                          clusterId: null,
                          topicTitle: idea.titleCandidates[0]?.headline || idea.title,
                          presetFormats: preset.formats,
                          presetChannels: preset.channels,
                          presetCustomInstruction: [
                            `【选题智囊团指令 · DAVYLAB 方案${idea.brandTrack}】`,
                            `差异化切口：${idea.differentiatedAngle}`,
                            idea.growthStrategy ? `五高爆款打法：${idea.growthStrategy}` : "",
                            `规避同质化（对标号已用）：${idea.benchmarkAnglesUsed.join("；")}`,
                            `必须优先查证并呈现的事实锚点：${idea.factAnchors.join("；")}`,
                          ]
                            .filter(Boolean)
                            .join("\n"),
                        });
                      }}
                    >
                      <Send size={13} />
                      一键派发创作台
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== 3. AI 评价选题面板 ====================

interface EvaluatorPanelProps {
  initialDraft: { title: string; angle: string; domain: string; format: string } | null;
  l2Items: RawItem[];
  l1Items: RawItem[];
  playbookRules: PlaybookRule[];
  history: TopicEvaluationRecord[];
  onHistoryChange: (list: TopicEvaluationRecord[]) => void;
  onDispatchToStudio: (seed: StudioSeed) => void;
  onOpenLlmSettings?: () => void;
}

export function EvaluatorPanel({
  initialDraft,
  l2Items,
  l1Items,
  playbookRules,
  history,
  onHistoryChange,
  onDispatchToStudio,
  onOpenLlmSettings,
}: EvaluatorPanelProps) {
  const [title, setTitle] = useState(initialDraft?.title || "");
  const [angle, setAngle] = useState(initialDraft?.angle || "");
  const [domain, setDomain] = useState(initialDraft?.domain || "AI前沿");
  const [targetFormat, setTargetFormat] = useState(initialDraft?.format || "公众号长文");
  const [selectedId, setSelectedId] = useState<string | null>(history[0]?.id || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync external draft when user sends an idea from Advisor / L2 feed
  const draftKey = initialDraft ? `${initialDraft.title}|${initialDraft.angle}` : "";
  const [lastDraftKey, setLastDraftKey] = useState(draftKey);
  if (draftKey && draftKey !== lastDraftKey) {
    setLastDraftKey(draftKey);
    setTitle(initialDraft?.title || "");
    setAngle(initialDraft?.angle || "");
    if (initialDraft?.domain && initialDraft.domain !== "全部领域") setDomain(initialDraft.domain);
    if (initialDraft?.format) setTargetFormat(initialDraft.format);
  }

  const activeRecord = useMemo(
    () => history.find((h) => h.id === selectedId) || history[0] || null,
    [history, selectedId]
  );

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const rec = await evaluateCandidateTopic({
        candidateTitle: title,
        candidateAngle: angle,
        domain,
        targetFormat,
        l2Items,
        l1Items,
        playbookRules,
      });
      const next = [rec, ...history.filter((h) => h.id !== rec.id)].slice(0, 30);
      onHistoryChange(next);
      setSelectedId(rec.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const verdictMeta = (v: TopicEvaluationRecord["verdict"]) => {
    if (v === "go") return { label: "🟢 建议立项 (GO)", cls: "verdict-go" };
    if (v === "drop") return { label: "🔴 建议放弃 (DROP)", cls: "verdict-drop" };
    return { label: "🟡 换切口可做 (PIVOT)", cls: "verdict-pivot" };
  };

  return (
    <div className="tt-panel-stack">
      <div className="tt-card">
        <div className="tt-card-head">
          <Target size={15} />
          <strong>AI 选题评审会（对照同赛道标杆 + 个人规则库 6 维把关）</strong>
        </div>

        <form onSubmit={handleEvaluate} className="tt-form-grid">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 160px 170px", gap: 8 }}>
            <input
              className="search-input"
              style={{ paddingLeft: 12, paddingRight: 12 }}
              placeholder="输入你的备选选题标题或核心想法（如：海南封关一年真实账单与机会）"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <select className="select-ctrl" value={domain} onChange={(e) => setDomain(e.target.value)}>
              {BENCHMARK_DOMAINS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <select className="select-ctrl" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
              <option value="公众号长文">公众号长文</option>
              <option value="公众号小绿书(3:4贴图)">公众号小绿书(3:4贴图)</option>
              <option value="短视频分镜">短视频分镜</option>
              <option value="小红书图文">小红书图文</option>
            </select>
          </div>
          <textarea
            className="tt-textarea"
            rows={2}
            placeholder="补充你计划的切入角度、手里已有的数据/案例或困惑（留空也可由评审会直接诊断）"
            value={angle}
            onChange={(e) => setAngle(e.target.value)}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              自动比对 {l2Items.length} 篇标杆文章样本 + {playbookRules.filter((r) => r.enabled).length} 条个人复盘规则
            </span>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <ClipboardCheck size={14} />
              {loading ? "总编评审中..." : "开始 6 维评审"}
            </button>
          </div>
        </form>

        {error && (
          <div className="banner banner-error" style={{ marginTop: 10 }}>
            <span>{error}</span>
            {onOpenLlmSettings && /AI 引擎|API Key/i.test(error) && (
              <button type="button" className="btn btn-sm" onClick={onOpenLlmSettings}>
                配置 AI 引擎
              </button>
            )}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="tt-history-strip">
          <span className="tt-mini-label">历史评审记录：</span>
          {history.slice(0, 8).map((h) => (
            <button
              key={h.id}
              type="button"
              className={`studio-chip ${activeRecord?.id === h.id ? "active" : ""}`}
              onClick={() => setSelectedId(h.id)}
            >
              {h.overallScore}分 · {h.candidateTitle.slice(0, 14)}
              {h.candidateTitle.length > 14 ? "…" : ""}
            </button>
          ))}
        </div>
      )}

      {activeRecord && (
        <div className="tt-card">
          <div className={`tt-verdict-banner ${verdictMeta(activeRecord.verdict).cls}`}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong>{verdictMeta(activeRecord.verdict).label}</strong>
                <span className="pill">DAVYLAB 方案 {activeRecord.brandTrack}</span>
                <span className="pill">{activeRecord.domain} · {activeRecord.targetFormat}</span>
                <span className="pill">{activeRecord.modelUsed}</span>
              </div>
              <h3 style={{ margin: "6px 0 4px", fontSize: 16 }}>{activeRecord.candidateTitle}</h3>
              <p style={{ margin: 0, fontSize: 13 }}>{activeRecord.verdictSummary}</p>
            </div>
            <div className="tt-score-circle">
              <strong>{activeRecord.overallScore}</strong>
              <span>综合分</span>
            </div>
          </div>

          {activeRecord.fallbackNotice && (
            <div className="banner banner-info" style={{ marginTop: 8 }}>
              <span>{activeRecord.fallbackNotice}</span>
            </div>
          )}

          {/* 6 维量化打分 */}
          <div className="tt-dims-grid">
            {activeRecord.dimensions.map((d) => (
              <div key={d.key} className="tt-dim-card">
                <div className="tt-dim-top">
                  <span>{d.label}</span>
                  <strong>{d.score}</strong>
                </div>
                <div className="tt-dim-bar">
                  <div style={{ width: `${d.score}%` }} />
                </div>
                <p>{d.comment}</p>
              </div>
            ))}
          </div>

          <div className="tt-compare-grid" style={{ marginTop: 12 }}>
            <div className="tt-compare-col">
              <div className="tt-mini-label">同赛道标杆号对照</div>
              <p>{activeRecord.benchmarkComparison}</p>
            </div>
            <div className="tt-compare-col warn">
              <div className="tt-mini-label">
                <AlertTriangle size={12} style={{ verticalAlign: -2 }} /> 潜在踩坑与风险
              </div>
              <ul>
                {activeRecord.risks.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>

          {activeRecord.appliedPlaybookNotes.length > 0 && (
            <div className="tt-facts-strip" style={{ marginTop: 10 }}>
              <span className="tt-mini-label">命中个人规则库：</span>
              {activeRecord.appliedPlaybookNotes.map((n, i) => (
                <span key={i} className="pill">📌 {n}</span>
              ))}
            </div>
          )}

          {activeRecord.mustVerifyFacts.length > 0 && (
            <div className="tt-facts-strip" style={{ marginTop: 10 }}>
              <span className="tt-mini-label">动笔前必查事实：</span>
              {activeRecord.mustVerifyFacts.map((f, i) => (
                <span key={i} className="pill">🔎 {f}</span>
              ))}
            </div>
          )}

          {activeRecord.rewriteProposals.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="tt-mini-label">3 套改题 / 切口升级方案（点击直接送入创作台）</div>
              <div className="tt-rewrite-list">
                {activeRecord.rewriteProposals.map((p, i) => {
                  const len = unicodeCharCount(p.headline);
                  return (
                    <div key={i} className="tt-rewrite-card">
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span className="tt-dir-tag">{p.direction}</span>
                          <strong style={{ fontSize: 13.5 }}>{p.headline}</strong>
                          <span className={`tt-char-count ${len > 20 ? "over" : "ok"}`}>
                            {len}/20字
                          </span>
                        </div>
                        <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--ink-muted)" }}>
                          {p.angle}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          const preset = mapFormatToStudioPreset(activeRecord.targetFormat);
                          onDispatchToStudio({
                            clusterId: null,
                            topicTitle: p.headline,
                            presetFormats: preset.formats,
                            presetChannels: preset.channels,
                            presetCustomInstruction: [
                              `【选题评审会定稿 · DAVYLAB 方案${activeRecord.brandTrack}】`,
                              `审定切口（${p.direction}）：${p.angle}`,
                              `风险规避：${activeRecord.risks.join("；")}`,
                              `动笔前必查事实：${activeRecord.mustVerifyFacts.join("；")}`,
                            ].join("\n"),
                          });
                        }}
                      >
                        <Send size={12.5} />
                        采用并进创作台
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const next = deleteEvaluationRecord(activeRecord.id);
                onHistoryChange(next);
                setSelectedId(next[0]?.id || null);
              }}
            >
              <Trash2 size={12.5} />
              删除此评审记录
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== 4. AI 复盘选题 + 个人规则库面板 ====================

interface RetrospectivePanelProps {
  l2Items: RawItem[];
  playbookRules: PlaybookRule[];
  onPlaybookChange: (rules: PlaybookRule[]) => void;
  history: RetrospectiveRecord[];
  onHistoryChange: (list: RetrospectiveRecord[]) => void;
  onOpenLlmSettings?: () => void;
}

export function RetrospectivePanel({
  l2Items,
  playbookRules,
  onPlaybookChange,
  history,
  onHistoryChange,
  onOpenLlmSettings,
}: RetrospectivePanelProps) {
  const [form, setForm] = useState<PublishedTopicMetricsInput>({
    title: "",
    domain: "AI前沿",
    format: "公众号文章",
    publishedDate: new Date().toISOString().slice(0, 10),
    url: "",
    reads: 1200,
    shares: 35,
    saves: 48,
    likes: 40,
    newFollowers: 18,
    selfNotes: "",
  });
  const [opsRows, setOpsRows] = useState<Array<{ label: string; payload: PublishedTopicMetricsInput }>>([]);
  const [opsHint, setOpsHint] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(history[0]?.id || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Manual rule form
  const [newRuleType, setNewRuleType] = useState<"do" | "dont">("do");
  const [newRuleDomain, setNewRuleDomain] = useState("全领域");
  const [newRuleText, setNewRuleText] = useState("");

  const activeRecord = useMemo(
    () => history.find((h) => h.id === selectedId) || history[0] || null,
    [history, selectedId]
  );

  const handleLoadFromOps = async () => {
    try {
      const vault = await readOpsVault();
      const idxOf = (name: string) => opsFields.indexOf(name);
      const mapped = (vault.rows || [])
        .filter((r) => Boolean(r.title))
        .slice(0, 25)
        .map((r) => {
          const val = (name: string) => {
            const idx = idxOf(name);
            return idx >= 0 ? Number(r.v?.[idx] || 0) : 0;
          };
          const domainMap: Record<string, string> = {
            "AI 效率": "AI前沿",
            消费科技: "科技应用",
            财经商业: "财经商业",
            职场采购: "消费研究",
            旅行航空: "知识科普",
            公共议题: "社会观察",
          };
          return {
            label: `[${r.date || "近期"}] ${r.title.slice(0, 22)} (阅读 ${val("阅读量")})`,
            payload: {
              title: r.title,
              domain: domainMap[r.topic] || "财经商业",
              format: r.type || "公众号文章",
              publishedDate: r.date || new Date().toISOString().slice(0, 10),
              url: r.url || "",
              reads: val("阅读量"),
              shares: val("分享"),
              saves: val("收藏"),
              likes: val("点赞"),
              newFollowers: val("新增关注"),
              selfNotes: r.series ? `所属系列：${r.series}` : "",
            },
          };
        });
      setOpsRows(mapped);
      setOpsHint(
        mapped.length > 0
          ? `已从经营台账同步 ${mapped.length} 条已发布作品，点击下方下拉框即可一键填充复盘数据。`
          : "经营台账暂无已发布记录，请直接手动填入发布数据进行复盘。"
      );
    } catch {
      setOpsHint("读取本地经营台账失败，可直接手动填写下方数据。");
    }
  };

  const handleRunRetro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    try {
      const rec = await runTopicRetrospective({
        input: form,
        l2Items,
        playbookRules,
      });
      const next = [rec, ...history.filter((h) => h.id !== rec.id)].slice(0, 30);
      onHistoryChange(next);
      setSelectedId(rec.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveExtractedRules = (rec: RetrospectiveRecord) => {
    const updated = addPlaybookRules(rec.extractedRules);
    onPlaybookChange(updated);
    setSavedNotice(`已沉淀 ${rec.extractedRules.length} 条复盘规则至个人选题规则库，后续「指导选题」与「评价选题」将自动应用！`);
  };

  const handleAddManualRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleText.trim()) return;
    const updated = addPlaybookRules([
      { type: newRuleType, domain: newRuleDomain, rule: newRuleText.trim(), evidence: "手动沉淀" },
    ]);
    onPlaybookChange(updated);
    setNewRuleText("");
  };

  const tierBadge = (t: RetrospectiveRecord["performanceTier"]) => {
    if (t === "hit") return { label: "🔥 爆款超预期", cls: "verdict-go" };
    if (t === "solid") return { label: "✅ 稳健达标", cls: "verdict-pivot" };
    return { label: "⚠️ 低于预期", cls: "verdict-drop" };
  };

  return (
    <div className="tt-panel-stack">
      <div className="tt-card">
        <div className="tt-card-head" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <BookOpenCheck size={15} />
            <strong>AI 对照式复盘（真实转化率 × 同赛道标杆对比 → 反哺选题规则）</strong>
          </span>
          <button type="button" className="btn btn-sm" onClick={() => void handleLoadFromOps()}>
            <Database size={13} />
            从经营台账同步已发布作品
          </button>
        </div>

        {opsHint && (
          <div style={{ fontSize: 12, color: "var(--teal)", marginTop: 6 }}>{opsHint}</div>
        )}
        {opsRows.length > 0 && (
          <select
            className="select-ctrl"
            style={{ marginTop: 8, width: "100%" }}
            defaultValue=""
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (Number.isFinite(idx) && opsRows[idx]) {
                setForm(opsRows[idx].payload);
              }
            }}
          >
            <option value="" disabled>
              选择一条经营台账中的已发布作品以填充复盘表单...
            </option>
            {opsRows.map((row, i) => (
              <option key={i} value={i}>
                {row.label}
              </option>
            ))}
          </select>
        )}

        <form onSubmit={handleRunRetro} className="tt-form-grid" style={{ marginTop: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px 130px", gap: 8 }}>
            <input
              className="search-input"
              style={{ paddingLeft: 10, paddingRight: 10 }}
              placeholder="已发布作品标题"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <select
              className="select-ctrl"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
            >
              {BENCHMARK_DOMAINS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <select
              className="select-ctrl"
              value={form.format}
              onChange={(e) => setForm({ ...form, format: e.target.value })}
            >
              <option value="公众号文章">公众号文章</option>
              <option value="公众号贴图/小绿书">公众号贴图/小绿书</option>
              <option value="短视频">短视频</option>
              <option value="小红书图文">小红书图文</option>
            </select>
            <input
              type="date"
              className="search-input"
              style={{ paddingLeft: 8, paddingRight: 8 }}
              value={form.publishedDate}
              onChange={(e) => setForm({ ...form, publishedDate: e.target.value })}
            />
          </div>

          <div className="tt-metrics-input-row">
            <label>
              <span>阅读量</span>
              <input
                type="number"
                min={0}
                value={form.reads}
                onChange={(e) => setForm({ ...form, reads: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>转发/分享</span>
              <input
                type="number"
                min={0}
                value={form.shares}
                onChange={(e) => setForm({ ...form, shares: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>收藏</span>
              <input
                type="number"
                min={0}
                value={form.saves}
                onChange={(e) => setForm({ ...form, saves: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>点赞</span>
              <input
                type="number"
                min={0}
                value={form.likes}
                onChange={(e) => setForm({ ...form, likes: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>新增关注</span>
              <input
                type="number"
                min={0}
                value={form.newFollowers}
                onChange={(e) => setForm({ ...form, newFollowers: Number(e.target.value) })}
              />
            </label>
          </div>

          <textarea
            className="tt-textarea"
            rows={2}
            placeholder="补充复盘背景（例如：发布时间、封面样式、当时切入点、评论区主要反馈等）"
            value={form.selfNotes || ""}
            onChange={(e) => setForm({ ...form, selfNotes: e.target.value })}
          />

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <Sparkles size={14} />
              {loading ? "AI 深度复盘中..." : "生成对照复盘并提炼规则"}
            </button>
          </div>
        </form>

        {error && (
          <div className="banner banner-error" style={{ marginTop: 10 }}>
            <span>{error}</span>
            {onOpenLlmSettings && /AI 引擎|API Key/i.test(error) && (
              <button type="button" className="btn btn-sm" onClick={onOpenLlmSettings}>
                配置 AI 引擎
              </button>
            )}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="tt-history-strip">
          <span className="tt-mini-label">历史复盘：</span>
          {history.slice(0, 8).map((h) => (
            <button
              key={h.id}
              type="button"
              className={`studio-chip ${activeRecord?.id === h.id ? "active" : ""}`}
              onClick={() => setSelectedId(h.id)}
            >
              {h.input.title.slice(0, 14)}
              {h.input.title.length > 14 ? "…" : ""} · 读{h.input.reads}
            </button>
          ))}
        </div>
      )}

      {activeRecord && (
        <div className="tt-card">
          <div className={`tt-verdict-banner ${tierBadge(activeRecord.performanceTier).cls}`}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong>{tierBadge(activeRecord.performanceTier).label}</strong>
                <span className="pill">{activeRecord.input.domain} · {activeRecord.input.format}</span>
                <span className="pill">{activeRecord.modelUsed}</span>
              </div>
              <h3 style={{ margin: "6px 0 4px", fontSize: 16 }}>{activeRecord.input.title}</h3>
              <p style={{ margin: 0, fontSize: 13 }}>{activeRecord.diagnosisSummary}</p>
            </div>
            <div className="tt-ratios-box">
              <span>分享率 <strong>{activeRecord.ratios.shareRatePct}%</strong></span>
              <span>收藏率 <strong>{activeRecord.ratios.saveRatePct}%</strong></span>
              <span>点赞率 <strong>{activeRecord.ratios.likeRatePct}%</strong></span>
              <span>涨粉率 <strong>{activeRecord.ratios.followerRatePct}%</strong></span>
            </div>
          </div>

          <div className="tt-compare-grid" style={{ marginTop: 12 }}>
            <div className="tt-compare-col highlight">
              <div className="tt-mini-label">做对了什么（可复用优势）</div>
              <ul>
                {activeRecord.whatWorked.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
            <div className="tt-compare-col warn">
              <div className="tt-mini-label">核心短板（掉量原因）</div>
              <ul>
                {activeRecord.whatMissed.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="tt-compare-col" style={{ marginTop: 10 }}>
            <div className="tt-mini-label">与同赛道标杆号差距分析</div>
            <p>{activeRecord.benchmarkGapAnalysis}</p>
          </div>

          {activeRecord.nextTimeActions.length > 0 && (
            <div className="tt-compare-col" style={{ marginTop: 10 }}>
              <div className="tt-mini-label">下次同领域执行动作</div>
              <ul>
                {activeRecord.nextTimeActions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {activeRecord.extractedRules.length > 0 && (
            <div className="tt-extracted-rules">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ fontSize: 13 }}>本次提炼的候选「个人选题规则」</strong>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handleSaveExtractedRules(activeRecord)}
                >
                  <Check size={13} />
                  一键沉淀进规则库（反哺后续选题）
                </button>
              </div>
              {savedNotice && (
                <div className="banner banner-info" style={{ marginTop: 8 }}>
                  <span>{savedNotice}</span>
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {activeRecord.extractedRules.map((r, i) => (
                  <div key={i} className={`tt-rule-preview ${r.type}`}>
                    <span className="pill">{r.type === "do" ? "✅ 有效经验" : "❌ 避坑红线"}</span>
                    <span className="pill">{r.domain}</span>
                    <span>{r.rule}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const next = deleteRetrospectiveRecord(activeRecord.id);
                onHistoryChange(next);
                setSelectedId(next[0]?.id || null);
              }}
            >
              <Trash2 size={12.5} />
              删除此复盘记录
            </button>
          </div>
        </div>
      )}

      {/* 个人选题规则库（持续进化飞轮核心） */}
      <div className="tt-card">
        <div className="tt-card-head">
          <CheckCircle2 size={15} />
          <strong>个人选题规则库 (Playbook · 共 {playbookRules.length} 条，生效中 {playbookRules.filter((r) => r.enabled).length} 条)</strong>
        </div>
        <p style={{ fontSize: 12, color: "var(--ink-muted)", margin: "4px 0 10px" }}>
          已启用的规则会在每次「AI 指导选题」与「AI 评价选题」时自动注入总编 Prompt，实现越用越懂你的闭环进化。
        </p>

        <form onSubmit={handleAddManualRule} style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          <select
            className="select-ctrl"
            style={{ width: 120 }}
            value={newRuleType}
            onChange={(e) => setNewRuleType(e.target.value as "do" | "dont")}
          >
            <option value="do">✅ 有效经验</option>
            <option value="dont">❌ 避坑红线</option>
          </select>
          <select
            className="select-ctrl"
            style={{ width: 130 }}
            value={newRuleDomain}
            onChange={(e) => setNewRuleDomain(e.target.value)}
          >
            <option value="全领域">全领域</option>
            {BENCHMARK_DOMAINS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <input
            className="search-input"
            style={{ flex: 1, minWidth: 220, paddingLeft: 10, paddingRight: 10 }}
            placeholder="手动补充一条选题硬规则（例：政策成绩单类选题必须首屏摆出 3 组核心数据）"
            value={newRuleText}
            onChange={(e) => setNewRuleText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm btn-primary">
            <Plus size={13} />
            添加规则
          </button>
        </form>

        {playbookRules.length === 0 ? (
          <div className="tt-muted-note">
            暂无沉淀规则。完成一次复盘点击「沉淀进规则库」，或在上方手动录入你的创作经验即可激活闭环反哺。
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {playbookRules.map((rule) => (
              <div
                key={rule.id}
                className={`tt-playbook-row ${rule.type} ${rule.enabled ? "" : "muted"}`}
              >
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={() => {
                    const next = playbookRules.map((r) =>
                      r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                    );
                    savePlaybookRules(next);
                    onPlaybookChange(next);
                  }}
                />
                <span className="pill">
                  {rule.type === "do" ? <Check size={11} /> : <ShieldAlert size={11} />}{" "}
                  {rule.type === "do" ? "有效经验" : "避坑红线"}
                </span>
                <span className="pill">{rule.domain}</span>
                <div style={{ flex: 1, fontSize: 12.5 }}>
                  <div>{rule.rule}</div>
                  {rule.evidence && (
                    <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>依据：{rule.evidence}</div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  title="删除规则"
                  onClick={() => {
                    const next = playbookRules.filter((r) => r.id !== rule.id);
                    savePlaybookRules(next);
                    onPlaybookChange(next);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export { getPresetFeedUrl };
