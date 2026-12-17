import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck2,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import type { TopicBrief } from "../types/api";
import {
  DEEPSEEK_MODEL_PRESETS,
  applyDeepSeekRevisions,
  buildDeepSeekCopyablePrompt,
  loadDeepSeekReviewConfig,
  parseDeepSeekReviewResponse,
  runDeepSeekStoryboardReview,
  saveDeepSeekReviewConfig,
  type DeepSeekReviewConfig,
  type DeepSeekReviewResult,
  type DeepSeekRevisedShot,
} from "../utils/deepseekReviewer";
import type { NarrativeStyleSelection } from "../utils/narrativeScriptEngine";
import {
  REVIEW_DIMENSION_META,
  inspectStoryboard,
  regenerateSingleShotLocally,
  type LocalRegenDirective,
  type ReviewDimensionId,
} from "../utils/storyboardInspector";
import {
  normalizeDirectorShotsTimeline,
  type DirectorShot,
  type VideoCastMode,
} from "../utils/videoStudioPromptBuilder";
import type { ViralGoalId } from "../utils/viralEngine";

interface StoryboardInspectorPanelProps {
  brief: TopicBrief;
  shots: DirectorShot[];
  isModified: boolean;
  castMode: VideoCastMode;
  narrativeStyle: NarrativeStyleSelection;
  viralPriority: ViralGoalId[];
  onChangeShots: (nextShots: DirectorShot[]) => void;
  onResetShots: () => void;
}

const DIMENSION_ORDER: ReviewDimensionId[] = [
  "fact_logic",
  "spoken_naturalness",
  "transition_flow",
];

const LOCAL_REGEN_ACTIONS: Array<{
  id: LocalRegenDirective;
  label: string;
  title: string;
}> = [
  { id: "more_spoken", label: "更口语去AI腔", title: "清除书面套话，改成真人自然口播" },
  { id: "tighten_pacing", label: "精简防截断", title: "压缩台词字数并匹配安全镜头秒数" },
  { id: "fix_visual_match", label: "声画贴题", title: "强化原题核心词与画面动作绑定" },
  { id: "smooth_transition", label: "顺滑衔接", title: "错开上镜景别并优化动作/语义过渡" },
];

export function StoryboardInspectorPanel({
  brief,
  shots,
  isModified,
  castMode,
  narrativeStyle,
  viralPriority,
  onChangeShots,
  onResetShots,
}: StoryboardInspectorPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeDimFilter, setActiveDimFilter] = useState<"all" | ReviewDimensionId>("all");
  const [expandedShotNos, setExpandedShotNos] = useState<number[]>([]);

  // DeepSeek review config & state
  const [dsConfig, setDsConfig] = useState<DeepSeekReviewConfig>(() =>
    loadDeepSeekReviewConfig()
  );
  const [showConfig, setShowConfig] = useState(false);
  const [savedCfgFlash, setSavedCfgFlash] = useState(false);
  const [userReviewNote, setUserReviewNote] = useState("");
  const [reviewingAll, setReviewingAll] = useState(false);
  const [reviewingShotNo, setReviewingShotNo] = useState<number | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [dsResult, setDsResult] = useState<DeepSeekReviewResult | null>(null);
  const [dismissedShotNos, setDismissedShotNos] = useState<number[]>([]);

  // Zero-Key prompt copy & paste JSON import
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [importError, setImportError] = useState("");

  const localReport = useMemo(
    () => inspectStoryboard(brief, shots, castMode),
    [brief, shots, castMode]
  );

  const mergedIssues = useMemo(() => {
    const list = [
      ...(dsResult?.issues || []),
      ...localReport.issues,
    ];
    if (activeDimFilter === "all") return list;
    return list.filter((it) => it.dimension === activeDimFilter);
  }, [dsResult, localReport.issues, activeDimFilter]);

  const revisedByShotNo = useMemo(() => {
    const map = new Map<number, DeepSeekRevisedShot>();
    if (!dsResult) return map;
    for (const r of dsResult.revised_shots) {
      if (!dismissedShotNos.includes(r.shotNo)) {
        map.set(r.shotNo, r);
      }
    }
    return map;
  }, [dsResult, dismissedShotNos]);

  const activeDiffCount = useMemo(() => {
    let count = 0;
    for (const rev of revisedByShotNo.values()) {
      if (rev.changedFields.length > 0) count += 1;
    }
    return count;
  }, [revisedByShotNo]);

  const toggleExpandShot = (shotNo: number) => {
    setExpandedShotNos((prev) =>
      prev.includes(shotNo) ? prev.filter((x) => x !== shotNo) : [...prev, shotNo]
    );
  };

  const handleSaveConfig = () => {
    saveDeepSeekReviewConfig(dsConfig);
    setSavedCfgFlash(true);
    setReviewError("");
    setTimeout(() => setSavedCfgFlash(false), 1800);
  };

  const updateShotAt = (index: number, updater: (sh: DirectorShot) => DirectorShot) => {
    const next = shots.map((sh, i) => (i === index ? updater(sh) : sh));
    onChangeShots(normalizeDirectorShotsTimeline(next));
  };

  const moveShot = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= shots.length) return;
    const next = [...shots];
    const [picked] = next.splice(index, 1);
    next.splice(target, 0, picked);
    onChangeShots(normalizeDirectorShotsTimeline(next));
  };

  const deleteShot = (index: number) => {
    if (shots.length <= 2) return;
    const next = shots.filter((_, i) => i !== index);
    onChangeShots(normalizeDirectorShotsTimeline(next));
  };

  const insertShotAfter = (index: number) => {
    const refShot = shots[index] || shots[shots.length - 1];
    const defaultSpeaker =
      castMode === "cinematic_narration"
        ? "旁白"
        : refShot?.dialogue?.[0]?.speaker || "主理人";
    const newShot: DirectorShot = {
      shotNo: index + 2,
      timeRange: "00:00–00:06",
      durationSec: 6,
      spokenChars: 0,
      estSpokenSec: 0,
      pacingBadge: "",
      archetypeId: refShot?.archetypeId,
      beat: "补充衔接镜",
      cameraZh: "中近景平视机位（自然承接上一镜视线）",
      cameraEn: "Medium close-up eye-level framing matching previous shot sightline",
      visualZh: "主理人略微停顿后补充关键事实细节，神态自然诚恳。",
      visualEn: "Speaker pauses naturally and leans slightly forward with sincere conversational expression",
      dialogue: [{ speaker: defaultSpeaker, tone: "自然口语", line: "这里还有个容易被忽略的细节。" }],
      sfxAndBgm: refShot?.sfxAndBgm || "轻柔背景节奏铺底，人声清晰优先",
      onScreenText: "关键细节补充",
      transition: "顺着情绪落点自然切入下一镜",
    };
    const next = [...shots];
    next.splice(index + 1, 0, newShot);
    onChangeShots(normalizeDirectorShotsTimeline(next));
  };

  const handleLocalRegen = (index: number, directive: LocalRegenDirective) => {
    const next = regenerateSingleShotLocally(brief, shots, index, directive);
    onChangeShots(next);
  };

  const triggerDeepSeekReview = async (focusShotNo?: number) => {
    setReviewError("");
    if (!dsConfig.apiKey.trim()) {
      setShowConfig(true);
      setReviewError(
        "请先在上方填写 API Key（仅存本机浏览器），或点击「复制三维复核 Prompt」免 Key 复核后粘贴回填。"
      );
      return;
    }
    saveDeepSeekReviewConfig(dsConfig);
    if (focusShotNo != null) {
      setReviewingShotNo(focusShotNo);
    } else {
      setReviewingAll(true);
    }
    try {
      const res = await runDeepSeekStoryboardReview(
        {
          brief,
          shots,
          castMode,
          narrativeStyle,
          viralPriority,
          localReport,
          userNote: userReviewNote,
          focusShotNo: focusShotNo ?? null,
        },
        dsConfig
      );
      setDsResult(res);
      setDismissedShotNos([]);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewingAll(false);
      setReviewingShotNo(null);
    }
  };

  const handleCopyReviewPrompt = async () => {
    const promptText = buildDeepSeekCopyablePrompt({
      brief,
      shots,
      castMode,
      narrativeStyle,
      viralPriority,
      localReport,
      userNote: userReviewNote,
    });
    await navigator.clipboard.writeText(promptText);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleImportReviewJson = () => {
    setImportError("");
    if (!importJsonText.trim()) {
      setImportError("请先粘贴 DeepSeek 返回的 JSON 文本。");
      return;
    }
    try {
      const parsed = parseDeepSeekReviewResponse(
        importJsonText,
        shots,
        `${dsConfig.model || "deepseek-chat"} (手动导入)`
      );
      setDsResult(parsed);
      setDismissedShotNos([]);
      setShowImportBox(false);
      setImportJsonText("");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleApplyAllRevisions = () => {
    if (!dsResult) return;
    const activeList = dsResult.revised_shots.filter(
      (r) => !dismissedShotNos.includes(r.shotNo)
    );
    const updated = applyDeepSeekRevisions(shots, activeList);
    onChangeShots(updated);
    setDismissedShotNos(dsResult.revised_shots.map((r) => r.shotNo));
  };

  const handleApplySingleRevision = (shotNo: number) => {
    if (!dsResult) return;
    const updated = applyDeepSeekRevisions(shots, dsResult.revised_shots, shotNo);
    onChangeShots(updated);
    setDismissedShotNos((prev) => (prev.includes(shotNo) ? prev : [...prev, shotNo]));
  };

  const displayOverallScore = dsResult ? dsResult.scores.overall : localReport.overallScore;
  const displayGrade =
    displayOverallScore >= 90
      ? "S"
      : displayOverallScore >= 80
        ? "A"
        : displayOverallScore >= 68
          ? "B"
          : "C";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: "12px 14px",
        borderRadius: 12,
        background: "var(--bg-subtle)",
        border: "1px solid var(--line)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <FileCheck2 size={16} style={{ color: "var(--accent)" }} />
          <span style={{ fontSize: 13.5, fontWeight: 800, color: "var(--ink)" }}>
            分镜质检检查器 · 三维审查 & {dsConfig.model || "deepseek-chat"} 专业复核
          </span>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              padding: "2px 8px",
              borderRadius: 99,
              background:
                displayOverallScore >= 82
                  ? "rgba(5,150,105,0.14)"
                  : displayOverallScore >= 68
                    ? "rgba(217,119,6,0.14)"
                    : "rgba(220,38,38,0.14)",
              color:
                displayOverallScore >= 82
                  ? "#059669"
                  : displayOverallScore >= 68
                    ? "#b45309"
                    : "#dc2626",
            }}
          >
            {dsResult ? "DeepSeek 复核" : "本地初检"} {displayGrade} 级（{displayOverallScore} 分）
          </span>
          <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
            {shots.length} 镜 · 总时长 {localReport.totalDurationSec}s · 全片 {localReport.totalSpokenChars} 字
          </span>
          {isModified && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "1px 7px",
                borderRadius: 99,
                background: "rgba(37,99,235,0.12)",
                color: "#2563eb",
              }}
            >
              已修订（全平台指令已实时同步）
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={reviewingAll || reviewingShotNo != null}
            onClick={() => void triggerDeepSeekReview()}
          >
            <Sparkles size={13} className={reviewingAll ? "spin" : ""} />
            {reviewingAll
              ? `${dsConfig.model || "deepseek-chat"} 正在三维审查...`
              : `${dsConfig.model || "deepseek-chat"} 全片三维复核`}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleCopyReviewPrompt()}
            title="无需 API Key：一键复制三维审查 Prompt 发给 DeepSeek 网页端/App"
          >
            {copiedPrompt ? <Check size={13} /> : <Copy size={13} />}
            {copiedPrompt ? "已复制复核 Prompt" : "免 Key 复制 Prompt"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowImportBox((v) => !v)}
          >
            粘贴导入 JSON
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowConfig((v) => !v)}
          >
            <Settings2 size={13} />
            配置模型{dsConfig.apiKey ? "（已配 Key）" : ""}
          </button>
          {isModified && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onResetShots();
                setDsResult(null);
                setDismissedShotNos([]);
              }}
              title="恢复当前选题包生成的初始分镜"
            >
              <RotateCcw size={13} /> 还原初稿
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "展开分镜检查器" : "折叠分镜检查器"}
          >
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            {collapsed ? "展开" : "收起"}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* DeepSeek Config Drawer */}
          {showConfig && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                DeepSeek 专业复核接口配置（Key 仅保存在当前浏览器 localStorage，绝不写入代码库）
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {DEEPSEEK_MODEL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`btn btn-sm ${dsConfig.model === preset.id ? "btn-primary" : ""}`}
                    style={{ fontSize: 11 }}
                    onClick={() =>
                      setDsConfig((prev) => ({ ...prev, model: preset.id }))
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 8,
                }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ fontSize: 12, padding: "6px 10px" }}
                  placeholder="模型名称（默认 deepseek-chat）"
                  value={dsConfig.model}
                  onChange={(e) =>
                    setDsConfig((prev) => ({ ...prev, model: e.target.value }))
                  }
                />
                <input
                  type="text"
                  className="input"
                  style={{ fontSize: 12, padding: "6px 10px" }}
                  placeholder="API Base URL（默认 https://api.deepseek.com/v1）"
                  value={dsConfig.baseUrl}
                  onChange={(e) =>
                    setDsConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                  }
                />
                <input
                  type="password"
                  className="input"
                  style={{ fontSize: 12, padding: "6px 10px" }}
                  placeholder="DeepSeek / 兼容网关 API Key (sk-...)"
                  value={dsConfig.apiKey}
                  onChange={(e) =>
                    setDsConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                  }
                />
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <label
                  style={{
                    fontSize: 11.5,
                    color: "var(--ink-muted)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={dsConfig.useEdgeProxyFallback}
                    onChange={(e) =>
                      setDsConfig((prev) => ({
                        ...prev,
                        useEdgeProxyFallback: e.target.checked,
                      }))
                    }
                  />
                  浏览器直连遇 CORS/网络受阻时，自动通过 MERIDIAN Edge Worker 透传兜底
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveConfig}
                >
                  {savedCfgFlash ? <Check size={13} /> : null}
                  {savedCfgFlash ? "已保存到本机" : "保存本机配置"}
                </button>
              </div>
            </div>
          )}

          {/* Zero-Key JSON Import Box */}
          {showImportBox && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                粘贴 DeepSeek 返回的三维复核 JSON（支持自动剥离 ```json 围栏或思考过程）
              </div>
              <textarea
                className="input"
                rows={4}
                style={{ fontSize: 12, padding: 8, fontFamily: "monospace" }}
                placeholder='{"scores": {...}, "issues": [...], "revised_shots": [...]}'
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
              />
              {importError && (
                <div style={{ fontSize: 11.5, color: "#dc2626" }}>{importError}</div>
              )}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowImportBox(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleImportReviewJson}
                >
                  解析并展示 Diff 建议
                </button>
              </div>
            </div>
          )}

          {/* Custom review instruction input */}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="input"
              style={{ flex: "1 1 320px", fontSize: 12, padding: "6px 10px" }}
              placeholder="可选：给 AI 审校的定制复核/重生成要求（如：第2镜太生硬改成聊家常口吻，加强第3到第4镜的画面衔接）"
              value={userReviewNote}
              onChange={(e) => setUserReviewNote(e.target.value)}
            />
          </div>

          {reviewError && (
            <div className="banner banner-error" style={{ fontSize: 12, padding: "8px 10px" }}>
              {reviewError}
            </div>
          )}

          {/* 3 Review Dimension Cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 8,
            }}
          >
            {DIMENSION_ORDER.map((dimId) => {
              const meta = REVIEW_DIMENSION_META[dimId];
              const localDim = localReport.dimensions[dimId];
              const dsScore = dsResult?.scores[dimId];
              const score = dsScore != null ? dsScore : localDim.score;
              const verdict = dsResult?.dimension_verdicts[dimId] || localDim.summary;
              const isSelected = activeDimFilter === dimId;
              const dimIssues = [
                ...(dsResult?.issues || []),
                ...localReport.issues,
              ].filter((x) => x.dimension === dimId);
              const errCnt = dimIssues.filter((x) => x.severity === "error").length;
              const warnCnt = dimIssues.filter((x) => x.severity === "warn").length;

              return (
                <button
                  key={dimId}
                  type="button"
                  onClick={() =>
                    setActiveDimFilter((prev) => (prev === dimId ? "all" : dimId))
                  }
                  style={{
                    textAlign: "left",
                    padding: "9px 11px",
                    borderRadius: 9,
                    background: isSelected ? meta.bgTint : "var(--surface)",
                    border: `1.5px solid ${isSelected ? meta.color : "var(--border)"}`,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800, color: meta.color }}>
                      {meta.shortLabel}
                    </span>
                    <span
                      style={{
                        fontSize: 12.5,
                        fontWeight: 800,
                        color:
                          score >= 82 ? "#059669" : score >= 68 ? "#b45309" : "#dc2626",
                      }}
                    >
                      {score} 分
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-muted)", lineHeight: 1.45 }}>
                    {verdict}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: 10.5,
                      color: "var(--ink-muted)",
                      marginTop: 2,
                    }}
                  >
                    <span>
                      {errCnt > 0 ? `🔴 ${errCnt} 必改` : "✅ 0 必改"} ·{" "}
                      {warnCnt > 0 ? `🟡 ${warnCnt} 建议` : "0 警告"}
                    </span>
                    {dimId === "fact_logic" && localReport.coreEntities.length > 0 && (
                      <span>核心词覆盖 {localReport.entityCoveragePct}%</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* DeepSeek Summary & Batch Accept Banner */}
          {dsResult && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 9,
                background: "rgba(37, 99, 235, 0.08)",
                border: "1px solid rgba(37, 99, 235, 0.28)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#1d4ed8" }}>
                  ✨ {dsResult.modelUsed} 三维复核结论：{dsResult.review_summary}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                  共定位 {dsResult.issues.length} 条问题；待采纳精修分镜 {activeDiffCount} 镜（可在下方逐镜对比采纳或一键全部应用）。
                </div>
              </div>
              {activeDiffCount > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleApplyAllRevisions}
                >
                  <CheckCircle2 size={13} /> 一键采纳全部 {activeDiffCount} 镜精修
                </button>
              )}
            </div>
          )}

          {/* Issues List */}
          {mergedIssues.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                maxHeight: 220,
                overflowY: "auto",
                paddingRight: 2,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 11.5,
                  color: "var(--ink-muted)",
                }}
              >
                <span>
                  质检问题清单（{mergedIssues.length} 条
                  {activeDimFilter !== "all"
                    ? ` · 已筛选：${REVIEW_DIMENSION_META[activeDimFilter].shortLabel}`
                    : " · 点击上方维度卡片可筛选"}
                  ）
                </span>
                {activeDimFilter !== "all" && (
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ fontSize: 11, color: "var(--accent)" }}
                    onClick={() => setActiveDimFilter("all")}
                  >
                    显示全部维度
                  </button>
                )}
              </div>
              {mergedIssues.map((iss) => {
                const dimMeta = REVIEW_DIMENSION_META[iss.dimension];
                const isErr = iss.severity === "error";
                return (
                  <div
                    key={iss.id}
                    style={{
                      padding: "7px 10px",
                      borderRadius: 8,
                      background: "var(--surface)",
                      border: `1px solid ${isErr ? "rgba(220,38,38,0.35)" : "var(--border)"}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                      fontSize: 11.5,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 5,
                          background: dimMeta.bgTint,
                          color: dimMeta.color,
                        }}
                      >
                        {dimMeta.shortLabel}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: isErr ? "#dc2626" : "#b45309",
                        }}
                      >
                        {iss.shotNo === 0
                          ? "全片"
                          : iss.pairWithShotNo
                            ? `S${iss.pairWithShotNo} → S${iss.shotNo}`
                            : `S${iss.shotNo}`}
                      </span>
                      <span style={{ fontWeight: 700, color: "var(--ink)" }}>
                        {iss.title}
                      </span>
                      <span
                        style={{
                          marginLeft: "auto",
                          fontSize: 10,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background:
                            iss.source === "deepseek"
                              ? "rgba(37,99,235,0.12)"
                              : "var(--bg-subtle)",
                          color:
                            iss.source === "deepseek" ? "#2563eb" : "var(--ink-muted)",
                        }}
                      >
                        {iss.source === "deepseek" ? "DeepSeek 审查" : "本地规则"}
                      </span>
                    </div>
                    {iss.detail && (
                      <div style={{ color: "var(--ink-muted)", lineHeight: 1.45 }}>
                        {iss.detail}
                      </div>
                    )}
                    {iss.suggestion && (
                      <div style={{ color: "var(--ink)", lineHeight: 1.45 }}>
                        <strong>建议：</strong>
                        {iss.suggestion}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(5,150,105,0.08)",
                border: "1px solid rgba(5,150,105,0.28)",
                fontSize: 12,
                color: "#065f46",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <CheckCircle2 size={14} />
              当前筛选维度未发现本地硬伤；可随时点右上角「{dsConfig.model || "deepseek-chat"} 全片三维复核」做语义级深度精修。
            </div>
          )}

          {/* Shot-by-Shot Editable Timeline */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                逐镜台词与画面编辑器（任意修改实时同步下方所有视频平台指令与 FrameOne 草稿）
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => insertShotAfter(shots.length - 1)}
              >
                <Plus size={12} /> 末尾新增一镜
              </button>
            </div>

            {shots.map((sh, idx) => {
              const stat = localReport.shotIssueCount[sh.shotNo] || {
                errors: 0,
                warns: 0,
              };
              const isExpanded = expandedShotNos.includes(sh.shotNo);
              const rev = revisedByShotNo.get(sh.shotNo);
              const hasRevDiff = rev && rev.changedFields.length > 0;
              const mainDiag = sh.dialogue[0] || {
                speaker: "主理人",
                tone: "自然口播",
                line: "",
              };

              return (
                <div
                  key={`${sh.shotNo}_${idx}`}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 9,
                    background: "var(--surface)",
                    border: `1px solid ${
                      stat.errors > 0
                        ? "rgba(220,38,38,0.45)"
                        : hasRevDiff
                          ? "rgba(37,99,235,0.45)"
                          : "var(--border)"
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  {/* Shot top bar */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: "var(--accent)",
                          color: "#fff",
                        }}
                      >
                        S{sh.shotNo}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontFamily: "monospace",
                          color: "var(--ink-muted)",
                        }}
                      >
                        {sh.timeRange}
                      </span>
                      <input
                        type="text"
                        className="input"
                        style={{
                          width: 140,
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "2px 7px",
                        }}
                        value={sh.beat}
                        onChange={(e) =>
                          updateShotAt(idx, (old) => ({
                            ...old,
                            beat: e.target.value,
                          }))
                        }
                        title="分镜节拍"
                      />
                      {/* Duration quick toggle 5/6/7/8s */}
                      <div style={{ display: "inline-flex", gap: 3 }}>
                        {[5, 6, 7, 8].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            className={`btn btn-sm ${sh.durationSec === sec ? "btn-primary" : ""}`}
                            style={{ padding: "1px 6px", fontSize: 11 }}
                            onClick={() =>
                              updateShotAt(idx, (old) => ({
                                ...old,
                                durationSec: sec,
                              }))
                            }
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          color:
                            stat.errors > 0
                              ? "#dc2626"
                              : stat.warns > 0
                                ? "#b45309"
                                : "#059669",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                        }}
                      >
                        {stat.errors > 0 ? (
                          <AlertTriangle size={12} />
                        ) : (
                          <CheckCircle2 size={12} />
                        )}
                        {sh.pacingBadge}
                      </span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 11, padding: "2px 7px" }}
                        disabled={reviewingAll || reviewingShotNo != null}
                        onClick={() => void triggerDeepSeekReview(sh.shotNo)}
                        title={`调用 ${dsConfig.model || "deepseek-chat"} 定向审查并重写第 ${sh.shotNo} 镜`}
                      >
                        <RefreshCw
                          size={11}
                          className={reviewingShotNo === sh.shotNo ? "spin" : ""}
                        />
                        {reviewingShotNo === sh.shotNo ? "精修中..." : "AI 精修此镜"}
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === 0}
                        onClick={() => moveShot(idx, -1)}
                        title="上移分镜"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === shots.length - 1}
                        onClick={() => moveShot(idx, 1)}
                        title="下移分镜"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => insertShotAfter(idx)}
                        title="在此镜后插入新镜"
                      >
                        <Plus size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={shots.length <= 2}
                        onClick={() => deleteShot(idx)}
                        title="删除此镜"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Evidence & Data Overlay strip */}
                  {(sh.factAnchor || sh.dataOverlay) && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                        fontSize: 11.5,
                        padding: "5px 8px",
                        borderRadius: 7,
                        background: "rgba(16,185,129,0.07)",
                        border: "1px solid rgba(16,185,129,0.22)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {sh.dataOverlay && (
                        <span style={{ color: "#047857", fontWeight: 700 }}>
                          📊 屏幕数据卡：{sh.dataOverlay}
                        </span>
                      )}
                      {sh.factAnchor && (
                        <span>
                          🔎 依据事实：{sh.factAnchor}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Dialogue & speaker edit row */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "110px 120px 1fr",
                      gap: 6,
                      alignItems: "start",
                    }}
                  >
                    <input
                      type="text"
                      className="input"
                      style={{ fontSize: 12, padding: "5px 8px" }}
                      value={mainDiag.speaker}
                      placeholder="说话人"
                      onChange={(e) =>
                        updateShotAt(idx, (old) => ({
                          ...old,
                          dialogue: [
                            { ...mainDiag, speaker: e.target.value },
                            ...old.dialogue.slice(1),
                          ],
                        }))
                      }
                    />
                    <input
                      type="text"
                      className="input"
                      style={{ fontSize: 12, padding: "5px 8px" }}
                      value={mainDiag.tone}
                      placeholder="语气情绪"
                      onChange={(e) =>
                        updateShotAt(idx, (old) => ({
                          ...old,
                          dialogue: [
                            { ...mainDiag, tone: e.target.value },
                            ...old.dialogue.slice(1),
                          ],
                        }))
                      }
                    />
                    <textarea
                      className="input"
                      rows={2}
                      style={{
                        fontSize: 12.5,
                        padding: "5px 8px",
                        lineHeight: 1.5,
                        resize: "vertical",
                      }}
                      value={mainDiag.line}
                      placeholder="输入本镜口播台词（建议控制在 10–20 字内，口语自然不截断）"
                      onChange={(e) =>
                        updateShotAt(idx, (old) => ({
                          ...old,
                          dialogue: [
                            { ...mainDiag, line: e.target.value },
                            ...old.dialogue.slice(1),
                          ],
                        }))
                      }
                    />
                  </div>

                  {/* Quick local rewrite & expand visual/transition details */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: 11,
                          color: "var(--ink-muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                        }}
                      >
                        <Wand2 size={11} /> 快捷重生成：
                      </span>
                      {LOCAL_REGEN_ACTIONS.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: 10.5, padding: "1px 7px" }}
                          title={act.title}
                          onClick={() => handleLocalRegen(idx, act.id)}
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ fontSize: 11, color: "var(--accent)" }}
                      onClick={() => toggleExpandShot(sh.shotNo)}
                    >
                      {isExpanded ? "收起画面与过渡细节 ▲" : "编辑花字 / 画面 / 镜间过渡 ▼"}
                    </button>
                  </div>

                  {/* Expanded visual / framing / transition editor */}
                  {isExpanded && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 8,
                        paddingTop: 6,
                        borderTop: "1px dashed var(--border)",
                      }}
                    >
                      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-muted)" }}>
                        顶部花字（后期叠加，建议 4–10 字）
                        <input
                          type="text"
                          className="input"
                          style={{ fontSize: 12, padding: "5px 8px" }}
                          value={sh.onScreenText}
                          onChange={(e) =>
                            updateShotAt(idx, (old) => ({
                              ...old,
                              onScreenText: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-muted)" }}>
                        景别与运镜（审查三 · 视觉衔接）
                        <input
                          type="text"
                          className="input"
                          style={{ fontSize: 12, padding: "5px 8px" }}
                          value={sh.cameraZh}
                          onChange={(e) =>
                            updateShotAt(idx, (old) => ({
                              ...old,
                              cameraZh: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-muted)" }}>
                        中文画面与神态动作（审查一 · 声画匹配）
                        <input
                          type="text"
                          className="input"
                          style={{ fontSize: 12, padding: "5px 8px" }}
                          value={sh.visualZh}
                          onChange={(e) =>
                            updateShotAt(idx, (old) => ({
                              ...old,
                              visualZh: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "var(--ink-muted)" }}>
                        到下一镜的过渡方式（审查三 · 动作与叙事顺接）
                        <input
                          type="text"
                          className="input"
                          style={{ fontSize: 12, padding: "5px 8px" }}
                          value={sh.transition}
                          onChange={(e) =>
                            updateShotAt(idx, (old) => ({
                              ...old,
                              transition: e.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>
                  )}

                  {/* DeepSeek Diff Suggestion Card */}
                  {hasRevDiff && rev && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "rgba(37,99,235,0.06)",
                        border: "1px solid rgba(37,99,235,0.28)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 5,
                        fontSize: 11.5,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontWeight: 800, color: "#1d4ed8" }}>
                          ✨ DeepSeek 精修建议（改动：{rev.changedFields.join(" / ")}）
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: 11, padding: "2px 8px" }}
                            onClick={() => handleApplySingleRevision(sh.shotNo)}
                          >
                            <Check size={11} /> 采纳本镜
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ fontSize: 11, padding: "2px 8px" }}
                            onClick={() =>
                              setDismissedShotNos((prev) => [...prev, sh.shotNo])
                            }
                          >
                            忽略
                          </button>
                        </div>
                      </div>
                      <div>
                        <strong>新台词（{rev.durationSec}s · {rev.tone}）：</strong>「{rev.line}」
                      </div>
                      {rev.changedFields.includes("画面描述") && (
                        <div style={{ color: "var(--ink-muted)" }}>
                          <strong>新画面：</strong>
                          {rev.visualZh}
                        </div>
                      )}
                      {rev.changedFields.includes("镜间过渡") && (
                        <div style={{ color: "var(--ink-muted)" }}>
                          <strong>新过渡：</strong>
                          {rev.transition}
                        </div>
                      )}
                      <div style={{ color: "#1e40af" }}>
                        <strong>复核理由：</strong>
                        {rev.change_reason}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
