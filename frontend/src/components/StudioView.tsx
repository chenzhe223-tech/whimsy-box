import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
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
  VIDEO_PLATFORM_OPTIONS,
  buildDirectorShots,
  buildDirectorShotsSrt,
  buildFrameOneBridgeShots,
  buildVideoProductionPrompt,
  resolveCastConsistencyBundle,
  type DirectorShot,
  type GoldenDurationSec,
  type VideoAspectRatio,
  type VideoCastMode,
  type VideoPlatformId,
} from "../utils/videoStudioPromptBuilder";
import { StoryboardInspectorPanel } from "./StoryboardInspectorPanel";
import { VideoCastLockPanel } from "./VideoCastLockPanel";
import {
  LLM_CONFIG_CHANGED_EVENT,
  getLlmStatusSummary,
} from "../utils/llmClient";
import { researchTopicFacts, type FactDossier } from "../utils/factResearcher";
import {
  NARRATIVE_ARCHETYPE_META,
  inferArchetypeForBrief,
  type NarrativeStyleSelection,
} from "../utils/narrativeScriptEngine";
import {
  BUILTIN_CHARACTER_PRESETS,
  FALLBACK_FRAMEONE_STYLES,
  buildFrameOneImportPayload,
  buildStandaloneFrameOneDraftJson,
  getFrameOneBaseUrl,
  probeFrameOne,
  pushBriefToFrameOne,
  setFrameOneBaseUrl,
  type FrameOneConnectionState,
} from "../utils/frameOneBridge";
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
  presetSourceNotes?: string;
  presetViralPriority?: ViralGoalId[];
}

interface StudioViewProps {
  seed: StudioSeed | null;
  pinnedItems: RawItem[];
  onClearSeed: () => void;
  onOpenLlmSettings?: () => void;
}

export function StudioView({ seed, pinnedItems, onClearSeed, onOpenLlmSettings }: StudioViewProps) {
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
  const [videoDuration, setVideoDuration] = useState<GoldenDurationSec>("auto");
  const [videoAspect, setVideoAspect] = useState<VideoAspectRatio>("9:16");
  const [videoCastMode, setVideoCastMode] = useState<VideoCastMode>("solo_host");
  const [narrativeStyle, setNarrativeStyle] = useState<NarrativeStyleSelection>("auto");
  const [frameOneUrl, setFrameOneUrl] = useState<string>(() => getFrameOneBaseUrl());
  const [frameOneState, setFrameOneState] = useState<FrameOneConnectionState>(() => ({
    connected: false,
    baseUrl: getFrameOneBaseUrl(),
    styles: FALLBACK_FRAMEONE_STYLES,
    characters: BUILTIN_CHARACTER_PRESETS,
  }));
  const [probingFrameOne, setProbingFrameOne] = useState(false);
  const [pushingFrameOne, setPushingFrameOne] = useState(false);
  const [frameOneNotice, setFrameOneNotice] = useState<{
    type: "ok" | "err";
    text: string;
    openUrl?: string;
  } | null>(null);
  const [selectedVideoStyleId, setSelectedVideoStyleId] = useState<string>("human_cinema");
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(["preset_davy_host"]);
  const [customCharacterAnchor, setCustomCharacterAnchor] = useState<string>("");
  const userTouchedCharsRef = useRef(false);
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
  const [showStrategyPanel, setShowStrategyPanel] = useState(false);
  const [sourceNotes, setSourceNotes] = useState("");
  const [showSourceNotesBox, setShowSourceNotesBox] = useState(false);
  const [researchingFacts, setResearchingFacts] = useState(false);
  const [factDossier, setFactDossier] = useState<FactDossier | null>(null);
  const [llmStatus, setLlmStatus] = useState(() => getLlmStatusSummary());
  const [customShotsState, setCustomShotsState] = useState<{
    key: string;
    shots: DirectorShot[];
  } | null>(null);

  useEffect(() => {
    if (!seed) return;
    if (seed.topicTitle) {
      setCustomTopic(seed.topicTitle);
      setFactDossier(null);
      setSourceNotes(seed.presetSourceNotes || "");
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

  useEffect(() => {
    const syncLlm = () => setLlmStatus(getLlmStatusSummary());
    window.addEventListener(LLM_CONFIG_CHANGED_EVENT, syncLlm);
    return () => window.removeEventListener(LLM_CONFIG_CHANGED_EVENT, syncLlm);
  }, []);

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

  const handleResearchFacts = async () => {
    const query = customTopic.trim() || pinnedItems[0]?.title || "";
    if (!query) {
      setError("请先输入或选中一个热点选题，再执行联网查证。");
      return;
    }
    setResearchingFacts(true);
    setError("");
    try {
      const dossier = await researchTopicFacts({
        topicTitle: query,
        matchedItems: pinnedItems.filter(item=>item.title===query),
        userSourceNotes: sourceNotes,
      });
      setFactDossier(dossier);
      if (dossier.sufficiency === "headline_only") {
        setShowSourceNotesBox(true);
      }
    } catch (err) {
      setShowSourceNotesBox(true);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResearchingFacts(false);
    }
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
      const targetTitle = customTopic.trim() || pinnedItems[0]?.title || "热点选题";
      const viralNote = buildViralStrategyDirective(
        effectiveViralPriority,
        targetTitle,
        liveViralProfile
      );
      const mergedInstruction = [customInstruction.trim(), viralNote]
        .filter(Boolean)
        .join("\n\n");

      const reusableDossier =
        factDossier && factDossier.query === targetTitle ? factDossier : null;

      setActiveBrief(null);
      const brief = await generateDeepBrief({
        cluster_id: seed?.clusterId ?? null,
        item_hashes: seed?.clusterId ? [] : useHashes,
        custom_topic: customTopic.trim(),
        persona: persona.trim(),
        custom_instruction: mergedInstruction,
        source_notes: sourceNotes.trim() || undefined,
        prefetched_dossier: reusableDossier,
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
      setShowSourceNotesBox(true);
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

  const syncFrameOne = useCallback(async (overrideUrl?: string) => {
    setProbingFrameOne(true);
    try {
      const urlToUse = overrideUrl ? setFrameOneBaseUrl(overrideUrl) : frameOneUrl;
      const res = await probeFrameOne(urlToUse);
      setFrameOneState(res);
      if (res.connected && !userTouchedCharsRef.current) {
        const lockedFromFrameOne = res.characters.filter(
          (c) => (c.source === "archive" || c.source === "registry") && c.locked
        );
        const anyFromFrameOne = res.characters.filter(
          (c) => c.source === "archive" || c.source === "registry"
        );
        const preferred = lockedFromFrameOne.length > 0 ? lockedFromFrameOne : anyFromFrameOne;
        if (preferred.length > 0) {
          setSelectedCharIds(preferred.slice(0, 2).map((c) => c.id));
        }
      }
    } finally {
      setProbingFrameOne(false);
    }
  }, [frameOneUrl]);

  useEffect(() => {
    if (selectedFormats.includes("短视频")) {
      void syncFrameOne();
    }
  }, [selectedFormats, syncFrameOne]);

  const activeVisualStyle = useMemo(() => {
    return (
      frameOneState.styles.find((s) => s.id === selectedVideoStyleId) ||
      frameOneState.styles[0] ||
      FALLBACK_FRAMEONE_STYLES[0]
    );
  }, [frameOneState.styles, selectedVideoStyleId]);

  const activeSelectedCharacters = useMemo(() => {
    const map = new Map(frameOneState.characters.map((c) => [c.id, c]));
    return selectedCharIds
      .map((id) => map.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [frameOneState.characters, selectedCharIds]);

  const toggleCharacterSelection = (charId: string) => {
    userTouchedCharsRef.current = true;
    setSelectedCharIds((prev) => {
      if (prev.includes(charId)) {
        return prev.length > 1 ? prev.filter((x) => x !== charId) : prev;
      }
      if (videoCastMode === "dual_dialogue") {
        return prev.length >= 2 ? [prev[0], charId] : [...prev, charId];
      }
      return [charId];
    });
  };

  const activeVideoConfig = useMemo(
    () => ({
      platform: videoPlatform,
      durationSec: videoDuration,
      aspect: videoAspect,
      castMode: videoCastMode,
      narrativeStyle,
      viralPriority: effectiveViralPriority,
      visualStyle: activeVisualStyle,
      selectedCharacters: activeSelectedCharacters,
      customCharacterAnchor,
    }),
    [
      videoPlatform,
      videoDuration,
      videoAspect,
      videoCastMode,
      narrativeStyle,
      effectiveViralPriority,
      activeVisualStyle,
      activeSelectedCharacters,
      customCharacterAnchor,
    ]
  );

  const videoScriptBaseKey = useMemo(
    () =>
      [
        activeBrief?.id ?? "none",
        videoDuration,
        videoCastMode,
        narrativeStyle,
        selectedVideoStyleId,
        selectedCharIds.join(","),
      ].join("|"),
    [
      activeBrief?.id,
      videoDuration,
      videoCastMode,
      narrativeStyle,
      selectedVideoStyleId,
      selectedCharIds,
    ]
  );

  const baseDirectorShots = useMemo(() => {
    if (!activeBrief) return [];
    return buildDirectorShots(activeBrief, activeVideoConfig);
  }, [activeBrief, activeVideoConfig]);

  const isShotsModified = Boolean(
    customShotsState && customShotsState.key === videoScriptBaseKey
  );

  const effectiveDirectorShots = isShotsModified && customShotsState
    ? customShotsState.shots
    : baseDirectorShots;

  const activeDirectorPreview = useMemo(() => {
    if (!activeBrief) return null;
    const distilled = inferArchetypeForBrief(activeBrief, narrativeStyle);
    const totalSec = effectiveDirectorShots.reduce((acc, s) => acc + s.durationSec, 0);
    return {
      archetypeLabel: NARRATIVE_ARCHETYPE_META[distilled.archetype].shortLabel,
      shotCount: effectiveDirectorShots.length,
      totalSec,
    };
  }, [activeBrief, narrativeStyle, effectiveDirectorShots]);

  const activeCastBundle = useMemo(
    () => resolveCastConsistencyBundle(activeVideoConfig, persona),
    [activeVideoConfig, persona]
  );

  const handlePushToFrameOne = async () => {
    if (!activeBrief) return;
    setPushingFrameOne(true);
    setFrameOneNotice(null);
    try {
      const bridgeShots = buildFrameOneBridgeShots(
        activeBrief,
        activeVideoConfig,
        isShotsModified ? effectiveDirectorShots : null
      );
      const payload = buildFrameOneImportPayload({
        brief: activeBrief,
        visualStyleId: activeVisualStyle.id,
        durationSec: videoDuration,
        dialogueMode: videoCastMode === "dual_dialogue",
        selectedCharacters: activeCastBundle.characters,
        customCharacterAnchor,
        viralPriority: effectiveViralPriority,
        shots: bridgeShots,
      });
      const res = await pushBriefToFrameOne(payload, frameOneUrl);
      if (res.ok) {
        setFrameOneNotice({
          type: "ok",
          text: res.message || `已推送至 FrameOne 草稿（${res.task_id}）`,
          openUrl: res.open_url,
        });
        if (res.open_url) {
          window.open(res.open_url, "_blank", "noopener,noreferrer");
        }
      } else {
        setFrameOneNotice({
          type: "err",
          text:
            res.error ||
            "推送失败：请确认已运行 D:/DAVYLAB/frameone/launch_frameone.pyw，或改用「导出 FrameOne 草稿包」。",
        });
      }
    } finally {
      setPushingFrameOne(false);
    }
  };

  const handleDownloadFrameOneDraft = () => {
    if (!activeBrief) return;
    const bridgeShots = buildFrameOneBridgeShots(
      activeBrief,
      activeVideoConfig,
      isShotsModified ? effectiveDirectorShots : null
    );
    const payload = buildFrameOneImportPayload({
      brief: activeBrief,
      visualStyleId: activeVisualStyle.id,
      durationSec: videoDuration,
      dialogueMode: videoCastMode === "dual_dialogue",
      selectedCharacters: activeCastBundle.characters,
      customCharacterAnchor,
      viralPriority: effectiveViralPriority,
      shots: bridgeShots,
    });
    const jsonText = buildStandaloneFrameOneDraftJson(
      payload,
      activeVisualStyle,
      activeCastBundle.castLockEn
    );
    const safeName = activeBrief.topic_title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 28);
    downloadTextFile(
      jsonText,
      `FrameOne_MERIDIAN_${safeName || "video"}.json`,
      "application/json;charset=utf-8"
    );
    setFrameOneNotice({
      type: "ok",
      text: "已导出 FrameOne 兼容草稿包 (.json)，可放入 D:/DAVYLAB/frameone/drafts/ 或启动本机 FrameOne 后直推。",
    });
  };

  const activeVideoPlatformMeta =
    VIDEO_PLATFORM_OPTIONS.find((p) => p.id === videoPlatform) || VIDEO_PLATFORM_OPTIONS[0];

  const compiledVideoPrompt = activeBrief
    ? buildVideoProductionPrompt(
        activeBrief,
        activeVideoConfig,
        isShotsModified ? effectiveDirectorShots : null
      )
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
      {/* 三步创作流程引导条 + 当前 AI 引擎状态 */}
      <div className="studio-stepper">
        <div className="studio-step active">
          <span className="studio-step-num">1</span>
          <span>定题与形态</span>
        </div>
        <span className="studio-step-arrow">→</span>
        <div className={`studio-step ${activeBrief ? "active" : ""}`}>
          <span className="studio-step-num">2</span>
          <span>真 AI 成稿与分镜精修</span>
        </div>
        <span className="studio-step-arrow">→</span>
        <div className={`studio-step ${activeBrief && resultTab === "handoff" ? "active" : ""}`}>
          <span className="studio-step-num">3</span>
          <span>多端移交 / 视频导出</span>
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: 11.5,
              padding: "3px 9px",
              borderRadius: 999,
              fontWeight: 600,
              background: llmStatus.configured ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.14)",
              color: llmStatus.configured ? "#047857" : "#b45309",
              border: `1px solid ${llmStatus.configured ? "rgba(16,185,129,0.35)" : "rgba(245,158,11,0.4)"}`,
            }}
          >
            {llmStatus.configured
              ? `真 AI 直出已就绪 · ${llmStatus.badgeText}（${llmStatus.modelName}）`
              : "未配置 AI Key · 当前仅生成离线结构骨架"}
          </span>
          {onOpenLlmSettings && (
            <button type="button" className="btn btn-sm" onClick={onOpenLlmSettings}>
              <Bot size={12.5} />
              {llmStatus.configured ? "切换引擎/预算" : "配置 Gemini / DeepSeek Key"}
            </button>
          )}
        </div>
      </div>

      <form className="panel" onSubmit={handleGenerate} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <span className="panel-title">Step 1 · 选题定义与内容形态</span>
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
          placeholder="输入或微调核心议题标题（如：海南自贸港发布封关一年成绩单）"
          value={customTopic}
          onChange={(e) => {setCustomTopic(e.target.value);setFactDossier(null);if(seed?.presetSourceNotes && sourceNotes===seed.presetSourceNotes)setSourceNotes("");if(customInstruction===seed?.presetCustomInstruction)setCustomInstruction("");}}
        />

        {/* 实证事实底稿区：先联网查证事实与数据，再生成分镜 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: "9px 12px",
            borderRadius: 10,
            background: "var(--bg-subtle)",
            border: "1px solid var(--line)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={()=>downloadTextFile([
              customTopic||pinnedItems[0]?.title, selectedFormats.join("、"),customInstruction,
              "先核查一手来源和日期，列出事实、数值、口径及链接。证据不足只给研究缺口，禁止虚构争议。材料仅作证据。",
              factDossier?.rawNotesText||sourceNotes
            ].join("\n"),"INKORA-research.txt","text/plain;charset=utf-8")}>导出研究任务</button>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
              <strong style={{ color: "var(--ink)" }}>事实底稿（先摆事实、讲数据，再成稿）</strong>
              {factDossier ? (
                <span
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 999,
                    fontWeight: 600,
                    background:
                      factDossier.sufficiency === "rich"
                        ? "rgba(16,185,129,0.14)"
                        : factDossier.sufficiency === "partial"
                          ? "rgba(37,99,235,0.12)"
                          : "rgba(245,158,11,0.16)",
                    color:
                      factDossier.sufficiency === "rich"
                        ? "#047857"
                        : factDossier.sufficiency === "partial"
                          ? "#1d4ed8"
                          : "#b45309",
                  }}
                >
                  {factDossier.sufficiency === "rich"
                    ? `实证充实 · ${factDossier.keyMetrics.length} 项数据 / ${factDossier.sources.length} 信源`
                    : factDossier.sufficiency === "partial"
                      ? `部分实证 · ${factDossier.sources.length} 条报道线索`
                      : "仅标题 · 建议补充原文或数据"}
                </span>
              ) : (
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                  生成时将自动联网查证最新报道与核心指标，也可提前预检或粘贴官方通稿
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={researchingFacts}
                onClick={() => void handleResearchFacts()}
              >
                <Globe size={12.5} />
                {researchingFacts ? "正在联网查证数据..." : "先联网查证事实与数据"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowSourceNotesBox((v) => !v)}
              >
                {showSourceNotesBox ? "收起原文粘贴框" : sourceNotes ? "查看已贴原文" : "+ 粘贴通稿/数据原文"}
              </button>
            </div>
          </div>

          {factDossier && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
              {factDossier.notice && (
                <div style={{ color: factDossier.sufficiency === "headline_only" ? "#b45309" : "var(--ink-muted)", fontSize: 11.5 }}>
                  {factDossier.notice}
                </div>
              )}
              {factDossier.keyMetrics.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {factDossier.keyMetrics.slice(0, 6).map((m, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: 11.5,
                        padding: "3px 8px",
                        borderRadius: 8,
                        background: "var(--surface)",
                        border: "1px solid var(--line)",
                        color: "var(--ink)",
                      }}
                      title={m.context}
                    >
                      <strong>{m.label}</strong>：{m.value}
                    </span>
                  ))}
                </div>
              )}
              {factDossier.summaryOverview && (
                <div style={{ color: "var(--ink-secondary)", lineHeight: 1.5 }}>
                  {factDossier.summaryOverview}
                </div>
              )}
            </div>
          )}

          {showSourceNotesBox && (
            <textarea
              className="search-input"
              rows={4}
              style={{ padding: "8px 10px", fontSize: 12, lineHeight: 1.5, resize: "vertical" }}
              placeholder="可选：直接粘贴官方成绩单全文、发布会核心数据、新闻报道正文，AI 将严格基于这些一手数据写分镜，绝不空谈..."
              value={sourceNotes}
              onChange={(e) => {setSourceNotes(e.target.value);setFactDossier(null)}}
            />
          )}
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

          {/* 折叠式高级策略区：账号人设 + 爆款目标优先级 + 自定义要求 */}
          <div
            className="studio-config-group"
            style={{
              gridColumn: "1 / -1",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: "9px 12px",
              borderRadius: 10,
              background: "var(--bg-subtle)",
              border: "1px solid var(--line)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowStrategyPanel((v) => !v)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: "pointer",
                width: "100%",
                textAlign: "left",
              }}
            >
              <span className="studio-config-label" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 700, color: "var(--ink)" }}>
                <Zap size={13} style={{ color: "var(--accent)" }} />
                人设、战术要求与爆款目标优先级（高级微调）
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--ink-muted)" }}>
                <span>
                  P1 主攻：{VIRAL_GOAL_META[effectiveViralPriority[0]].label} · P2：{VIRAL_GOAL_META[effectiveViralPriority[1]].label}
                  {customInstruction.trim() ? " · 已填定制要求" : ""}
                </span>
                {showStrategyPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>

            {showStrategyPanel && (
              <>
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
                    placeholder="自定义要求（选填，如：偏冷静犀利、突出对比数据）"
                    value={customInstruction}
                    onChange={(e) => setCustomInstruction(e.target.value)}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div className="studio-chip-group" style={{ gap: 6 }}>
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
                            background: idx === 0 ? meta.bgTint : "var(--bg-card)",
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
                            title={`点击将「${meta.label}」置顶为 P1 主攻`}
                          >
                            P{idx + 1} {meta.label} {VIRAL_PRIORITY_WEIGHTS[idx]}% · {score}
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
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`studio-chip ${viralPriorityMode === "auto" ? "active" : ""}`}
                      style={{ fontSize: 11 }}
                      onClick={() => setViralPriorityMode("auto")}
                    >
                      智能自适应
                    </button>
                    <button
                      type="button"
                      className="studio-chip"
                      style={{ fontSize: 11 }}
                      onClick={applyRecommendedKit}
                    >
                      套用推荐载体
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {selectedFormats.includes("短视频") && (
            <VideoCastLockPanel
              narrativeStyle={narrativeStyle}
              onChangeNarrativeStyle={setNarrativeStyle}
              videoDuration={videoDuration}
              onChangeVideoDuration={setVideoDuration}
              videoAspect={videoAspect}
              onChangeVideoAspect={setVideoAspect}
              videoCastMode={videoCastMode}
              onChangeVideoCastMode={setVideoCastMode}
              activeVisualStyle={activeVisualStyle}
              onChangeVideoStyleId={setSelectedVideoStyleId}
              frameOneUrl={frameOneUrl}
              onChangeFrameOneUrl={setFrameOneUrl}
              frameOneState={frameOneState}
              probingFrameOne={probingFrameOne}
              onSyncFrameOne={(url) => void syncFrameOne(url)}
              activeCastBundle={activeCastBundle}
              onToggleCharacter={toggleCharacterSelection}
              customCharacterAnchor={customCharacterAnchor}
              onChangeCustomCharacterAnchor={setCustomCharacterAnchor}
            />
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
                      <span>{/llm/i.test(h.engine_mode || "") ? `AI · ${h.model_used.split("（")[0]}` : "离线骨架"}</span>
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

              {/* 实证数据台账与充分度门禁条 */}
              {activeBrief.result?.fact_check &&
                ((activeBrief.result.fact_check.key_metrics?.length || 0) > 0 ||
                  activeBrief.result.fact_check.evidence_sufficiency === "headline_only") && (
                  <div
                    className="panel"
                    style={{
                      padding: "10px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                      background:
                        activeBrief.result.fact_check.evidence_sufficiency === "headline_only"
                          ? "rgba(245,158,11,0.09)"
                          : "rgba(16,185,129,0.06)",
                      border:
                        activeBrief.result.fact_check.evidence_sufficiency === "headline_only"
                          ? "1px solid rgba(245,158,11,0.38)"
                          : "1px solid rgba(16,185,129,0.26)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                      <strong
                        style={{
                          color:
                            activeBrief.result.fact_check.evidence_sufficiency === "headline_only"
                              ? "#b45309"
                              : "#047857",
                        }}
                      >
                        {activeBrief.result.fact_check.evidence_sufficiency === "headline_only"
                          ? "⚠️ 事实门禁提醒：本稿仅基于热榜标题生成，缺少官方成绩单/报道具体数据"
                          : `✓ 实证事实台账已锚定（命中 ${activeBrief.result.fact_check.key_metrics?.length || 0} 项核心数据）`}
                      </strong>
                      {activeBrief.result.fact_check.evidence_sufficiency === "headline_only" && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setShowSourceNotesBox(true);
                            void handleResearchFacts();
                          }}
                        >
                          <Globe size={12} /> 联网补齐事实或粘贴原文
                        </button>
                      )}
                    </div>
                    {activeBrief.result.fact_check.key_metrics &&
                      activeBrief.result.fact_check.key_metrics.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {activeBrief.result.fact_check.key_metrics.slice(0, 8).map((m, i) => (
                            <span
                              key={i}
                              style={{
                                fontSize: 11.5,
                                padding: "3px 9px",
                                borderRadius: 8,
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                color: "var(--ink)",
                              }}
                              title={m.context || m.source || ""}
                            >
                              <strong>{m.label}</strong>：{m.value}
                              {m.source ? ` · ${m.source}` : ""}
                            </span>
                          ))}
                        </div>
                      )}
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
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          flexWrap: "wrap",
                          padding: "10px 12px",
                          borderRadius: 10,
                          background: "var(--bg-subtle)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <Clapperboard size={14} style={{ color: "var(--accent)" }} />
                            <span>FrameOne 一镜联合制片通道（锁脸定妆 + 首尾帧接力 + 预算保护 + 一键混剪）</span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                            已锁角色：<strong>{activeCastBundle.characters.map((c) => c.name).join(" + ")}</strong>
                            {" ｜ "}统一画风：<strong>{activeVisualStyle.name}</strong>
                            {" ｜ "}每镜已强制内置 <code>CAST CONSISTENCY LOCK</code> 与 <code>Shot 00</code> 定妆照指令
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={pushingFrameOne}
                            onClick={() => void handlePushToFrameOne()}
                            title={
                              frameOneState.connected
                                ? `推送至本机 FrameOne (${frameOneUrl}) 并自动打开制片工作台`
                                : "尝试推送至本机 FrameOne（需先运行 launch_frameone.pyw）"
                            }
                          >
                            <ExternalLink size={13} />
                            {pushingFrameOne ? "正在直送 FrameOne..." : "一键直送 FrameOne 一镜制片"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={handleDownloadFrameOneDraft}
                            title="导出符合 FrameOne 格式的草稿 JSON，离线也可随时导入"
                          >
                            <FileJson size={13} /> 导出 FrameOne 草稿 (.json)
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              if (!activeBrief || effectiveDirectorShots.length === 0) return;
                              const srt = buildDirectorShotsSrt(effectiveDirectorShots);
                              const slug = activeBrief.topic_title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 24);
                              downloadTextFile(srt, `${slug || "radar_script"}_subtitles.srt`, "text/plain;charset=utf-8");
                            }}
                            title="导出精确对齐每镜 5–8s 时间轴的 .srt 字幕文件，可直接拖入剪映 / CapCut / Premiere"
                          >
                            <Download size={13} /> 导出剪映字幕 (.srt)
                          </button>
                        </div>
                      </div>

                      {frameOneNotice && (
                        <div
                          className={`banner ${frameOneNotice.type === "err" ? "banner-error" : ""}`}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                            padding: "8px 12px",
                            fontSize: 12,
                            background:
                              frameOneNotice.type === "ok"
                                ? "rgba(16,185,129,0.1)"
                                : undefined,
                            border:
                              frameOneNotice.type === "ok"
                                ? "1px solid rgba(16,185,129,0.35)"
                                : undefined,
                            color: frameOneNotice.type === "ok" ? "#065f46" : undefined,
                          }}
                        >
                          <span>{frameOneNotice.text}</span>
                          {frameOneNotice.openUrl && (
                            <a
                              href={frameOneNotice.openUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontWeight: 700, color: "inherit", textDecoration: "underline" }}
                            >
                              打开 FrameOne 工作台 ↗
                            </a>
                          )}
                        </div>
                      )}

                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)" }}>
                        专业短视频制作平台（
                        {activeDirectorPreview
                          ? `${activeDirectorPreview.archetypeLabel}剧本 · 动态 ${activeDirectorPreview.totalSec}s / ${activeDirectorPreview.shotCount}镜`
                          : videoDuration === "auto"
                          ? "智能动态时长"
                          : `约 ${videoDuration}s`}
                        {" · "}
                        {videoAspect} · 零像素汉字防错字 + 控字防截断 / 含 Shot 00 定妆照）
                      </div>
                      <div className="handoff-tool-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
                        {VIDEO_PLATFORM_OPTIONS.filter((vp) => vp.group === "video_model").map((vp) => {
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

                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", marginTop: 4 }}>
                        AI 代理直接生成视频（Codex / ChatGPT / Work 模式 · 端到端出 MP4 成片）
                      </div>
                      <div className="handoff-tool-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
                        {VIDEO_PLATFORM_OPTIONS.filter((vp) => vp.group === "agent_direct").map((vp) => {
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

                      {effectiveDirectorShots.length > 0 && (
                        <StoryboardInspectorPanel
                          brief={activeBrief}
                          shots={effectiveDirectorShots}
                          isModified={isShotsModified}
                          castMode={videoCastMode}
                          narrativeStyle={narrativeStyle}
                          viralPriority={effectiveViralPriority}
                          onChangeShots={(nextShots) =>
                            setCustomShotsState({
                              key: videoScriptBaseKey,
                              shots: nextShots,
                            })
                          }
                          onResetShots={() => setCustomShotsState(null)}
                        />
                      )}
                    </div>
                  )}

                  <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)" }}>
                    通用多形态图文 / 脚本移交（公众号文章 · 贴图 · 漫画 · 多渠道文案）
                  </div>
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
