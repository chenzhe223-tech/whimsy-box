import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUp,
  Bot,
  Check,
  Copy,
  Download,
  FileJson,
  Globe,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  deleteTopicBrief,
  fetchTopicBriefDetail,
  fetchTopicBriefs,
  generateDeepBrief,
} from "../api/client";
import type { RawItem, TopicBrief, TopicBriefSummary } from "../types/api";
import {
  AI_HANDOFF_TOOLS,
  CHANNEL_OPTIONS,
  CONTENT_FORMAT_OPTIONS,
  buildAiHandoffPrompt,
  buildFullAssetPackageJson,
  buildScopedMarkdown,
  type AiHandoffTool,
} from "../utils/aiHandoffBuilder";
import {
  GOLDEN_DURATION_OPTIONS,
  VIDEO_CAST_OPTIONS,
  VIDEO_PLATFORM_OPTIONS,
  buildVideoProductionPrompt,
  type GoldenDurationSec,
  type VideoAspectRatio,
  type VideoCastMode,
  type VideoPlatformId,
} from "../utils/videoStudioPromptBuilder";
import { downloadMarkdown, formatRelativeTime } from "../utils/exportBrief";
import {
  VIRAL_GOAL_META,
  VIRAL_GOAL_ORDER_DEFAULT,
  VIRAL_PRIORITY_WEIGHTS,
  auditBriefViralReadiness,
  buildViralStrategyDirective,
  evaluateTopicViralProfile,
  normalizePriorityOrder,
  type ViralGoalId,
} from "../utils/viralEngine";
import { downloadTextFile } from "../utils/visualThemes";

export interface StudioSeed {
  clusterId?: number | null;
  itemHashes?: string[];
  topicTitle?: string;
  presetFormats?: string[];
  presetChannels?: string[];
  presetVideoDuration?: GoldenDurationSec;
  presetVideoCast?: VideoCastMode;
  presetCustomInstruction?: string;
  presetViralPriority?: ViralGoalId[];
}

interface StudioViewProps {
  seed: StudioSeed | null;
  pinnedItems: RawItem[];
  onClearSeed: () => void;
}

export function StudioView({ seed, pinnedItems, onClearSeed }: StudioViewProps) {
  const [customTopic, setCustomTopic] = useState(seed?.topicTitle || "");
  const [persona, setPersona] = useState(
    "DAVYLAB 理性深度观察者，擅长将科技、财经与社会趋势转化为图文、漫画与多平台爆款脚本"
  );
  const [customInstruction, setCustomInstruction] = useState("");
  const [selectedFormats, setSelectedFormats] = useState<string[]>([
    "微信公众号文章",
  ]);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([
    "微信",
  ]);
  const [comicEpisodes, setComicEpisodes] = useState<number>(3);
  const [handoffTool, setHandoffTool] = useState<AiHandoffTool>("Antigravity");
  const [handoffTargetMode, setHandoffTargetMode] = useState<"general" | "video">("general");
  const [videoPlatform, setVideoPlatform] = useState<VideoPlatformId>("google_flow");
  const [videoDuration, setVideoDuration] = useState<GoldenDurationSec>(45);
  const [videoAspect, setVideoAspect] = useState<VideoAspectRatio>("9:16");
  const [videoCastMode, setVideoCastMode] = useState<VideoCastMode>("solo_host");
  const [viralPriorityMode, setViralPriorityMode] = useState<"auto" | "custom">("auto");
  const [customViralPriority, setCustomViralPriority] = useState<ViralGoalId[]>(
    VIRAL_GOAL_ORDER_DEFAULT
  );

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<TopicBriefSummary[]>([]);
  const [activeBrief, setActiveBrief] = useState<TopicBrief | null>(null);
  const [resultTab, setResultTab] = useState<"core" | "visuals" | "channels" | "handoff">("handoff");

  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedHandoff, setCopiedHandoff] = useState(false);

  useEffect(() => {
    if (!seed) return;
    if (seed.topicTitle) {
      setCustomTopic(seed.topicTitle);
    }
    if (seed.presetFormats && seed.presetFormats.length > 0) {
      setSelectedFormats(seed.presetFormats);
      if (seed.presetFormats.length === 1 && seed.presetFormats[0] === "短视频") {
        setHandoffTargetMode("video");
      }
    }
    if (seed.presetChannels && seed.presetChannels.length > 0) {
      setSelectedChannels(seed.presetChannels);
    }
    if (seed.presetVideoDuration) {
      setVideoDuration(seed.presetVideoDuration);
    }
    if (seed.presetVideoCast) {
      setVideoCastMode(seed.presetVideoCast);
    }
    if (seed.presetCustomInstruction) {
      setCustomInstruction(seed.presetCustomInstruction);
    }
    if (seed.presetViralPriority && seed.presetViralPriority.length > 0) {
      setViralPriorityMode("custom");
      setCustomViralPriority(normalizePriorityOrder(seed.presetViralPriority));
    } else {
      setViralPriorityMode("auto");
    }
  }, [seed]);

  const loadHistory = useCallback(async () => {
    try {
      const list = await fetchTopicBriefs(30);
      setHistory(list);
      if (!activeBrief && list.length > 0) {
        const first = await fetchTopicBriefDetail(list[0].id);
        setActiveBrief(first);
      }
    } catch {
      // ignore initial history load error
    }
  }, [activeBrief]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const toggleChip = (
    list: string[],
    value: string,
    setter: (v: string[]) => void,
    minCount = 1
  ) => {
    if (list.includes(value)) {
      if (list.length > minCount) setter(list.filter((x) => x !== value));
    } else {
      setter([...list, value]);
    }
  };

  const liveViralProfile = useMemo(() => {
    const titleForEval = customTopic.trim() || activeBrief?.topic_title || pinnedItems[0]?.title || "";
    const firstItem = pinnedItems[0];
    return evaluateTopicViralProfile(
      {
        title: titleForEval,
        summary: firstItem?.summary,
        category: firstItem?.category,
        platform: firstItem?.platform,
        hotScore: firstItem?.hot_score,
        metrics: firstItem?.metrics,
        region: firstItem?.region,
      },
      viralPriorityMode === "custom" ? customViralPriority : null
    );
  }, [customTopic, activeBrief?.topic_title, pinnedItems, viralPriorityMode, customViralPriority]);

  const effectiveViralPriority = liveViralProfile.priorityOrder;

  const promoteStudioGoal = (goal: ViralGoalId) => {
    setViralPriorityMode("custom");
    setCustomViralPriority((prev) => {
      const base = viralPriorityMode === "custom" ? prev : effectiveViralPriority;
      const idx = base.indexOf(goal);
      if (idx <= 0) return base;
      const next = [...base];
      const [picked] = next.splice(idx, 1);
      next.splice(idx - 1, 0, picked);
      return next;
    });
  };

  const makeStudioPrimaryGoal = (goal: ViralGoalId) => {
    setViralPriorityMode("custom");
    setCustomViralPriority((prev) => {
      const base = viralPriorityMode === "custom" ? prev : effectiveViralPriority;
      return [goal, ...base.filter((g) => g !== goal)];
    });
  };

  const applyRecommendedKit = () => {
    setSelectedFormats(liveViralProfile.recommendedFormats);
    setSelectedChannels(liveViralProfile.recommendedChannels);
    setVideoDuration(liveViralProfile.recommendedVideoDuration);
    setVideoCastMode(liveViralProfile.recommendedVideoCast);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const useHashes =
      seed?.itemHashes && seed.itemHashes.length > 0
        ? seed.itemHashes
        : pinnedItems.map((p) => p.item_hash);

    if (!seed?.clusterId && useHashes.length === 0 && !customTopic.trim()) {
      setError("请输入自定义选题，或从趋势雷达/AI专栏/选题篮送入热点素材。");
      return;
    }

    setGenerating(true);
    setError("");
    try {
      const viralNote = buildViralStrategyDirective(
        effectiveViralPriority,
        customTopic.trim() || pinnedItems[0]?.title || "热点选题",
        liveViralProfile
      );
      const mergedInstruction = [customInstruction.trim(), viralNote]
        .filter(Boolean)
        .join("\n\n");

      const brief = await generateDeepBrief({
        cluster_id: seed?.clusterId ?? null,
        item_hashes: seed?.clusterId ? [] : useHashes,
        custom_topic: customTopic.trim(),
        persona: persona.trim(),
        custom_instruction: mergedInstruction,
        target_tools: AI_HANDOFF_TOOLS.map((t) => t.id),
        content_formats: selectedFormats,
        target_channels: selectedChannels,
        comic_episodes: comicEpisodes,
      });
      setActiveBrief(brief);
      setResultTab("handoff");
      const list = await fetchTopicBriefs(30);
      setHistory(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectBrief = async (id: number) => {
    const detail = await fetchTopicBriefDetail(id);
    setActiveBrief(detail);
  };

  const handleDeleteBrief = async (id: number) => {
    await deleteTopicBrief(id);
    const list = await fetchTopicBriefs(30);
    setHistory(list);
    if (activeBrief?.id === id) {
      setActiveBrief(list.length > 0 ? await fetchTopicBriefDetail(list[0].id) : null);
    }
  };

  useEffect(() => {
    const hasVideo = selectedFormats.includes("短视频");
    if (!hasVideo && handoffTargetMode === "video") {
      setHandoffTargetMode("general");
    } else if (hasVideo && selectedFormats.length === 1) {
      setHandoffTargetMode("video");
    }
  }, [selectedFormats, handoffTargetMode]);

  const activeVideoPlatformMeta =
    VIDEO_PLATFORM_OPTIONS.find((p) => p.id === videoPlatform) || VIDEO_PLATFORM_OPTIONS[0];

  const compiledVideoPrompt = activeBrief
    ? buildVideoProductionPrompt(activeBrief, {
        platform: videoPlatform,
        durationSec: videoDuration,
        aspect: videoAspect,
        castMode: videoCastMode,
        viralPriority: effectiveViralPriority,
      })
    : "";

  const compiledScopedMd = activeBrief
    ? handoffTargetMode === "video" && selectedFormats.includes("短视频")
      ? compiledVideoPrompt
      : buildScopedMarkdown(
          activeBrief,
          selectedFormats,
          selectedChannels,
          effectiveViralPriority
        )
    : "";

  const compiledHandoffPrompt = activeBrief
    ? handoffTargetMode === "video" && selectedFormats.includes("短视频")
      ? compiledVideoPrompt
      : buildAiHandoffPrompt(
          activeBrief,
          handoffTool,
          selectedFormats,
          selectedChannels,
          effectiveViralPriority
        )
    : "";

  const viralAudit = useMemo(() => {
    if (!activeBrief) return null;
    return auditBriefViralReadiness(activeBrief, effectiveViralPriority, selectedFormats);
  }, [activeBrief, effectiveViralPriority, selectedFormats]);

  const activeTargetLabel =
    handoffTargetMode === "video" && selectedFormats.includes("短视频")
      ? activeVideoPlatformMeta.label
      : handoffTool;

  const handleCopyMd = async () => {
    if (!compiledScopedMd) return;
    await navigator.clipboard.writeText(compiledScopedMd);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  const handleCopyHandoff = async () => {
    if (!compiledHandoffPrompt) return;
    await navigator.clipboard.writeText(compiledHandoffPrompt);
    setCopiedHandoff(true);
    setTimeout(() => setCopiedHandoff(false), 1800);
  };

  const handleDownloadMd = () => {
    if (!activeBrief || !compiledScopedMd) return;
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const safeTitle = activeBrief.topic_title.slice(0, 20).replace(/[\\/:*?"<>|]/g, "_");
    const fmtTag = selectedFormats.join("_").slice(0, 18);
    downloadMarkdown(
      compiledScopedMd,
      `[DAVYLAB]_${today}_${safeTitle}_${fmtTag}.md`
    );
  };

  const handleDownloadHandoffJson = () => {
    if (!activeBrief) return;
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const safeTitle = activeBrief.topic_title.slice(0, 20).replace(/[\\/:*?"<>|]/g, "_");
    downloadTextFile(
      buildFullAssetPackageJson(
        activeBrief,
        handoffTool,
        selectedFormats,
        selectedChannels,
        effectiveViralPriority
      ),
      `[DAVYLAB]_${today}_${safeTitle}_${handoffTool}_AI移交包.json`,
      "application/json;charset=utf-8"
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <form className="panel" onSubmit={handleGenerate} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <span className="panel-title">DAVYLAB 深思脚本工坊 · 全量素材与多 AI 工具移交中心</span>
          {seed?.clusterId ? (
            <span className="stage-badge stage-golden">
              已绑定话题簇 #{seed.clusterId}
              <button
                type="button"
                className="btn-icon"
                style={{ padding: 0, marginLeft: 4 }}
                onClick={onClearSeed}
              >
                ✕
              </button>
            </span>
          ) : pinnedItems.length > 0 ? (
            <span className="stage-badge">将自动融合选题篮内 {pinnedItems.length} 条热点素材</span>
          ) : null}
        </div>

        <input
          className="search-input"
          style={{ paddingLeft: 12, paddingRight: 12 }}
          placeholder="输入或微调核心议题标题（如：中美具身智能机器人量产竞赛：普通人看懂的 3 个关键信号）"
          value={customTopic}
          onChange={(e) => setCustomTopic(e.target.value)}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <input
            className="search-input"
            style={{ paddingLeft: 12, paddingRight: 12, fontSize: 13 }}
            placeholder="账号人设（Persona）"
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
          />
          <input
            className="search-input"
            style={{ paddingLeft: 12, paddingRight: 12, fontSize: 13 }}
            placeholder="自定义要求（选填，如：系列漫画偏轻松讽刺、X 渠道全英文 Thread）"
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
          />
        </div>

        {/* 交付形态 + 漫画连载 + 目标上传渠道 */}
        <div className="studio-config-grid">
          <div className="studio-config-group">
            <span className="studio-config-label">交付形态（按需勾选）：</span>
            <div className="studio-chip-group">
              {CONTENT_FORMAT_OPTIONS.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className={`studio-chip ${selectedFormats.includes(fmt) ? "active" : ""}`}
                  onClick={() => toggleChip(selectedFormats, fmt, setSelectedFormats)}
                >
                  {fmt}
                </button>
              ))}
              {selectedFormats.includes("系列漫画") && (
                <select
                  className="select-pill"
                  value={comicEpisodes}
                  onChange={(e) => setComicEpisodes(Number(e.target.value))}
                  style={{ padding: "3px 8px", fontSize: 11.5 }}
                >
                  <option value={1}>漫画 1 话单篇</option>
                  <option value={3}>系列漫画 3 话</option>
                  <option value={4}>系列漫画 4 话</option>
                </select>
              )}
            </div>
          </div>

          <div className="studio-config-group">
            <span className="studio-config-label">目标分发渠道：</span>
            <div className="studio-chip-group">
              {CHANNEL_OPTIONS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`studio-chip ${selectedChannels.includes(ch) ? "active" : ""}`}
                  onClick={() => toggleChip(selectedChannels, ch, setSelectedChannels, 0)}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-config-group" style={{ gridColumn: "1 / -1" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, width: "100%" }}>
              <span className="studio-config-label" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Zap size={13} style={{ color: "var(--accent)" }} />
                爆款目标优先级（点击设为 P1 主攻，实时注入所有成稿指令）：
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`studio-chip ${viralPriorityMode === "auto" ? "active" : ""}`}
                  style={{ fontSize: 11 }}
                  onClick={() => setViralPriorityMode("auto")}
                >
                  智能自适应（{liveViralProfile.archetype.split(" · ")[0]}）
                </button>
                <button
                  type="button"
                  className="studio-chip"
                  style={{ fontSize: 11 }}
                  onClick={applyRecommendedKit}
                  title="按当前 P1/P2 爆款目标一键套用最佳载体与短视频时长"
                >
                  套用推荐载体（{liveViralProfile.recommendedFormats.join("+")}）
                </button>
              </div>
            </div>
            <div className="studio-chip-group" style={{ gap: 6, marginTop: 4 }}>
              {effectiveViralPriority.map((g, idx) => {
                const meta = VIRAL_GOAL_META[g];
                const score = liveViralProfile.scores[g];
                return (
                  <div
                    key={g}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "4px 9px",
                      borderRadius: 99,
                      fontSize: 12,
                      fontWeight: 700,
                      background: idx === 0 ? meta.bgTint : "var(--bg-subtle)",
                      border: `1.2px solid ${idx === 0 ? meta.color : meta.borderTint}`,
                      color: idx <= 1 ? meta.color : "var(--ink-muted)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => makeStudioPrimaryGoal(g)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        color: "inherit",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                      title={`点击将「${meta.label}」置顶为 P1 主攻（${meta.psychology}）`}
                    >
                      P{idx + 1} {meta.label} {VIRAL_PRIORITY_WEIGHTS[idx]}% · 基因{score}
                    </button>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => promoteStudioGoal(g)}
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          color: "inherit",
                          cursor: "pointer",
                          display: "inline-flex",
                        }}
                        title="提升一级优先级"
                      >
                        <ArrowUp size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {selectedFormats.includes("短视频") && (
            <div className="studio-config-group" style={{ gridColumn: "1 / -1" }}>
              <span className="studio-config-label">短视频导演参数：</span>
              <div className="studio-chip-group" style={{ gap: 8 }}>
                <select
                  className="select-pill"
                  value={videoDuration}
                  onChange={(e) => setVideoDuration(Number(e.target.value) as GoldenDurationSec)}
                  style={{ padding: "4px 9px", fontSize: 12 }}
                  title="按大众短视频完播黄金时长自动拆分 7-8 秒标准镜头"
                >
                  {GOLDEN_DURATION_OPTIONS.map((opt) => (
                    <option key={opt.sec} value={opt.sec}>
                      {opt.label}（{opt.shots}镜）
                    </option>
                  ))}
                </select>
                <select
                  className="select-pill"
                  value={videoAspect}
                  onChange={(e) => setVideoAspect(e.target.value as VideoAspectRatio)}
                  style={{ padding: "4px 9px", fontSize: 12 }}
                >
                  <option value="9:16">9:16 竖屏（抖音/视频号/Shorts）</option>
                  <option value="16:9">16:9 横屏（YouTube/B站/短片）</option>
                </select>
                <select
                  className="select-pill"
                  value={videoCastMode}
                  onChange={(e) => setVideoCastMode(e.target.value as VideoCastMode)}
                  style={{ padding: "4px 9px", fontSize: 12 }}
                >
                  {VIDEO_CAST_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {error && <div className="banner banner-error">{error}</div>}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            将严格按当前勾选生成精准指令：{selectedFormats.join(" + ")}
            {selectedChannels.length > 0 ? ` ｜ 渠道：${selectedChannels.join(" / ")}` : " ｜ 仅生成内容主体"}
          </span>
          <button type="submit" className="btn btn-primary" disabled={generating}>
            <Sparkles size={14} className={generating ? "spin" : ""} />
            {generating ? "正在生成精准指令..." : "生成选题包与精准 AI 指令"}
          </button>
        </div>
      </form>

      <div className="studio-layout">
        <div className="panel" style={{ maxHeight: 720, overflowY: "auto" }}>
          <div className="panel-title" style={{ marginBottom: 10 }}>
            历史选题包 ({history.length})
          </div>
          {history.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              尚未生成深度选题包。
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {history.map((h) => (
                <div
                  key={h.id}
                  className={`source-row ${activeBrief?.id === h.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="source-info"
                    onClick={() => void handleSelectBrief(h.id)}
                  >
                    <div className="source-name">{h.topic_title}</div>
                    <div className="source-meta">
                      <span>{h.engine_mode === "llm" ? h.model_used : "启发式引擎"}</span>
                      <span>· {formatRelativeTime(h.created_at)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="删除"
                    onClick={() => void handleDeleteBrief(h.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {!activeBrief ? (
            <div className="empty-state">
              <p>选择历史选题包，或在上方输入议题生成全量素材与 6 大 AI 工具移交包。</p>
            </div>
          ) : (
            <>
              <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <h3 style={{ fontSize: 16 }}>{activeBrief.topic_title}</h3>
                  <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    引擎：{activeBrief.engine_mode}（{activeBrief.model_used}） · 生成于{" "}
                    {formatRelativeTime(activeBrief.created_at)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn" onClick={handleCopyMd}>
                    {copiedMd ? <Check size={14} /> : <Copy size={14} />}
                    {copiedMd ? "已复制全量 MD" : "复制全量 MD"}
                  </button>
                  <button type="button" className="btn btn-teal" onClick={handleDownloadMd}>
                    <Download size={14} />
                    下载全量交付包 .md
                  </button>
                  <button type="button" className="btn" onClick={handleDownloadHandoffJson}>
                    <FileJson size={14} />
                    导出 JSON 资产包
                  </button>
                </div>
              </div>

              {/* 爆款出厂质检仪 */}
              {viralAudit && (
                <div
                  className="panel"
                  style={{
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    background: "var(--bg-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <ShieldCheck size={15} style={{ color: "var(--accent)" }} />
                      爆款出厂质检仪 · 当前优先级：{effectiveViralPriority.map((g, i) => `P${i + 1}${VIRAL_GOAL_META[g].shortLabel}`).join(" → ")}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: "2px 9px",
                        borderRadius: 99,
                        background: viralAudit.overallScore >= 80 ? "rgba(5,150,105,0.14)" : "rgba(37,99,235,0.12)",
                        color: viralAudit.overallScore >= 80 ? "#059669" : "#2563eb",
                      }}
                    >
                      综合评级 {viralAudit.grade}（{viralAudit.overallScore} 分）
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                    {viralAudit.dimensions.map((d, idx) => {
                      const meta = VIRAL_GOAL_META[d.goal];
                      return (
                        <div
                          key={d.goal}
                          style={{
                            padding: "6px 8px",
                            borderRadius: 7,
                            background: "var(--surface)",
                            border: `1px solid ${idx === 0 ? meta.borderTint : "var(--border)"}`,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, color: meta.color }}>
                            <span>P{idx + 1} {d.label}</span>
                            <span>{d.score}</span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 3 }}>
                            {d.note}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                    💡 {viralAudit.suggestions.join(" ｜ ")}
                  </div>
                </div>
              )}

              {/* 结果区 4 大专业视图切换 */}
              <div className="studio-result-tabs">
                <button
                  type="button"
                  className={`studio-rtab ${resultTab === "handoff" ? "active" : ""}`}
                  onClick={() => setResultTab("handoff")}
                >
                  <Bot size={14} /> AI 工具移交指令台（6 大工具）
                </button>
                <button
                  type="button"
                  className={`studio-rtab ${resultTab === "visuals" ? "active" : ""}`}
                  onClick={() => setResultTab("visuals")}
                >
                  <ImageIcon size={14} /> 微信贴图 & 系列漫画分镜
                </button>
                <button
                  type="button"
                  className={`studio-rtab ${resultTab === "channels" ? "active" : ""}`}
                  onClick={() => setResultTab("channels")}
                >
                  <Globe size={14} /> 5 渠道分发矩阵（微信/抖音/小红书/X/INS）
                </button>
                <button
                  type="button"
                  className={`studio-rtab ${resultTab === "core" ? "active" : ""}`}
                  onClick={() => setResultTab("core")}
                >
                  <Sparkles size={14} /> 四角色洞察 & 公众号/短视频原稿
                </button>
              </div>

              {/* Tab 1: 6 大 AI 工具专属移交指令台 */}
              {resultTab === "handoff" && (
                <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="handoff-head">
                    <div>
                      <div className="panel-title">选择目标 AI 成稿工具（按已选形态实时编译精简指令）</div>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 2 }}>
                        当前指令范围：{selectedFormats.join(" + ")}
                        {selectedChannels.length > 0 ? ` ｜ 渠道：${selectedChannels.join(" / ")}` : ""}
                        {" "}· 约 {compiledHandoffPrompt.length} 字（增减上方交付形态勾选即可实时更新，不再大而全）
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary" onClick={handleCopyHandoff}>
                      {copiedHandoff ? <Check size={14} /> : <Copy size={14} />}
                      {copiedHandoff ? `已复制 ${activeTargetLabel} 指令` : `一键复制 ${activeTargetLabel} 指令`}
                    </button>
                  </div>

                  {selectedFormats.includes("短视频") && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)" }}>
                        专业短视频制作平台（黄金时长 {videoDuration}s · {videoAspect} · 含角色锁定 / 逐镜分镜 / 人物对话 / 音效）
                      </div>
                      <div className="handoff-tool-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
                        {VIDEO_PLATFORM_OPTIONS.map((vp) => {
                          const isActive = handoffTargetMode === "video" && videoPlatform === vp.id;
                          return (
                            <button
                              key={vp.id}
                              type="button"
                              className={`handoff-tool-card ${isActive ? "active" : ""}`}
                              onClick={() => {
                                setVideoPlatform(vp.id);
                                setHandoffTargetMode("video");
                              }}
                            >
                              <div className="handoff-tool-name" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                <span>{vp.label}</span>
                                <span className="pill pill-platform" style={{ fontSize: 10 }}>{vp.badge}</span>
                              </div>
                              <div className="handoff-tool-proto">{vp.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="handoff-tool-grid">
                    {AI_HANDOFF_TOOLS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`handoff-tool-card ${handoffTargetMode === "general" && handoffTool === t.id ? "active" : ""}`}
                        onClick={() => {
                          setHandoffTool(t.id);
                          setHandoffTargetMode("general");
                        }}
                      >
                        <div className="handoff-tool-name">{t.label}</div>
                        <div className="handoff-tool-proto">{t.protocol}</div>
                      </button>
                    ))}
                  </div>

                  <pre className="md-preview" style={{ maxHeight: 460 }}>
                    {compiledHandoffPrompt}
                  </pre>
                </div>
              )}

              {/* Tab 2: 微信贴图包 & 漫画/系列漫画分镜 */}
              {resultTab === "visuals" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {activeBrief.result.wechat_stickers ? (
                    <div className="panel">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                          marginBottom: 8,
                        }}
                      >
                        <div className="panel-title" style={{ color: "var(--accent)", margin: 0 }}>
                          微信公众号贴图发布包 · {activeBrief.result.wechat_stickers.pack_theme}
                        </div>
                        {activeBrief.result.wechat_stickers.post_caption && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              const pk = activeBrief.result.wechat_stickers!;
                              const text = `${pk.post_title || ""}\n\n${pk.post_caption || ""}\n\n${(pk.hashtags || []).join(" ")}`.trim();
                              void navigator.clipboard.writeText(text);
                            }}
                          >
                            <Copy size={12.5} /> 复制贴图标题与正文
                          </button>
                        )}
                      </div>

                      {activeBrief.result.wechat_stickers.post_title && (
                        <div className="comic-meta-box" style={{ marginBottom: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong>贴图标题（≤16字）：</strong>
                            <span style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                              {activeBrief.result.wechat_stickers.post_title}
                            </span>
                            <span className="pill pill-platform">
                              {activeBrief.result.wechat_stickers.post_title.length}/16 字
                            </span>
                          </div>
                          {activeBrief.result.wechat_stickers.title_candidates &&
                            activeBrief.result.wechat_stickers.title_candidates.length > 1 && (
                              <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                                <strong>备选标题：</strong>
                                {activeBrief.result.wechat_stickers.title_candidates.join(" ｜ ")}
                              </div>
                            )}
                          {activeBrief.result.wechat_stickers.post_caption && (
                            <pre
                              style={{
                                margin: "8px 0 0",
                                whiteSpace: "pre-wrap",
                                fontFamily: "inherit",
                                fontSize: 12.5,
                                lineHeight: 1.6,
                                color: "var(--ink)",
                              }}
                            >
                              {activeBrief.result.wechat_stickers.post_caption}
                            </pre>
                          )}
                          {activeBrief.result.wechat_stickers.hashtags &&
                            activeBrief.result.wechat_stickers.hashtags.length > 0 && (
                              <div style={{ fontSize: 12, color: "var(--accent)", marginTop: 6 }}>
                                {activeBrief.result.wechat_stickers.hashtags.join(" ")}
                              </div>
                            )}
                        </div>
                      )}

                      <div style={{ fontSize: 12, color: "var(--ink-muted)", marginBottom: 10 }}>
                        视觉规范：{activeBrief.result.wechat_stickers.art_style}
                      </div>
                      <div className="sticker-grid">
                        {activeBrief.result.wechat_stickers.stickers.map((st) => (
                          <div key={st.index} className="sticker-card">
                            <div className="sticker-top">
                              <span className="pill pill-platform">图 {st.index} · {st.emotion}</span>
                              <span style={{ fontWeight: 700, fontSize: 13 }}>“{st.caption_text}”</span>
                            </div>
                            <div className="sticker-prompt">{st.visual_prompt}</div>
                            <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{st.spec}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="empty-state">该历史选题包尚未包含贴图资产，请重新点击上方「生成选题包与精准 AI 指令」。</div>
                  )}

                  {activeBrief.result.comic_series && (
                    <div className="panel">
                      <div className="panel-title" style={{ color: "var(--teal)", marginBottom: 6 }}>
                        漫画与系列漫画分镜 · {activeBrief.result.comic_series.series_title}
                      </div>
                      <div className="comic-meta-box">
                        <div><strong>统一画风：</strong>{activeBrief.result.comic_series.art_style}</div>
                        <div style={{ marginTop: 4 }}><strong>角色一致性锚点：</strong>{activeBrief.result.comic_series.character_sheet}</div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
                        {activeBrief.result.comic_series.episodes.map((ep) => (
                          <div key={ep.episode_no} className="comic-ep-card">
                            <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>{ep.episode_title}</div>
                            <div style={{ fontSize: 12, color: "var(--accent)", margin: "3px 0 8px" }}>
                              开篇钩子：{ep.hook}
                            </div>
                            <div className="comic-panels-grid">
                              {ep.panels.map((p) => (
                                <div key={p.panel_no} className="comic-panel-item">
                                  <div style={{ fontWeight: 700, fontSize: 12 }}>
                                    第 {p.panel_no} 格 · {p.shot_type}
                                  </div>
                                  <div className="sticker-prompt" style={{ marginTop: 4 }}>{p.visual_prompt}</div>
                                  <div style={{ fontSize: 12, marginTop: 4 }}><strong>对白：</strong>{p.dialogue}</div>
                                  {p.narration && (
                                    <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
                                      旁白：{p.narration}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                            {ep.cliffhanger && (
                              <div style={{ fontSize: 12, color: "var(--teal)", marginTop: 8 }}>
                                <strong>连载钩子：</strong>{ep.cliffhanger}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: 5 大渠道分发矩阵 */}
              {resultTab === "channels" && (
                <div className="channel-matrix-grid">
                  {activeBrief.result.channel_matrix && activeBrief.result.channel_matrix.length > 0 ? (
                    activeBrief.result.channel_matrix.map((ch, idx) => (
                      <div key={idx} className="panel channel-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span className="panel-title" style={{ color: "var(--accent)" }}>{ch.channel}</span>
                          <span className="pill pill-category">{ch.format_spec.split(" ")[0]}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 3 }}>{ch.format_spec}</div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 8 }}>{ch.title_or_hook}</div>
                        <div style={{ fontSize: 12.5, color: "var(--ink-secondary)", marginTop: 6, lineHeight: 1.55 }}>
                          {ch.body_outline}
                        </div>
                        <div className="chip-row" style={{ marginTop: 8 }}>
                          {ch.hashtags.map((tag) => (
                            <span key={tag} className="pill pill-platform">{tag}</span>
                          ))}
                        </div>
                        {ch.posting_tip && (
                          <div style={{ fontSize: 11.5, color: "var(--teal)", marginTop: 8 }}>
                            发布策略：{ch.posting_tip}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="empty-state">该历史选题包尚未包含 5 渠道矩阵，请重新点击上方「生成全量素材与 AI 移交包」。</div>
                  )}
                </div>
              )}

              {/* Tab 4: 原有四角色深度洞察 + 公众号/视频号原稿 */}
              {resultTab === "core" && (
                <>
                  <div className="agent-cards-grid">
                    <div className="panel">
                      <div className="panel-title" style={{ color: "var(--accent)", marginBottom: 8 }}>
                        01 · 事实脉络官
                      </div>
                      <ul className="compact-list">
                        {activeBrief.result.fact_check.confirmed_facts.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                      {activeBrief.result.fact_check.unverified_claims.length > 0 && (
                        <div style={{ marginTop: 8, fontSize: 12, color: "var(--danger)" }}>
                          风控提醒：{activeBrief.result.fact_check.unverified_claims[0]}
                        </div>
                      )}
                    </div>

                    <div className="panel">
                      <div className="panel-title" style={{ color: "var(--teal)", marginBottom: 8 }}>
                        02 · 情绪洞察官
                      </div>
                      <div className="chip-row" style={{ marginBottom: 8 }}>
                        {activeBrief.result.emotion_insight.dominant_emotions.map((em) => (
                          <span key={em} className="pill pill-platform">{em}</span>
                        ))}
                      </div>
                      <ul className="compact-list">
                        {activeBrief.result.emotion_insight.audience_pain_points.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-title" style={{ color: "var(--accent)", marginBottom: 8 }}>
                      03 · 深度辩论官（本质判断与 3 个差异化切入角）
                    </div>
                    <p style={{ fontSize: 13, marginBottom: 10 }}>
                      <strong>本质判断：</strong>
                      {activeBrief.result.deep_logic.core_essence}
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                      {activeBrief.result.deep_logic.contrarian_angles.map((a, i) => (
                        <div
                          key={i}
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            background: "var(--bg)",
                            border: "1px solid var(--border)",
                          }}
                        >
                          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                            {a.angle_title}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>{a.thesis}</div>
                          <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                            受众：{a.target_audience}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="agent-cards-grid">
                    <div className="panel">
                      <div className="panel-title" style={{ color: "var(--accent)", marginBottom: 8 }}>
                        04A · 微信公众号深度长文包
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>备选爆款标题：</div>
                      <ol className="compact-list" style={{ paddingLeft: 18 }}>
                        {activeBrief.result.wechat_mp.title_candidates.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ol>
                      <div style={{ fontSize: 12, fontWeight: 600, margin: "10px 0 4px" }}>结构化大纲：</div>
                      {activeBrief.result.wechat_mp.outline.map((sec, i) => (
                        <div key={i} style={{ marginBottom: 6 }}>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{sec.heading}</div>
                          <ul className="compact-list">
                            {sec.key_points.map((pt, j) => (
                              <li key={j}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>

                    <div className="panel">
                      <div className="panel-title" style={{ color: "var(--teal)", marginBottom: 8 }}>
                        04B · 短视频口播脚本（{activeBrief.result.wechat_video.duration_target}）
                      </div>
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 7,
                          background: "var(--teal-soft)",
                          color: "var(--teal)",
                          fontSize: 13,
                          fontWeight: 600,
                          marginBottom: 10,
                        }}
                      >
                        3 秒钩子：{activeBrief.result.wechat_video.hook_3s}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {activeBrief.result.wechat_video.storyboard.map((seg, i) => (
                          <div
                            key={i}
                            style={{
                              padding: 8,
                              borderRadius: 7,
                              border: "1px solid var(--border)",
                              fontSize: 12,
                            }}
                          >
                            <div style={{ fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                              {seg.time_range} · 字幕：{seg.subtitle_highlight}
                            </div>
                            <div style={{ color: "var(--ink-muted)", marginTop: 2 }}>画面：{seg.visual_cue}</div>
                            <div style={{ marginTop: 3 }}>口播：{seg.voiceover}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ marginTop: 10, fontSize: 12, color: "var(--ink-secondary)" }}>
                        <strong>置顶评论引导：</strong>
                        {activeBrief.result.wechat_video.pinned_comment_cta}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
