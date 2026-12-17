import type { TopicBrief } from "../types/api";
import {
  BUILTIN_CHARACTER_PRESETS,
  FALLBACK_FRAMEONE_STYLES,
  type FrameOneBridgeShotInput,
  type FrameOneCharacter,
  type FrameOneVisualStyle,
} from "./frameOneBridge";
import {
  VIRAL_GOAL_META,
  normalizePriorityOrder,
  type ViralGoalId,
} from "./viralEngine";
import {
  NARRATIVE_ARCHETYPE_META,
  buildNarrativeBeatBlueprints,
  countSpokenChars,
  estimateSpokenDurationSec,
  inferArchetypeForBrief,
  maxSafeCharsForSlot,
  recommendedSlotSecForLine,
  splitSpokenLineToBudget,
  type NarrativeArchetypeId,
  type NarrativeStyleSelection,
} from "./narrativeScriptEngine";

export type VideoPlatformId =
  | "google_flow"
  | "jimeng_kling"
  | "sora_runway"
  | "codex_video"
  | "chatgpt_video"
  | "work_mode_video";
export type VideoPlatformGroup = "video_model" | "agent_direct";
export type GoldenDurationSec = "auto" | 24 | 30 | 32 | 45 | 48 | 60 | 64;
export type VideoAspectRatio = "9:16" | "16:9";
export type VideoCastMode = "solo_host" | "dual_dialogue" | "cinematic_narration";

export interface VideoProductionConfig {
  platform: VideoPlatformId;
  durationSec: GoldenDurationSec;
  aspect: VideoAspectRatio;
  castMode: VideoCastMode;
  narrativeStyle?: NarrativeStyleSelection;
  viralPriority?: ViralGoalId[];
  visualStyle?: FrameOneVisualStyle | null;
  selectedCharacters?: FrameOneCharacter[];
  customCharacterAnchor?: string;
}

export const VIDEO_PLATFORM_OPTIONS: Array<{
  id: VideoPlatformId;
  group: VideoPlatformGroup;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    id: "google_flow",
    group: "video_model",
    label: "Google Flow (Veo 3)",
    badge: "首选推荐",
    desc: "Ingredients 角色锁定 + Scenebuilder 动态连贯分镜 + 原生同步对白与音效",
  },
  {
    id: "jimeng_kling",
    group: "video_model",
    label: "即梦 / 可灵 (Kling)",
    badge: "中文爆款",
    desc: "主体参考图锁定 + 中文首尾帧/运镜控制 + 对口型台词与剪映字幕轴",
  },
  {
    id: "sora_runway",
    group: "video_model",
    label: "Sora / Runway Gen-4",
    badge: "电影质感",
    desc: "英文电影级连贯镜头 Prompt + 摄影机运镜参数 + 独立配音/音效脚本",
  },
  {
    id: "codex_video",
    group: "agent_direct",
    label: "Codex 直接出片",
    badge: "代码成片",
    desc: "结构化分镜 JSON + TTS 音频实测定长防截断 + FFmpeg 一键渲染 1080p MP4",
  },
  {
    id: "chatgpt_video",
    group: "agent_direct",
    label: "ChatGPT 直接出片",
    badge: "对话直出",
    desc: "Python 沙盒即时合成可下载 MP4/SRT + GPT Image 定妆锁脸与 Sora 双通道",
  },
  {
    id: "work_mode_video",
    group: "agent_direct",
    label: "Work 模式直出视频",
    badge: "Work SOP",
    desc: "WorkBuddy / 桌面代理阶段式全自动出片（环境自检→配音定锚→锁脸合成→验收交付）",
  },
];

export const GOLDEN_DURATION_OPTIONS: Array<{
  sec: GoldenDurationSec;
  label: string;
  shots: string;
  fit: string;
}> = [
  { sec: "auto", label: "智能适配 · 按剧本完整度定长 (推荐)", shots: "动态", fit: "根据题材与台词字数自动配镜定长，绝不截断" },
  { sec: 24, label: "约 24–30秒 · 极速冲突档", shots: "4镜", fit: "快讯/反转短评，单镜 5–8s 精准控字" },
  { sec: 32, label: "约 32–40秒 · 紧凑高完播档", shots: "5镜", fit: "社会热点/文娱爆梗，起承转合干脆利落" },
  { sec: 48, label: "约 42–50秒 · 完整叙事档", shots: "6镜", fit: "法理故事/AI实测，完整叙述不赶语速" },
  { sec: 64, label: "约 56–64秒 · 深度延展档", shots: "8镜", fit: "深度拆解/周期对照，适合高收藏转发" },
];

export const VIDEO_CAST_OPTIONS: Array<{ id: VideoCastMode; label: string }> = [
  { id: "solo_host", label: "单人出镜口播" },
  { id: "dual_dialogue", label: "双人对话访谈" },
  { id: "cinematic_narration", label: "电影感剧情旁白" },
];

export interface DialogueLine {
  speaker: string;
  tone: string;
  line: string;
}

export interface DirectorShot {
  shotNo: number;
  timeRange: string;
  durationSec: number;
  spokenChars: number;
  estSpokenSec: number;
  pacingBadge: string;
  archetypeId?: NarrativeArchetypeId;
  beat: string;
  cameraZh: string;
  cameraEn: string;
  visualZh: string;
  visualEn: string;
  dialogue: DialogueLine[];
  sfxAndBgm: string;
  onScreenText: string;
  factAnchor?: string;
  dataOverlay?: string;
  transition: string;
}

const PROMINENT_PERSON_SAFE_MAP: Record<string, string> = {
  巴菲特:
    "a wise elderly American financial mentor in his late 70s with neatly combed silver hair, thin glasses, tailored charcoal tweed suit",
  "warren buffett":
    "a wise elderly American financial mentor in his late 70s with neatly combed silver hair, thin glasses, tailored charcoal tweed suit",
  马斯克:
    "an intense tech visionary in his early 50s with short dark hair, minimalist black bomber jacket",
  "elon musk":
    "an intense tech visionary in his early 50s with short dark hair, minimalist black bomber jacket",
  黄仁勋:
    "a charismatic Asian-American tech founder in his early 60s with silver-streaked hair, sleek black leather jacket",
  "jensen huang":
    "a charismatic Asian-American tech founder in his early 60s with silver-streaked hair, sleek black leather jacket",
  乔布斯:
    "a minimalist Silicon Valley product designer in his 50s with round rimless glasses, black mock turtleneck",
  "steve jobs":
    "a minimalist Silicon Valley product designer in his 50s with round rimless glasses, black mock turtleneck",
};

const FLOW_SAFETY_PAIRS: Array<[RegExp, string]> = [
  [/性张力|充满性张力/g, "自信迷人、极具镜头感"],
  [/性感|妩媚|撩人/g, "优雅时尚"],
  [/sexual tension|sensual|seductive|sexy/gi, "charismatic and confident screen presence"],
];

export function sanitizeFlowText(input: string): string {
  let out = (input || "").trim();
  if (!out) return "";
  for (const [k, safe] of Object.entries(PROMINENT_PERSON_SAFE_MAP)) {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), safe);
  }
  for (const [pat, safe] of FLOW_SAFETY_PAIRS) {
    out = out.replace(pat, safe);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

export interface CastConsistencyBundle {
  leadName: string;
  coHostName: string;
  characters: FrameOneCharacter[];
  style: FrameOneVisualStyle;
  styleLockEn: string;
  castLockEn: string;
  castSummaryZh: string[];
  castSummaryEn: string[];
  shot00PortraitPromptEn: string;
  avatarUrls: string[];
}

export function resolveCastConsistencyBundle(
  config: VideoProductionConfig,
  persona: string
): CastConsistencyBundle {
  const style =
    config.visualStyle ||
    FALLBACK_FRAMEONE_STYLES.find((s) => s.id === "human_cinema") ||
    FALLBACK_FRAMEONE_STYLES[0];

  const picked = (config.selectedCharacters || []).filter(
    (c) => c && (c.name || c.visual_anchor)
  );
  const customAnchor = sanitizeFlowText(config.customCharacterAnchor || "");

  let resolvedChars: FrameOneCharacter[] = [...picked];
  if (resolvedChars.length === 0) {
    if (config.castMode === "dual_dialogue") {
      resolvedChars = [BUILTIN_CHARACTER_PRESETS[0], BUILTIN_CHARACTER_PRESETS[1]];
    } else if (config.castMode === "cinematic_narration") {
      resolvedChars = [BUILTIN_CHARACTER_PRESETS[2]];
    } else {
      resolvedChars = [BUILTIN_CHARACTER_PRESETS[0]];
    }
  } else if (config.castMode === "dual_dialogue" && resolvedChars.length === 1) {
    const fallbackCo =
      BUILTIN_CHARACTER_PRESETS.find((c) => c.id !== resolvedChars[0].id) ||
      BUILTIN_CHARACTER_PRESETS[1];
    resolvedChars = [resolvedChars[0], fallbackCo];
  }

  const leadName = (resolvedChars[0]?.name || "Davy").split("（")[0].trim() || "Davy";
  const coHostName =
    (resolvedChars[1]?.name || "Mimi").split("（")[0].trim() || "Mimi";

  const specLinesEn: string[] = [];
  const summaryZh: string[] = [];

  resolvedChars.slice(0, 2).forEach((ch, idx) => {
    const roleTag = idx === 0 ? "Lead Character" : "Co-Host Character";
    const cleanName = ch.name.split("（")[0].trim();
    const safeAnchor = sanitizeFlowText(ch.visual_anchor || ch.name);
    specLinesEn.push(`${roleTag} (${cleanName}): ${safeAnchor}`);
    summaryZh.push(
      `${idx === 0 ? "锁定主角" : "锁定搭档"}「${ch.name}」：${
        ch.outfit || ch.hair
          ? `${ch.gender ? ch.gender + " · " : ""}${ch.hair || ""} · ${ch.outfit || ""}`
          : ch.visual_anchor
      }`
    );
  });

  if (customAnchor) {
    specLinesEn.unshift(`Custom Appearance Override: ${customAnchor}`);
    summaryZh.unshift(`自定义外貌强锁：${customAnchor}`);
  }

  const aspectEn =
    config.aspect === "9:16"
      ? "9:16 vertical mobile cinema frame"
      : "16:9 widescreen cinema frame";
  const styleLockEn = sanitizeFlowText(
    `${style.flow_style_suffix.replace(/,?\s*9:16 vertical/gi, "")}, ${aspectEn}, consistent studio lighting and color grading across all shots`
  );

  const castLockEn = sanitizeFlowText(
    `CAST CONSISTENCY LOCK (STRICTLY IDENTICAL face, age, hairstyle, skin tone, eyewear, and exact fixed wardrobe across EVERY shot — ZERO face swap or outfit drift): ${specLinesEn.join(
      " | "
    )}.`
  );

  const setDescZh = `视觉风格皮肤：「${style.name}」（${style.desc}）｜ 人设基调：${
    persona || "深度理性观察者"
  }`;
  summaryZh.push(setDescZh);

  const shot00PortraitPromptEn = sanitizeFlowText(
    `Character Reference Portrait (Ingredients Master Sheet, NO text, NO watermark): Front-facing medium close-up and 3/4 view portrait of ${specLinesEn.join(
      " and "
    )}. Clean neutral editorial studio backdrop matching ${styleLockEn}. Razor-sharp facial features, consistent hairstyle and exact wardrobe details for multi-shot video character locking.`
  );

  const avatarUrls = resolvedChars
    .map((c) => c.avatar_url || "")
    .filter(Boolean);

  return {
    leadName,
    coHostName,
    characters: resolvedChars,
    style,
    styleLockEn,
    castLockEn,
    castSummaryZh: summaryZh,
    castSummaryEn: [
      ...specLinesEn,
      `Visual Style Lock (${style.name}): ${styleLockEn}`,
    ],
    shot00PortraitPromptEn,
    avatarUrls,
  };
}

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function buildDirectorShots(
  brief: TopicBrief,
  config: VideoProductionConfig
): DirectorShot[] {
  const castBundle = resolveCastConsistencyBundle(
    config,
    brief.persona || "深度理性观察者"
  );
  const lead = castBundle.leadName;
  const coHost = castBundle.coHostName;
  const distilled = inferArchetypeForBrief(brief, config.narrativeStyle || "auto");
  const archetypeMeta = NARRATIVE_ARCHETYPE_META[distilled.archetype];
  const allBlueprints = buildNarrativeBeatBlueprints(distilled, lead);

  const byRole = (role: string) => allBlueprints.find((b) => b.role === role);
  const pickRoles = (roles: string[]) =>
    roles
      .map((r) => byRole(r))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Decide narrative arc length based on dynamic "auto" or user's preferred runtime tier.
  let chosenBlueprints: typeof allBlueprints;
  if (config.castMode === "dual_dialogue") {
    // Dual dialogue splits each beat into 2 alternating single-speaker shots (Q -> A),
    // so 3~5 exchanges already deliver a rich, natural 6~10 shot conversation without rushing!
    if (config.durationSec === "auto") {
      chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "cta"]);
    } else if (config.durationSec <= 30) {
      chosenBlueprints = pickRoles(["hook", "turn", "cta"]);
    } else if (config.durationSec <= 36) {
      chosenBlueprints = pickRoles(["hook", "fact", "turn", "cta"]);
    } else if (config.durationSec <= 50) {
      chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "cta"]);
    } else {
      chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "action", "cta"]);
    }
  } else if (config.durationSec === "auto") {
    const autoRoles =
      archetypeMeta.defaultTargetShots <= 5
        ? ["hook", "fact", "conflict", "action", "cta"]
        : ["hook", "fact", "conflict", "turn", "action", "cta"];
    chosenBlueprints = pickRoles(autoRoles);
  } else if (config.durationSec <= 30) {
    chosenBlueprints = pickRoles(["hook", "fact", "turn", "cta"]);
  } else if (config.durationSec <= 36) {
    chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "cta"]);
  } else if (config.durationSec <= 50) {
    chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "action", "cta"]);
  } else {
    chosenBlueprints = pickRoles(["hook", "fact", "conflict", "turn", "deep_a", "deep_b", "action", "cta"]);
  }

  // Per-clip spoken character budget: Flow (Veo 3) clips max 8s -> safe <= 20 spoken chars (~6.4s spoken + 1.6s breathing room)
  const slotMaxSec = 8;
  const maxCharsPerClip = maxSafeCharsForSlot(slotMaxSec);

  const rawShots: Array<Omit<DirectorShot, "shotNo" | "timeRange">> = [];

  const pushSingleSpeakerShot = (params: {
    speaker: string;
    speakerSubjectEn: string;
    tone: string;
    line: string;
    beat: string;
    cameraZh: string;
    cameraEn: string;
    visualZh: string;
    visualEn: string;
    sfxAndBgm: string;
    onScreenText: string;
    factAnchor?: string;
    dataOverlay?: string;
    transition: string;
  }) => {
    const chunks = splitSpokenLineToBudget(params.line, maxCharsPerClip);
    chunks.forEach((chunk, chunkIdx) => {
      const spokenChars = countSpokenChars(chunk);
      const estSpokenSec = estimateSpokenDurationSec(chunk);
      // Dynamically allocate 5s / 6s / 7s / 8s matching THIS shot's actual spoken line!
      const durationSec = recommendedSlotSecForLine(chunk, 5, slotMaxSec);
      const marginSec = Number(Math.max(0.4, durationSec - estSpokenSec).toFixed(1));
      const pacingBadge = `${spokenChars} 字 · 预计读时 ${estSpokenSec}s / 分配 ${durationSec}s 镜（留白 ${marginSec}s，讲完不截断）`;

      const visualLineEn =
        chunkIdx === 0
          ? `${params.speakerSubjectEn}. ${params.visualEn}. ${archetypeMeta.visualMoodEn}.`
          : `${params.speakerSubjectEn} continues speaking seamlessly with a subtle closer framing shift. ${params.visualEn}. ${archetypeMeta.visualMoodEn}.`;

      rawShots.push({
        durationSec,
        spokenChars,
        estSpokenSec,
        pacingBadge,
        archetypeId: distilled.archetype,
        beat: chunks.length > 1 ? `${params.beat}（${chunkIdx + 1}/${chunks.length}）` : params.beat,
        cameraZh: chunkIdx === 0 ? params.cameraZh : `${params.cameraZh}（平滑递进续镜）`,
        cameraEn: chunkIdx === 0 ? params.cameraEn : `Tighter continuation of ${params.cameraEn}`,
        visualZh: params.visualZh,
        visualEn: visualLineEn,
        dialogue: [{ speaker: params.speaker, tone: params.tone, line: chunk }],
        sfxAndBgm: params.sfxAndBgm,
        onScreenText: params.onScreenText,
        factAnchor: params.factAnchor,
        dataOverlay: params.dataOverlay,
        transition: chunkIdx < chunks.length - 1 ? "动作顺接（保持同一场景无缝续讲）" : params.transition,
      });
    });
  };

  // Prefer genuine LLM-generated storyboard segments over static templates!
  const llmStoryboard = brief.result?.wechat_video?.storyboard || [];
  const isLlmGeneratedBrief =
    /llm/i.test(brief.engine_mode || "") && llmStoryboard.length >= 3;

  if (isLlmGeneratedBrief) {
    const cameraCycle: Array<{ zh: string; en: string; transition: string }> = [
      {
        zh: "近景轻推（Medium close-up），眼神真诚直视镜头",
        en: "Medium close-up, gentle slow push-in, direct authentic eye contact, 50mm f/1.8",
        transition: "干脆硬切切入事实展开",
      },
      {
        zh: "中景稳态平拍（Balanced medium shot），手势自然叙述",
        en: "Balanced medium shot, steady tripod framing, open natural hand gestures",
        transition: "镜头微推进入核心冲突",
      },
      {
        zh: "中近景微侧切（Tight medium angle），加强情绪对比",
        en: "Tight medium shot with slight 15-degree angle shift, crisp facial focus",
        transition: "动作顺接切入深度判断",
      },
      {
        zh: "半身推镜（Measured medium push-in），神态冷静笃定",
        en: "Measured medium push-in, poised clear hand gesture, balanced editorial studio light",
        transition: "平切至现实参考",
      },
      {
        zh: "近景平视（Warm eye-level close-up），真诚务实沟通",
        en: "Warm eye-level close-up, soft natural fill light, sincere grounded expression",
        transition: "平稳拉远进入互动收尾",
      },
      {
        zh: "中景缓慢拉远（Slow pull-back），自然微笑互动留白",
        en: "Smooth slow pull-back to relaxed medium shot, warm inviting smile straight to lens",
        transition: "自然淡出留白 0.5 秒",
      },
    ];
    const targetLimit =
      config.durationSec === "auto"
        ? llmStoryboard.length
        : config.durationSec <= 30
          ? Math.min(4, llmStoryboard.length)
          : config.durationSec <= 40
            ? Math.min(5, llmStoryboard.length)
            : llmStoryboard.length;

    const pickedSegs = llmStoryboard.slice(0, targetLimit);
    pickedSegs.forEach((seg, idx) => {
      const cam = cameraCycle[idx % cameraCycle.length];
      const isLast = idx === pickedSegs.length - 1;
      const isFirst = idx === 0;
      const beatLabel =
        seg.beat_type?.trim() ||
        (isFirst ? "数据/核心锚点" : isLast ? "务实收尾" : `实证推进 · 第 ${idx + 1} 镜`);
      const visualZh = seg.visual_cue?.trim() || `${lead}自然出镜讲述本镜要点。`;
      const visualEn = sanitizeFlowText(
        `Natural authentic studio presentation matching beat "${beatLabel}", expressive subtle micro-expressions and hand gestures, zero on-screen text or watermarks`
      );
      const dataOverlay = seg.data_overlay?.trim() || "";
      const factAnchor = seg.fact_anchor?.trim() || "";
      const onScreenText =
        dataOverlay ||
        seg.subtitle_highlight?.trim() ||
        seg.voiceover.replace(/[，。！？]/g, " ").trim().slice(0, 16);

      if (config.castMode === "dual_dialogue" && idx % 2 === 1) {
        pushSingleSpeakerShot({
          speaker: coHost,
          speakerSubjectEn: `${coHost} (the exact same locked co-host character) speaking in an over-the-shoulder studio shot facing ${lead}`,
          tone: "自然互动追问",
          line: seg.voiceover,
          beat: `${beatLabel} · 搭档接话`,
          cameraZh: `双人反打近景（镜头对准 ${coHost}，柔和虚化前景）`,
          cameraEn: "Natural over-the-shoulder reverse close-up focusing on co-host speaking, 50mm shallow depth of field",
          visualZh,
          visualEn,
          sfxAndBgm: archetypeMeta.bgmStyleZh,
          onScreenText,
          factAnchor,
          dataOverlay,
          transition: isLast ? "自然淡出留白 0.5 秒" : "正反打顺切回主理人",
        });
      } else {
        pushSingleSpeakerShot({
          speaker: config.castMode === "cinematic_narration" ? "旁白" : lead,
          speakerSubjectEn: `${lead} (the exact same locked lead character)`,
          tone: isFirst ? "数据开场" : isLast ? "亲切互动" : "实证口播",
          line: seg.voiceover,
          beat: beatLabel,
          cameraZh: cam.zh,
          cameraEn: cam.en,
          visualZh,
          visualEn,
          sfxAndBgm: archetypeMeta.bgmStyleZh,
          onScreenText,
          factAnchor,
          dataOverlay,
          transition: isLast ? "自然淡出留白 0.5 秒" : cam.transition,
        });
      }
    });

    let cursor = 0;
    return rawShots.map((b, idx) => {
      const start = cursor;
      cursor += b.durationSec;
      return {
        ...b,
        shotNo: idx + 1,
        timeRange: `${fmtSec(start)}–${fmtSec(cursor)}`,
      };
    });
  }

  for (const bp of chosenBlueprints) {
    if (config.castMode === "dual_dialogue") {
      // Shot-Reverse-Shot: Split Co-host question & Lead answer into TWO separate clips so neither speaker is ever cut off!
      pushSingleSpeakerShot({
        speaker: coHost,
        speakerSubjectEn: `${coHost} (the exact same locked co-host character) speaking in an intimate over-the-shoulder studio shot facing ${lead}`,
        tone: "自然好奇提问",
        line: bp.dualQuestion,
        beat: `${bp.beat} · 提问`,
        cameraZh: `双人反打近景（镜头对准 ${coHost}，柔和虚化前景）`,
        cameraEn: "Natural over-the-shoulder reverse close-up focusing cleanly on co-host speaking, 50mm shallow depth of field",
        visualZh: `${coHost}微微侧身看向 ${lead} 自然发问，神态真实贴近日常聊天。`,
        visualEn: "Asks with natural curiosity and subtle expressive brow movement, warm conversational studio ambiance",
        sfxAndBgm: bp.sfxAndBgm,
        onScreenText: bp.onScreenText,
        transition: "正反打切镜至主理人回应",
      });

      pushSingleSpeakerShot({
        speaker: lead,
        speakerSubjectEn: `${lead} (the exact same locked lead character) responding naturally in the same studio`,
        tone: bp.tone,
        line: bp.dualAnswer,
        beat: `${bp.beat} · 回应`,
        cameraZh: bp.cameraZh,
        cameraEn: bp.cameraEn,
        visualZh: bp.visualZh,
        visualEn: bp.visualEn,
        sfxAndBgm: bp.sfxAndBgm,
        onScreenText: bp.onScreenText,
        transition: bp.transition,
      });
    } else if (config.castMode === "cinematic_narration") {
      pushSingleSpeakerShot({
        speaker: "旁白",
        speakerSubjectEn: `${lead} (the exact same locked lead character) in cinematic storytelling framing`,
        tone: bp.tone,
        line: bp.narrationLine,
        beat: bp.beat,
        cameraZh: bp.cameraZh,
        cameraEn: bp.cameraEn,
        visualZh: bp.visualZh,
        visualEn: bp.visualEn,
        sfxAndBgm: bp.sfxAndBgm,
        onScreenText: bp.onScreenText,
        transition: bp.transition,
      });
    } else {
      pushSingleSpeakerShot({
        speaker: lead,
        speakerSubjectEn: `${lead} (the exact same locked lead character)`,
        tone: bp.tone,
        line: bp.soloLine,
        beat: bp.beat,
        cameraZh: bp.cameraZh,
        cameraEn: bp.cameraEn,
        visualZh: bp.visualZh,
        visualEn: bp.visualEn,
        sfxAndBgm: bp.sfxAndBgm,
        onScreenText: bp.onScreenText,
        transition: bp.transition,
      });
    }
  }

  let cursor = 0;
  return rawShots.map((b, idx) => {
    const start = cursor;
    cursor += b.durationSec;
    return {
      ...b,
      shotNo: idx + 1,
      timeRange: `${fmtSec(start)}–${fmtSec(cursor)}`,
    };
  });
}

export function normalizeDirectorShotsTimeline(shots: DirectorShot[]): DirectorShot[] {
  let cursor = 0;
  return shots.map((sh, idx) => {
    const cleanDialogue =
      sh.dialogue && sh.dialogue.length > 0
        ? sh.dialogue.map((d) => ({
            speaker: d.speaker.trim() || "主理人",
            tone: d.tone.trim() || "自然口播",
            line: d.line.trim(),
          }))
        : [{ speaker: "主理人", tone: "自然口播", line: "" }];
    const combinedLine = cleanDialogue.map((d) => d.line).join(" ");
    const spokenChars = countSpokenChars(combinedLine);
    const estSpokenSec = estimateSpokenDurationSec(combinedLine);
    const durationSec = Math.min(8, Math.max(5, Math.round(sh.durationSec || recommendedSlotSecForLine(combinedLine, 5, 8))));
    const marginSec = Number((durationSec - estSpokenSec).toFixed(1));
    const pacingBadge =
      marginSec >= 0.7
        ? `${spokenChars} 字 · 预计读时 ${estSpokenSec}s / 分配 ${durationSec}s 镜（留白 ${marginSec}s，讲完不截断）`
        : marginSec >= 0
          ? `${spokenChars} 字 · 预计读时 ${estSpokenSec}s / 分配 ${durationSec}s 镜（留白偏紧 ${marginSec}s，建议精简 2–4 字）`
          : `${spokenChars} 字 · 预计读时 ${estSpokenSec}s / 分配 ${durationSec}s 镜（超预算 ${Math.abs(marginSec)}s，存在截断风险！）`;
    const start = cursor;
    cursor += durationSec;
    return {
      ...sh,
      shotNo: idx + 1,
      durationSec,
      spokenChars,
      estSpokenSec,
      pacingBadge,
      dialogue: cleanDialogue,
      timeRange: `${fmtSec(start)}–${fmtSec(cursor)}`,
    };
  });
}

export function buildFrameOneBridgeShots(
  brief: TopicBrief,
  config: VideoProductionConfig,
  overrideShots?: DirectorShot[] | null
): FrameOneBridgeShotInput[] {
  const shots =
    overrideShots && overrideShots.length > 0
      ? normalizeDirectorShotsTimeline(overrideShots)
      : buildDirectorShots(brief, config);
  return shots.map((sh) => ({
    shot_id: `S${sh.shotNo}`,
    duration_sec: Math.min(8, Math.max(5, sh.durationSec)),
    beat: sh.beat,
    camera_en: sanitizeFlowText(sh.cameraEn),
    visual_en: sanitizeFlowText(sh.visualEn),
    narration: sh.dialogue.map((d) => d.line).join(" "),
    dialogue: sh.dialogue.map((d) => ({
      speaker: d.speaker,
      text: d.line,
      tone: d.tone,
    })),
    on_screen_text: sh.onScreenText,
  }));
}

export function buildVideoProductionPrompt(
  brief: TopicBrief,
  config: VideoProductionConfig,
  overrideShots?: DirectorShot[] | null
): string {
  const shots =
    overrideShots && overrideShots.length > 0
      ? normalizeDirectorShotsTimeline(overrideShots)
      : buildDirectorShots(brief, config);
  const distilled = inferArchetypeForBrief(brief, config.narrativeStyle || "auto");
  const archetypeMeta = NARRATIVE_ARCHETYPE_META[distilled.archetype];
  const castBundle = resolveCastConsistencyBundle(
    config,
    brief.persona || "深度理性观察者"
  );
  const totalSec = shots.reduce((s, x) => s + x.durationSec, 0);
  const minShotSec = Math.min(...shots.map((x) => x.durationSec));
  const maxShotSec = Math.max(...shots.map((x) => x.durationSec));
  const totalChars = shots.reduce((s, x) => s + x.spokenChars, 0);
  const flowNoTextGuardEn =
    "Clean frame rule: strictly NO on-screen text, NO Chinese characters, NO subtitles, NO captions, NO floating UI cards, NO logos or watermarks rendered inside video pixels (all titles and subtitles will be added in post-production).";
  const ratioDesc =
    config.aspect === "9:16"
      ? "9:16 竖屏 (1080×1920，抖音/视频号/Reels/Shorts)"
      : "16:9 横屏 (1920×1080，YouTube/B站/电影感短片)";
  const vOrder =
    config.viralPriority && config.viralPriority.length > 0
      ? normalizePriorityOrder(config.viralPriority)
      : null;
  const p1Meta = vOrder ? VIRAL_GOAL_META[vOrder[0]] : null;
  const p2Meta = vOrder ? VIRAL_GOAL_META[vOrder[1]] : null;
  const viralDirectorLinesZh =
    vOrder && p1Meta && p2Meta
      ? [
          `- 爆款目标优先级：**${vOrder.map((g, i) => `P${i + 1} ${VIRAL_GOAL_META[g].label}`).join(" → ")}**`,
          `- 导演节奏战术（P1 ${p1Meta.label}）：${p1Meta.videoBeatRule}`,
          `- 协同放大（P2 ${p2Meta.label}）& 结尾转化：${p2Meta.triggerFormula} ｜ ${p1Meta.ctaFormula}`,
        ]
      : [];
  const viralDirectorLinesEn =
    vOrder && p1Meta && p2Meta
      ? [
          `- Viral Objective Priority: **${vOrder.map((g, i) => `P${i + 1} ${VIRAL_GOAL_META[g].label}`).join(" → ")}**`,
          `- P1 Director Pacing (${p1Meta.label}): ${p1Meta.videoBeatRule}`,
          `- P2 Synergy & CTA (${p2Meta.label}): ${p1Meta.ctaFormula}`,
        ]
      : [];

  if (config.platform === "google_flow") {
    const lines: string[] = [
      `# [Google Flow · Veo 3 强一致防截断指令] ${brief.topic_title}`,
      `- 制作平台：Google Flow (Veo 3 / Ingredients 定妆锁 + 防错字零像素中文 + 防截断控字)`,
      `- 匹配剧本赛道：**${archetypeMeta.label}**（结构：${archetypeMeta.beatFlow}）`,
      `- 视觉皮肤：**${castBundle.style.name}**（${castBundle.style.tag}）`,
      `- 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 动态适配时长：**${totalSec} 秒**（共 ${shots.length} 镜 · 单镜按台词字数动态分配 ${minShotSec}–${maxShotSec}s · 全片 ${totalChars} 字 · 每镜预留收尾气口）`,
      `- 画面规格：${ratioDesc} ｜ 24fps 电影级帧率 ｜ 品牌落款（后期叠加）：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## Step 0 · 【锁脸与防错字铁律】先生成/上传 1 张定妆照到 Flow Ingredients",
      "> 1. **防换脸**：先生成 1 张角色定妆照（或上传 FrameOne 角色库定妆照），固定勾选到 Flow 左侧 **Ingredients** 面板，每镜复用同一张参考图。",
      "> 2. **防「网红→网虫」文字错乱**：下方每镜 Prompt 已彻底移除画面内中文文字/卡片/水印绘制指令，强锁零像素中文字形；所有花字与字幕均留到后期剪辑或 FrameOne 压制。",
      "> 3. **防话没讲完被截断**：每镜台词均已按 `≤ 20 字/8s镜` 清晰语速自动拆镜控字；若某镜分配 5–6s，Flow 生成 8s 片段时人物会在第 5–6s 自然说完并保持平静表情留白，剪辑直接轻裁尾帧即可，绝不会吞字腰斩。",
      `- **Shot 00 定妆参考图 Prompt**：\`${castBundle.shot00PortraitPromptEn}\``,
      "",
      "## Step 1 · 全局角色与画风一致性硬锁（已自动内嵌进下方每一镜 Prompt）",
      ...castBundle.castSummaryEn.map((c, i) => `- Lock ${i + 1}: \`${c}\``),
      "",
      "## Step 2 · Scenebuilder 逐镜生成指令（单镜单人发言 + 精准读时防截断 + 零像素汉字）",
    ];

    for (const sh of shots) {
      const spokenEnBlock = sh.dialogue
        .map(
          (d) =>
            `Mandarin speech rule: ${d.speaker} speaks clearly and naturally in standard Mandarin (${d.tone}) at a calm, unhurried pace (~3.1 chars/sec) with crisp pronunciation of every word, finishing the complete sentence in about ${sh.estSpokenSec}s inside this ${sh.durationSec}s clip and holding a relaxed silent breath at the end: "${d.line}"`
        )
        .join(" ");
      const fullFlowPrompt = sanitizeFlowText(
        `New standalone clip (Shot S${sh.shotNo}): [${config.aspect}, target ${sh.durationSec}s pacing] ${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} ${spokenEnBlock} Visual Style: ${castBundle.styleLockEn}. ${flowNoTextGuardEn} Audio: ${sh.sfxAndBgm}; crisp studio dialogue clarity, accurate Mandarin lip-sync, zero rushed speech, zero garbled pronunciation.`
      );
      lines.push(
        "",
        `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange}（分配 ${sh.durationSec}s）｜ ${sh.beat}`,
        `- **时长与字数体检**：${sh.pacingBadge}`,
        `- **Flow / Veo 3 Prompt（已内置角色锁 + 零像素文字锁 + 控速防截断，直接粘贴）**：`,
        `  \`${fullFlowPrompt}\``,
        `- **人物台词校对**：${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]：“${d.line}”`).join(" / ")}`,
        `- **后期花字字幕（严禁让 Flow 绘制，请后期叠加）**：\`${sh.onScreenText}\``,
        `- **镜头衔接建议**：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## Step 3 · 完整成片导出与 FrameOne 联动清单",
      "1. 如本机已运行 **FrameOne（一镜）**，可直接点击上方「🎬 一键直送 FrameOne 制片」，自动沿用每镜精确秒数、首尾帧接力与本地 FFmpeg 字幕混剪。",
      "2. 若手工在 Flow 制作：先锁定 `Shot 00` Ingredients 参考图，再按 Shot 01 → Shot " +
        String(shots.length).padStart(2, "0") +
        " 逐镜生成；因每镜均预留了收尾气口，剪映/FrameOne 拼接时按实际说完停顿点轻裁尾帧即可实现丝滑无缝连播。",
      "3. 字幕、花字与结尾 `By DAVYLAB` 落款统一在后期层叠加，彻底杜绝 AI 生成错别字。"
    );
    return lines.join("\n");
  }

  if (config.platform === "jimeng_kling") {
    const lines: string[] = [
      `# [即梦 / 可灵 (Kling) 强一致防截断短视频指令] ${brief.topic_title}`,
      `- 制作平台：即梦 AI / 可灵 Kling（主体参考图锁脸 + 首尾帧运镜 + 对口型）`,
      `- 匹配剧本赛道：**${archetypeMeta.label}**（结构：${archetypeMeta.beatFlow}）`,
      `- 视觉皮肤：**${castBundle.style.name}** ｜ 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 动态适配时长：**${totalSec} 秒**（共 ${shots.length} 镜 · 单镜 ${minShotSec}–${maxShotSec}s 按字数动态分配 · 全片 ${totalChars} 字）`,
      `- 画面规格：${ratioDesc} ｜ 品牌落款（后期叠加）：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## 一、全局主体定妆照与画风锁定（先生成 1 张定妆照并在每镜开启「主体一致性参考」）",
      ...castBundle.castSummaryZh.map((c) => `- ${c}`),
      `- **定妆照参考指令**：\`${castBundle.shot00PortraitPromptEn}\``,
      "",
      "## 二、逐镜画面、运镜与人物对口型脚本（每镜纯净无文字画面 + 控字防截断）",
    ];

    for (const sh of shots) {
      lines.push(
        "",
        `### 镜 ${sh.shotNo} ｜ ${sh.timeRange}（分配 ${sh.durationSec}秒）｜ ${sh.beat}`,
        `- **时长与字数体检**：${sh.pacingBadge}`,
        `- **景别与运镜**：${sh.cameraZh}`,
        `- **即梦/可灵画面指令（含一致性锁 + 无杂字约束）**：保持与定妆参考图 100% 相同人物五官、发型与穿搭（${castBundle.characters.map((c) => c.name).join("+")}），保持「${castBundle.style.name}」统一影调；${sh.visualZh} 画面保持纯净写实，严禁在视频画面内生成任何中文字幕、花字卡片或水印。`,
        `- **人物对白 / 口播（用于对口型/配音）**：`,
        ...sh.dialogue.map((d) => `  - **${d.speaker}**（${d.tone}）：「${d.line}」`),
        `- **音效与 BGM**：${sh.sfxAndBgm}`,
        `- **剪映后期花字**：${sh.onScreenText} ｜ **转场**：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## 三、成片合成指引",
      "1. 先用上方定妆照指令生成 1 张高清定妆图，在可灵/即梦中开启「主体一致性参考」按每镜对应秒数生成（5s 镜选 5s 档，6–8s 镜选 10s 档后按自然气口轻裁）。",
      "2. 导入剪映或 FrameOne 一镜后期压制字幕、BGM 与末尾 `By DAVYLAB` 落款导出 1080P MP4。"
    );
    return lines.join("\n");
  }

  if (config.platform === "codex_video") {
    const resW = config.aspect === "9:16" ? 1080 : 1920;
    const resH = config.aspect === "9:16" ? 1920 : 1080;
    const slug =
      brief.topic_title
        .replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 24) || "davylab_short";
    const manifest = {
      schema: "davylab.codex.video_pipeline.v1",
      topic_title: brief.topic_title,
      output_dir: `deliverables/davylab_video/${slug}`,
      narrative_archetype: archetypeMeta.label,
      visual_style: {
        name: castBundle.style.name,
        tag: castBundle.style.tag,
        style_lock_en: castBundle.styleLockEn,
      },
      cast_lock: {
        characters: castBundle.characters.map((c) => ({
          id: c.id,
          name: c.name,
          voice: c.voice || "标准清晰普通话",
          visual_anchor_en: c.visual_anchor,
        })),
        shot00_portrait_prompt_en: castBundle.shot00PortraitPromptEn,
        cast_lock_en: castBundle.castLockEn,
      },
      video_spec: {
        aspect: config.aspect,
        width: resW,
        height: resH,
        fps: 30,
        planned_total_sec: totalSec,
        total_shots: shots.length,
        total_spoken_chars: totalChars,
        no_pixel_text_rule: flowNoTextGuardEn,
        brand_signoff: "By DAVYLAB",
      },
      viral_priority: vOrder
        ? vOrder.map((g, i) => ({
            rank: `P${i + 1}`,
            goal: VIRAL_GOAL_META[g].label,
            rule: VIRAL_GOAL_META[g].videoBeatRule,
            cta: VIRAL_GOAL_META[g].ctaFormula,
          }))
        : [],
      shots: shots.map((sh) => ({
        shot_no: sh.shotNo,
        beat: sh.beat,
        planned_time_range: sh.timeRange,
        planned_duration_sec: sh.durationSec,
        est_spoken_sec: sh.estSpokenSec,
        spoken_chars: sh.spokenChars,
        camera_zh: sh.cameraZh,
        visual_zh: sh.visualZh,
        visual_en: sanitizeFlowText(
          `${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} Visual Style: ${castBundle.styleLockEn}. ${flowNoTextGuardEn}`
        ),
        dialogue: sh.dialogue,
        on_screen_text: sh.onScreenText,
        sfx_and_bgm: sh.sfxAndBgm,
        transition: sh.transition,
      })),
    };

    const lines: string[] = [
      `# [Codex 全自动代码出片指令] ${brief.topic_title}`,
      `- 执行引擎：OpenAI Codex（CLI / Desktop Coding Agent 直接编写并运行出片流水线）`,
      `- 匹配剧本赛道：**${archetypeMeta.label}**（结构：${archetypeMeta.beatFlow}）`,
      `- 视觉皮肤：**${castBundle.style.name}** ｜ 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 动态规划时长：**${totalSec} 秒**（共 ${shots.length} 镜 · 单镜 ${minShotSec}–${maxShotSec}s · 全片 ${totalChars} 字 · 音频实测自动防截断）`,
      `- 成片规格：${ratioDesc}（\`${resW}x${resH}\` @ 30fps, H.264 \`yuv420p\` + AAC 48kHz）｜ 输出目录：\`${manifest.output_dir}/\``,
      ...viralDirectorLinesZh,
      "",
      "## 执行指令（请直接动手运行至生成可播放 MP4，禁止只输出脚本文档）",
      `1. **初始化工程目录**：在 \`${manifest.output_dir}/\` 下保存下方 JSON 为 \`storyboard.json\`，并创建 \`audio/\`、\`frames/\`、\`clips/\`、\`build_video.py\`。检测本机 \`ffmpeg\`、\`ffprobe\` 与 Python（\`Pillow\`、\`edge-tts\`）；若缺 Python 包优先在局部环境按需安装。`,
      "2. **配音先行 + 音频时长反推镜头秒数（彻底杜绝截断）**：",
      "   - 逐镜将 `dialogue[].line` 合成为清晰自然语速的标准普通话配音 `audio/shot_XX.mp3`（优先 `edge-tts`：男声 `zh-CN-YunxiNeural` / 女声 `zh-CN-XiaoxiaoNeural`，语速 `+0%`；若环境已配置 `OPENAI_API_KEY` 也可使用 OpenAI TTS）。",
      "   - 用 `ffprobe` 读取每镜真实音频时长 `audio_sec`，强制设定该镜视频渲染时长为 `clip_sec = max(planned_duration_sec, ceil(audio_sec + 0.50))`，并在句末追加 `0.45s` 静音缓冲，**绝对禁止加速吞字或腰斩台词**。",
      "3. **锁脸与零像素乱码视觉帧生成**：",
      "   - 优先通道：若环境中存在可用生图/生视频 API 或本机 FrameOne（`http://127.0.0.1:8787`）在线，先用 `shot00_portrait_prompt_en` 生成定妆照，再按每镜 `visual_en`（已强制零像素汉字约束）生成纯净无字画面。",
      "   - 自动兜底通道（零报错必成片）：若无外部生图密钥，立即用 Python `Pillow` + `ffmpeg` 渲染电影级 `1080p` 动态分镜帧（统一「" +
        castBundle.style.name +
        "」色板、缓慢 Ken Burns 缩放运镜、音频节奏光晕、干净无乱码排版），确保 100% 顺利出片。",
      "4. **矢量中文字幕压制 + FFmpeg 合成与验收**：",
      "   - 根据每镜实测 `clip_sec` 精确累积时间轴，生成 `subtitles.srt` 与 `subtitles.ass`（使用系统无衬线中文字体如 Microsoft YaHei / PingFang / Noto Sans CJK，置于底部安全区防抖音 UI 遮挡，顶部叠加简洁议题卡 `on_screen_text`，结尾 1.2s 呈现 `By DAVYLAB` 落款）。",
      "   - 调用 `ffmpeg` 拼接所有分镜、混入配音与轻柔底噪/BGM（人声压低 BGM `-18dB`）并烧录矢量字幕，输出 `final_video.mp4` 与首帧高点击封面 `cover.png`，同时输出 `publish_copy.md`。",
      "   - 运行 `ffprobe -v error -show_format -show_streams final_video.mp4` 验证音视频流完整、总时长与全部台词匹配，最后向用户汇报成片绝对路径与各镜实测时长。",
      "",
      "## 结构化分镜清单（请直接写入 `storyboard.json`）",
      "```json",
      JSON.stringify(manifest, null, 2),
      "```",
    ];
    return lines.join("\n");
  }

  if (config.platform === "chatgpt_video") {
    const resW = config.aspect === "9:16" ? 1080 : 1920;
    const resH = config.aspect === "9:16" ? 1920 : 1080;
    const lines: string[] = [
      `# [ChatGPT 直接生成视频指令 · Python 沙盒 MP4 + Sora 双通道] ${brief.topic_title}`,
      `- 适用工具：ChatGPT（内置 Python Code Interpreter 沙盒 + GPT Image / Sora）`,
      `- 匹配剧本赛道：**${archetypeMeta.label}**（结构：${archetypeMeta.beatFlow}）`,
      `- 视觉皮肤：**${castBundle.style.name}** ｜ 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 动态适配时长：**${totalSec} 秒**（共 ${shots.length} 镜 · 单镜 ${minShotSec}–${maxShotSec}s · 全片 ${totalChars} 字 · 每镜预留收尾气口）`,
      `- 画面规格：${ratioDesc}（\`${resW}x${resH}\`）｜ 品牌落款：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## 执行模式（请直接生成可下载视频成品，不要只回复文字大纲）",
      "### 通道 A（默认立刻执行 · 在 ChatGPT Python 沙盒直接合成并输出 `final_video.mp4` 下载链接）",
      `1. 立即打开 Python 沙盒，使用 \`Pillow\` + \`ffmpeg\`（或 \`moviepy\`）严格按下方 ${shots.length} 个分镜渲染 \`${resW}x${resH}\` @ 24fps 的高质感动态分镜视频 \`final_video.mp4\`。`,
      "2. **防乱码中文字体铁律**：脚本启动前自动扫描系统可用中文字体（`NotoSansCJK` / `WenQuanYi` / `DroidSansFallback` / `SimHei`），用矢量字体精确渲染每镜底部中文字幕、顶部主题花字 `on_screen_text`、动态进度条与片尾 `By DAVYLAB` 落款；严禁出现豆腐块乱码，严禁错改关键词。",
      "3. **动态时长防截断铁律**：每镜严格按下方分配的 `durationSec` 渲染（每句台词已按 `~3.1字/秒` 预留 `1.2–1.5s` 气口），并加入平滑 Ken Burns 缩放/渐入转场；同时导出精确对齐时间轴的 `subtitles.srt`、纯口播配音文本 `voiceover.txt` 与高清封面 `cover.png`，打包或逐个提供直接下载链接。",
      "",
      "### 通道 B（若当前会话已开通 GPT Image / Sora 视频生成，按此顺序锁脸出大片）",
      `1. **先出统一角色定妆照（Shot 00）**：使用下方英文指令生成 1 张角色定妆照，后续每一镜都引用这张定妆照保持人物与服装一致：`,
      `   \`${castBundle.shot00PortraitPromptEn}\``,
      "2. **逐镜生成纯净无字画面**：严格使用每镜下方的 `Clean Visual / Sora Prompt`（已强锁零像素汉字，杜绝把「网红」错画成「网虫」）。",
      "3. **沙盒一键压制中文终版**：将生成的镜头与配音传回 Python 沙盒，用 `subtitles.srt` 统一压制纯净中文字幕并导出终版 MP4。",
      "",
      "## 全局角色与画风锚点",
      ...castBundle.castSummaryZh.map((c) => `- ${c}`),
      "",
      "## 逐镜完整生产脚本（单镜单人发言 + 精准读时防截断）",
    ];

    for (const sh of shots) {
      const cleanVisualEn = sanitizeFlowText(
        `Shot S${sh.shotNo} (${config.aspect}, ${sh.durationSec}s): ${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} Visual Style: ${castBundle.styleLockEn}. ${flowNoTextGuardEn}`
      );
      lines.push(
        "",
        `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange}（分配 ${sh.durationSec}s）｜ ${sh.beat}`,
        `- **读时体检**：${sh.pacingBadge}`,
        `- **中文口播字幕（一字不改，严禁截断）**：${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]：「${d.line}」`).join(" / ")}`,
        `- **顶部金句花字（矢量层绘制）**：\`${sh.onScreenText}\``,
        `- **画面视觉描述（沙盒排版/分镜依据）**：${sh.visualZh}（运镜：${sh.cameraZh}）`,
        `- **Clean Visual / Sora Prompt（零像素汉字）**：\`${cleanVisualEn}\``,
        `- **音效与转场**：${sh.sfxAndBgm} ｜ 转场：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## 最终回复交付要求",
      "- 请直接给出 `final_video.mp4`、`subtitles.srt`、`voiceover.txt`、`cover.png` 的可点击下载链接，并附 1 行自检结果（分辨率、总秒数、是否已加载中文字体）。"
    );
    return lines.join("\n");
  }

  if (config.platform === "work_mode_video") {
    const resW = config.aspect === "9:16" ? 1080 : 1920;
    const resH = config.aspect === "9:16" ? 1920 : 1080;
    const slug =
      brief.topic_title
        .replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 22) || "davylab_work";
    const workManifest = {
      mode: "work_autonomous_video_sop_v1",
      topic_title: brief.topic_title,
      workspace_folder: `./DAVYLAB_Video_${slug}`,
      archetype: archetypeMeta.label,
      aspect: config.aspect,
      resolution: `${resW}x${resH}`,
      planned_total_sec: totalSec,
      visual_style: castBundle.style.name,
      locked_cast: castBundle.characters.map((c) =>
        c.notes ? `${c.name}（${c.notes}）` : c.name
      ),
      shot00_portrait_prompt_en: castBundle.shot00PortraitPromptEn,
      shots: shots.map((sh) => ({
        shot_no: sh.shotNo,
        beat: sh.beat,
        planned_sec: sh.durationSec,
        est_spoken_sec: sh.estSpokenSec,
        dialogue: sh.dialogue,
        on_screen_text: sh.onScreenText,
        visual_zh: sh.visualZh,
        visual_en: sanitizeFlowText(
          `${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} ${castBundle.styleLockEn}. ${flowNoTextGuardEn}`
        ),
        sfx_and_bgm: sh.sfxAndBgm,
        transition: sh.transition,
      })),
    };

    const lines: string[] = [
      `# [Work 模式全自动出片 SOP 任务单] ${brief.topic_title}`,
      `- 适用模式：**Work 模式**（WorkBuddy / Claude Cowork / 桌面自主执行代理）`,
      `- 交付目标：无人值守自动完成「配音定锚 → 锁脸视觉分镜 → 矢量字幕混剪 → 成品验收」，最终交付可直接发布的 \`final_video.mp4\` 全套素材包`,
      `- 匹配剧本赛道：**${archetypeMeta.label}**（结构：${archetypeMeta.beatFlow}）`,
      `- 视觉皮肤：**${castBundle.style.name}** ｜ 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 动态适配时长：**${totalSec} 秒**（共 ${shots.length} 镜 · 单镜 ${minShotSec}–${maxShotSec}s · 全片 ${totalChars} 字）｜ 画幅：${ratioDesc}`,
      ...viralDirectorLinesZh,
      "",
      "> **Work 模式自主执行约束**：请直接接管并按 Phase 0 → Phase 3 连续完成所有步骤，不要中途暂停反问；遇到可选外部接口未配置时，自动切换至内置本地兜底路径确保 100% 出片。",
      "",
      "## Phase 0 · 环境探测与任务目录初始化",
      `1. 在当前工作区创建项目文件夹 \`${workManifest.workspace_folder}/\`，建立子目录 \`audio/\`、\`visuals/\`、\`output/\`，并将下方 JSON 写入 \`task_manifest.json\`。`,
      "2. 静默探测本机工具链：`ffmpeg`、`ffprobe`、`python`、`edge-tts` / `Pillow`，以及本机 **FrameOne 一镜** 制片服务（`http://127.0.0.1:8787/api/health`）是否在线。",
      "",
      "## Phase 1 · 配音先行与真实时长锁轴（零截断核心步骤）",
      "1. 遍历 `shots[]`，逐镜将 `dialogue[].line` 转为自然语速标准普通话音频 `audio/shot_XX.mp3`（单镜单人、清晰吐字、严禁快放）。",
      "2. 用 `ffprobe` 实测每镜音频秒数 `audio_sec`，将每镜最终成片时长锁定为 `actual_sec = max(planned_sec, ceil(audio_sec + 0.50))`，写入 `output/timeline_locked.json`，确保每一句台词说完并保留自然停顿气口。",
      "",
      "## Phase 2 · 角色一致性视觉分镜生成（防换脸 + 防错字）",
      "1. **优先路径**：若本机 FrameOne（`127.0.0.1:8787`）在线或已配置生图/生视频 API，优先用 `shot00_portrait_prompt_en` 生成/锁定角色定妆照，再按每镜 `visual_en`（已强制零像素汉字约束）生成干净无字视频片段。",
      "2. **本地全自动兜底路径**：若无在线视频模型，自动调用本地 Python + FFmpeg 渲染 `1080p` 电影感动态分镜视频（统一「" +
        castBundle.style.name +
        "」色板、缓慢推拉镜头、章节节奏动效），保证画质整洁且不中断流程。",
      "",
      "## Phase 3 · 混剪压制、发布素材包生成与交付验收",
      "1. 根据 `timeline_locked.json` 生成精准中文字幕 `output/subtitles.srt`（严禁修改原台词关键词），并用系统高清中文字体烧录至视频底部安全区，顶部压制简洁花字 `on_screen_text`，结尾追加 `By DAVYLAB` 品牌尾板，导出 `output/final_video.mp4`。",
      "2. 同步产出高点击竖/横屏封面 `output/cover.png` 与发布文案 `output/publish_copy.md`（包含 3 个爆款备选标题、话题标签与评论区置顶引流首评）。",
      "3. **最终交付验收清单**：用 `ffprobe` 校验 `output/final_video.mp4` 存在且可播、音画流正常、无 0 字节文件、字幕完整无乱码后，向用户输出简洁交付清单（成片绝对路径、实测总时长、文件大小与推荐发布标题）。",
      "",
      "## Work 模式任务清单 JSON（写入 `task_manifest.json`）",
      "```json",
      JSON.stringify(workManifest, null, 2),
      "```",
    ];
    return lines.join("\n");
  }

  // Sora / Runway Gen-4
  const lines: string[] = [
    `# [Sora / Runway Gen-4 Consistent Character Short Film Pack] ${brief.topic_title}`,
    `- Target Platform: Sora / Runway Gen-4`,
    `- Narrative Archetype: **${archetypeMeta.label}**`,
    `- Visual Style: **${castBundle.style.name}** ｜ Locked Cast: **${castBundle.characters.map((c) => c.name).join(" + ")}**`,
    `- Adaptive Runtime: **${totalSec}s** (${shots.length} shots · ${minShotSec}–${maxShotSec}s dynamic per-shot pacing · ${totalChars} spoken chars)`,
    `- Aspect & Spec: ${ratioDesc} ｜ 24fps ｜ Post-Production Sign-off: \`By DAVYLAB\``,
    ...viralDirectorLinesEn,
    "",
    "## 0. Master Character Reference Sheet (Generate First for Reference Locking)",
    `- \`${castBundle.shot00PortraitPromptEn}\``,
    "",
    "## 1. Global Visual Bible (Consistency Anchor)",
    ...castBundle.castSummaryEn.map((c) => `- ${c}`),
    "",
    "## 2. Shot-by-Shot Cinematic Prompts & Dialogue Sheet",
  ];

  for (const sh of shots) {
    const soraPrompt = sanitizeFlowText(
      `New standalone clip (Shot S${sh.shotNo}): ${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} ${castBundle.styleLockEn}. ${flowNoTextGuardEn} 24fps cinematic realism.`
    );
    lines.push(
      "",
      `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange} (${sh.durationSec}s) ｜ ${sh.beat}`,
      `- **Pacing Check**: ${sh.pacingBadge}`,
      `- **Visual Prompt**: \`${soraPrompt}\``,
      `- **Dialogue / VO**: ${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]: "${d.line}"`).join(" | ")}`,
      `- **SFX & BGM**: ${sh.sfxAndBgm}`,
      `- **Post-Production Title**: \`${sh.onScreenText}\` ｜ **Cut**: ${sh.transition}`
    );
  }

  lines.push(
    "",
    "## 3. Final Assembly Checklist",
    "- Render each shot cleanly at 1080p with zero baked-in text using the same reference character image, assemble in timeline (or push directly into FrameOne), layer Mandarin voiceover/dialogue + post-production subtitles, and close with `By DAVYLAB`."
  );
  return lines.join("\n");
}

function fmtSrtTime(totalSec: number): string {
  const ms = Math.max(0, Math.round(totalSec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rem = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rem).padStart(3, "0")}`;
}

/** Export exact post-production .srt subtitles aligned to verified DirectorShot[] timeline (ready for Jianying / CapCut / Premiere) */
export function buildDirectorShotsSrt(shots: DirectorShot[]): string {
  const normalized = normalizeDirectorShotsTimeline(shots);
  const blocks: string[] = [];
  let cursor = 0;
  normalized.forEach((sh, idx) => {
    const startSec = cursor + 0.35;
    const endSec = Math.max(startSec + 1.2, cursor + sh.durationSec - 0.35);
    cursor += sh.durationSec;
    const text = (sh.dialogue || [])
      .map((d) => d.line.trim())
      .filter(Boolean)
      .join("\n");
    if (!text) return;
    blocks.push(`${idx + 1}\n${fmtSrtTime(startSec)} --> ${fmtSrtTime(endSec)}\n${text}`);
  });
  return `${blocks.join("\n\n")}\n`;
}
