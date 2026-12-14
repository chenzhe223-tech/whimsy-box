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

export type VideoPlatformId = "google_flow" | "jimeng_kling" | "sora_runway";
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
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    id: "google_flow",
    label: "Google Flow (Veo 3)",
    badge: "首选推荐",
    desc: "Ingredients 角色锁定 + Scenebuilder 8秒连贯分镜 + 原生同步对白与音效",
  },
  {
    id: "jimeng_kling",
    label: "即梦 / 可灵 (Kling)",
    badge: "中文爆款",
    desc: "主体参考图锁定 + 中文首尾帧/运镜控制 + 对口型台词与剪映字幕轴",
  },
  {
    id: "sora_runway",
    label: "Sora / Runway Gen-4",
    badge: "电影质感",
    desc: "英文电影级连贯镜头 Prompt + 摄影机运镜参数 + 独立配音/音效脚本",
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
        transition: chunkIdx < chunks.length - 1 ? "动作顺接（保持同一场景无缝续讲）" : params.transition,
      });
    });
  };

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

export function buildFrameOneBridgeShots(
  brief: TopicBrief,
  config: VideoProductionConfig
): FrameOneBridgeShotInput[] {
  const shots = buildDirectorShots(brief, config);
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
  config: VideoProductionConfig
): string {
  const shots = buildDirectorShots(brief, config);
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
