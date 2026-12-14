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

export type VideoPlatformId = "google_flow" | "jimeng_kling" | "sora_runway";
export type GoldenDurationSec = 30 | 45 | 60;
export type VideoAspectRatio = "9:16" | "16:9";
export type VideoCastMode = "solo_host" | "dual_dialogue" | "cinematic_narration";

export interface VideoProductionConfig {
  platform: VideoPlatformId;
  durationSec: GoldenDurationSec;
  aspect: VideoAspectRatio;
  castMode: VideoCastMode;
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
  shots: number;
  fit: string;
}> = [
  { sec: 30, label: "30秒 · 极速爆款档", shots: 4, fit: "强冲突快讯 / 抖音小红书高完播" },
  { sec: 45, label: "45秒 · 黄金完播档 (推荐)", shots: 6, fit: "最匹配大众注意力曲线与 8s 分镜节奏" },
  { sec: 60, label: "60秒 · 深度干货档", shots: 8, fit: "财经/科技深度拆解 / 高收藏转发" },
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

function trimSentence(text: string, maxLen: number): string {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  return cleaned.length <= maxLen ? cleaned : cleaned.slice(0, maxLen - 1) + "…";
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
  const r = brief.result;
  const shortTopic = trimSentence(brief.topic_title, 18);
  const fact1 = trimSentence(
    r.fact_check.confirmed_facts[0] || `围绕「${shortTopic}」的关键动态正在快速发酵`,
    32
  );
  const fact2 = trimSentence(
    r.fact_check.confirmed_facts[1] || r.deep_logic.core_essence,
    32
  );
  const pain = trimSentence(
    r.emotion_insight.audience_pain_points[0] || "大多数人只看到表面热闹，却忽略了背后的真实代价",
    30
  );
  const angle1 = r.deep_logic.contrarian_angles[0];
  const angle2 = r.deep_logic.contrarian_angles[1];
  const insight1 = trimSentence(
    angle1 ? `${angle1.angle_title}：${angle1.thesis}` : r.deep_logic.core_essence,
    34
  );
  const insight2 = trimSentence(
    angle2 ? `${angle2.angle_title}：${angle2.thesis}` : "先区分短期情绪噪音与长期趋势，再做决策",
    34
  );
  const cta = trimSentence(
    r.wechat_video.pinned_comment_cta || `关于「${shortTopic}」，你怎么看？评论区聊聊！`,
    26
  );

  const mkDialogue = (
    soloLine: string,
    dualQ: string,
    dualA: string,
    narrationLine: string,
    tone: string
  ): DialogueLine[] => {
    if (config.castMode === "dual_dialogue") {
      return [
        { speaker: coHost, tone: "急切好奇", line: dualQ },
        { speaker: lead, tone, line: dualA },
      ];
    }
    if (config.castMode === "cinematic_narration") {
      return [{ speaker: "旁白", tone, line: narrationLine }];
    }
    return [{ speaker: lead, tone, line: soloLine }];
  };

  const subjectTagEn =
    config.castMode === "dual_dialogue"
      ? `${lead} and ${coHost} (the exact same locked pair in the same studio)`
      : `${lead} (the exact same locked lead character)`;

  // 核心 8 镜母版（按 30s=4镜 / 45s=6镜 / 60s=8镜 精准截取并重算时间轴）
  const allBeats: Array<Omit<DirectorShot, "shotNo" | "timeRange">> = [
    {
      durationSec: 7,
      beat: "黄金3秒强钩子",
      cameraZh: "特写极速缓推（Close-up slow push-in），前 2 秒眼神锁定镜头",
      cameraEn: "Tight medium close-up, crisp slow dolly push-in, direct eye contact, 50mm f/1.8",
      visualZh: `开场直击：${lead}微倾身体直视镜头，背景浮现「${shortTopic}」冷光关键词轻叠层，画面干脆利落瞬间抓人。`,
      visualEn: `Opening hook: ${subjectTagEn} leans slightly toward camera with urgent focus, subtle editorial headline light pulse behind for '${shortTopic}', razor-sharp focus.`,
      dialogue: mkDialogue(
        `全网都在刷「${shortTopic}」，先别急着站队！90%的人漏看了一个最关键的信号。`,
        `全网都在刷「${shortTopic}」，这事真像热搜说的那样吗？`,
        `恰恰相反，90%的人都被表面情绪带偏了，漏看了一个最关键的信号。`,
        `当全网都在讨论「${shortTopic}」时，真正决定走向的信号，往往藏在热搜之外。`,
        "笃定、带悬念"
      ),
      sfxAndBgm: "00:00 低频重音 Boom + 轻快新闻脉冲节拍起势（BPM 112）",
      onScreenText: `别急着站队！「${trimSentence(shortTopic, 10)}」真相`,
      transition: "Jump Cut 硬切进入下一镜（无拖泥带水）",
    },
    {
      durationSec: 8,
      beat: "事实锚点还原",
      cameraZh: "中景稳态跟拍 + 侧面信息卡片滑入（Medium shot + clean lower-third）",
      cameraEn: "Balanced medium shot, subtle lateral slider move, clean minimalist infographic card floating on right third",
      visualZh: `${lead}自然摊手展开事实脉络，画面右侧同步弹出清晰时间线/数据节点：「${fact1}」。`,
      visualEn: `${subjectTagEn} gestures calmly while presenting verified facts; crisp editorial timeline graphic subtly animates on frame right highlighting key event details about '${shortTopic}', clean natural motion.`,
      dialogue: mkDialogue(
        `先把事实摆在台面上：${fact1}。这不是偶然，而是酝酿已久的拐点。`,
        `那抛开情绪，这件事最核心的实锤事实到底是什么？`,
        `核心就一条：${fact1}，这其实是酝酿已久的拐点。`,
        `拨开舆论喧嚣，核心事实非常清晰：${fact1}。`,
        "冷静、清晰客观"
      ),
      sfxAndBgm: "数据卡片弹出清脆 Click 音效，BGM 保持平稳律动",
      onScreenText: `核心事实：${trimSentence(fact1, 16)}`,
      transition: "Scenebuilder: Jump To 切换景别保持节奏",
    },
    {
      durationSec: 8,
      beat: "痛点拆解与情绪共振",
      cameraZh: "近景微俯拍 / 双人过肩切镜（Over-the-shoulder / tight medium）",
      cameraEn: "Intimate over-the-shoulder shot shifting focus smoothly, warm key light emphasizing facial nuance",
      visualZh: `镜头拉近捕捉${lead}微皱眉的共情神态，配合对比画面呈现大众真实焦虑：「${pain}」。`,
      visualEn: `Camera glides closer capturing ${subjectTagEn} with authentic empathetic facial expression, subtle split-light mood contrasting surface hype against real-world pressure on everyday people.`,
      dialogue: mkDialogue(
        `为什么这件事瞬间引爆全网？因为它精准戳中了痛点：${pain}。`,
        `怪不得评论区吵翻了，大家其实焦虑的是同一件事吧？`,
        `没错，它直接戳中了普通人的痛点：${pain}。`,
        `之所以瞬间引爆情绪，是因为它戳中了每个人最现实的焦虑：${pain}。`,
        "真诚共情、加重语气"
      ),
      sfxAndBgm: "BGM 轻微抽离鼓点留出人声空间，强化情绪张力",
      onScreenText: `为什么全网刷屏？直击真实痛点`,
      transition: "Match Cut 动作顺接切入深度拆解",
    },
    {
      durationSec: 8,
      beat: "深度算账 / 底层逻辑",
      cameraZh: "中景微推 + 极简对比数据视觉（Medium push-in + clean split visual）",
      cameraEn: "Steady medium push-in, sleek dual-column visual contrast on glass backdrop, crisp editorial lighting",
      visualZh: `画面呈现「表层热闹 vs 底层真账」左右视觉对比，${lead}用简洁手势点出关键逻辑：「${insight1}」。`,
      visualEn: `Clean visual metaphor showing surface noise vs underlying economics, ${subjectTagEn} points decisively with measured confidence, refined navy-and-amber accents.`,
      dialogue: mkDialogue(
        `把情绪剥开算笔真账：${insight1}，这才是背后真正驱动风向的力量。`,
        `听起来水很深，那背后的真实逻辑到底怎么算？`,
        `核心看这笔账：${insight1}，资金和筹码早就说明一切。`,
        `剥开表层争议，底层逻辑其实很冷静：${insight1}。`,
        "犀利透彻、干脆"
      ),
      sfxAndBgm: "00:01 轻金属转场音 Whoosh，BGM 鼓点重新进入提速",
      onScreenText: `底层真账：${trimSentence(insight1, 16)}`,
      transition: "Scenebuilder: Extend 延续场景推进反差洞察",
    },
    {
      durationSec: 7,
      beat: "反共识 / 避坑清单",
      cameraZh: "特写切中景，节奏明快（Crisp close-up with 1-2-3 visual beats）",
      cameraEn: "Crisp close-up transitioning to medium frame, clean numbered minimal callouts 01-02-03 appearing smoothly",
      visualZh: `${lead}伸出手指逐条比划，画面干净弹出两条硬核判断标准，提示观众别盲目跟风。`,
      visualEn: `${subjectTagEn} counts key takeaways cleanly on fingers, sharp minimalist numbered overlay badges animating rhythmically, bright clean contrast for mobile readability.`,
      dialogue: mkDialogue(
        `给普通人两条避坑标准：第一，看清${fact2}；第二，记住${insight2}。`,
        `那我们普通人现在最该注意什么，才不会踩坑？`,
        `记住两点：先盯住${trimSentence(fact2, 14)}，再坚持${trimSentence(insight2, 14)}。`,
        `对普通人而言，最理性的应对只有两步：看清长期事实，远离情绪跟风。`,
        "务实干脆、节奏加快"
      ),
      sfxAndBgm: "要点出现配合两次清脆 Pop 提示音，能量拉满",
      onScreenText: `普通人 2 条避坑标准（建议收藏）`,
      transition: "Whip Cut 快速切入收尾金句",
    },
    {
      durationSec: 7,
      beat: "金句收尾 + 互动引流 CTA",
      cameraZh: "中近景缓慢拉远（Slow pull-back），画面底部留白呈现 DAVYLAB 品牌落款",
      cameraEn: "Smooth slow pull-back to clean medium frame, warm studio rim light, subtle 'By DAVYLAB' editorial end-slate at lower center",
      visualZh: `${lead}微笑点头直视镜头给出收尾金句，画面右下角/底部优雅浮现「MERIDIAN · By DAVYLAB」标识与关注引导。`,
      visualEn: `${subjectTagEn} smiles with calm authority looking straight into lens, camera pulls back gently revealing clean studio frame, refined 'By DAVYLAB' watermark fading in smoothly at bottom.`,
      dialogue: mkDialogue(
        `热闹是平台的，选择权是自己的。${cta} 关注 DAVYLAB，下期接着拆透。`,
        `说透了！那最后一句留给评论区的朋友？`,
        `热闹是平台的，选择权是自己的。${cta}`,
        `热闹终会散去，唯有清醒的判断留得下来。${cta} — By DAVYLAB`,
        "温暖有力、留有余韵"
      ),
      sfxAndBgm: "BGM 在最后 2 秒渐弱收束于干净钢琴和弦 + 轻微点赞提示音",
      onScreenText: `${trimSentence(cta, 18)} ｜ By DAVYLAB`,
      transition: "淡出 0.5 秒至品牌落版",
    },
    {
      durationSec: 8,
      beat: "延展案例 / 周期对照（60s 深度专属）",
      cameraZh: "航拍/推镜转场至案例对照视觉（Cinematic b-roll + clean comparison）",
      cameraEn: "Smooth cinematic transition to archival-style editorial comparison scene, crisp dual-era split lighting",
      visualZh: `切入近三年相似行业案例对照画面，${lead}画中画或中景直观拆解“初期炒作 → 价值回归”的完整周期曲线。`,
      visualEn: `${subjectTagEn} standing beside a sleek editorial visualization of a 3-year market cycle curve moving from hype peak to real value consolidation, cinematic depth.`,
      dialogue: mkDialogue(
        `把时间拉长到三年看，历史几乎每次都押韵：短期看情绪，中期看供给，长期只看谁握有定价权。`,
        `历史上类似的热点，最后一般是怎么收场的？`,
        `拉长三年看非常一致：短期炒情绪，最后留下来的永远是握有定价权的人。`,
        `把视线拉长到三年周期，所有喧嚣最终都会回归同一个问题：谁真正掌握定价权。`,
        "沉稳宏大、有历史纵深"
      ),
      sfxAndBgm: "加入轻弦乐铺底提升格局感，BPM 保持稳定",
      onScreenText: `3 年周期复盘：短期看情绪 · 长期看定价权`,
      transition: "Cross Dissolve 0.3 秒平滑过渡",
    },
    {
      durationSec: 7,
      beat: "进阶机会信号（60s 深度专属）",
      cameraZh: "中景稳态推镜（Confident medium push-in）",
      cameraEn: "Confident medium push-in with subtle amber backlight accent, sharp eye focus",
      visualZh: `${lead}点出未来 6 个月最值得跟踪的 1 个领先指标，让观众产生强收藏欲。`,
      visualEn: `${subjectTagEn} highlights a single forward-looking indicator with poised gesture, crisp minimal radar icon pulse in background, high clarity.`,
      dialogue: mkDialogue(
        `接下来半年，别再盯每天的噪音，只盯一个核心指标：真实成交和用户留存有没有持续放大。`,
        `那接下来半年，我们盯哪一个指标最准？`,
        `只盯一个：抛开营销声量，看真实成交和复购有没有持续放大。`,
        `未来六个月，判断风向的唯一试金石，不是声量，而是真实需求是否持续兑现。`,
        "果断笃定"
      ),
      sfxAndBgm: "轻脉冲雷达音效，引导进入最终行动清单与收尾",
      onScreenText: `未来 6 个月唯一领先指标`,
      transition: "Hard Cut 进入避坑清单与收尾",
    },
  ];

  // 根据黄金时长精选对应镜头序列，确保完整起承转合且精准卡死总时长
  let chosen: Array<Omit<DirectorShot, "shotNo" | "timeRange">>;
  if (config.durationSec === 30) {
    // 4 镜 = 7 + 8 + 8 + 7 = 30s
    chosen = [allBeats[0], allBeats[1], allBeats[3], allBeats[5]];
  } else if (config.durationSec === 45) {
    // 6 镜 = 7 + 8 + 8 + 8 + 7 + 7 = 45s
    chosen = [allBeats[0], allBeats[1], allBeats[2], allBeats[3], allBeats[4], allBeats[5]];
  } else {
    // 8 镜 = 7 + 8 + 8 + 8 + 8 + 7 + 7 + 7 = 60s
    chosen = [
      allBeats[0],
      allBeats[1],
      allBeats[2],
      allBeats[3],
      allBeats[6],
      allBeats[7],
      allBeats[4],
      allBeats[5],
    ];
  }

  let cursor = 0;
  return chosen.map((b, idx) => {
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
  const castBundle = resolveCastConsistencyBundle(
    config,
    brief.persona || "深度理性观察者"
  );
  const totalSec = shots.reduce((s, x) => s + x.durationSec, 0);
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
      `# [Google Flow · Veo 3 强一致角色锁定指令] ${brief.topic_title}`,
      `- 制作平台：Google Flow (Veo 3 / Ingredients 定妆锁 + FrameOne 一镜同源规范)`,
      `- 视觉皮肤：**${castBundle.style.name}**（${castBundle.style.tag}）`,
      `- 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 黄金时长控制：**${totalSec} 秒**（共 ${shots.length} 镜 × 7–8s，严格贴合完播曲线）`,
      `- 画面规格：${ratioDesc} ｜ 24fps 电影级帧率 ｜ 品牌落款：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## Step 0 · 【锁脸基石】先生成/上传 1 张角色定妆照到 Flow Ingredients（防换脸核心！）",
      "> 仅靠文字仍有 20%~30% 换脸风险。请先在 Flow / Imagen 用下方 `Shot 00` 指令生成 1 张角色定妆照（或直接上传你在 FrameOne 一镜角色库保存的定妆照），并固定勾选到 Flow 左侧 **Ingredients** 面板，随后每一镜都绑定同一张参考图：",
      `- **Shot 00 定妆参考图 Prompt**：\`${castBundle.shot00PortraitPromptEn}\``,
      "",
      "## Step 1 · 全局角色与画风一致性硬锁（已自动强制内嵌进下方每一镜 Prompt）",
      ...castBundle.castSummaryEn.map((c, i) => `- Lock ${i + 1}: \`${c}\``),
      "",
      "## Step 2 · Scenebuilder 逐镜生成指令（每镜均独立成镜 + 内嵌完整外貌与画风锁）",
    ];

    for (const sh of shots) {
      const spokenEnBlock = sh.dialogue
        .map(
          (d) =>
            `${d.speaker} speaks naturally and clearly in Mandarin Chinese without opening delay (${d.tone}), finishing completely with a 0.4s natural breath at the end: "${d.line}"`
        )
        .join(" Then ");
      const fullFlowPrompt = sanitizeFlowText(
        `New standalone clip (Shot S${sh.shotNo}): [${config.aspect}, ${sh.durationSec}s] ${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} ${spokenEnBlock} Visual Style: ${castBundle.styleLockEn}. Audio: ${sh.sfxAndBgm}; crisp studio dialogue clarity, accurate lip-sync, no garbled speech, no unwanted subtitles.`
      );
      lines.push(
        "",
        `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange}（${sh.durationSec}s）｜ ${sh.beat}`,
        `- **Flow / Veo 3 Prompt（已内置角色锁+画风锁，直接粘贴）**：`,
        `  \`${fullFlowPrompt}\``,
        `- **人物台词校对**：${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]：“${d.line}”`).join(" / ")}`,
        `- **屏幕花字（后期叠加）**：\`${sh.onScreenText}\``,
        `- **镜头衔接 / 首尾帧建议**：${sh.transition}（建议开启 FrameOne 首尾帧接力或绑定同一 Ingredients 参考图）`
      );
    }

    lines.push(
      "",
      "## Step 3 · 完整成片导出与 FrameOne 联动清单",
      "1. 如本机已运行 **FrameOne（一镜）**，可直接点击上方「🎬 一键直送 FrameOne 制片」，自动走 6s 黄金字数红线、首尾帧接力与本地 FFmpeg 混剪。",
      "2. 若手工在 Flow 制作：务必先锁定 `Shot 00` Ingredients 参考图，再按 Shot 01 → Shot " +
        String(shots.length).padStart(2, "0") +
        " 依次生成并导出 1080p。",
      "3. 结尾 2 秒确认 `By DAVYLAB` 品牌落款清晰可读，评论区同步置顶互动 CTA。"
    );
    return lines.join("\n");
  }

  if (config.platform === "jimeng_kling") {
    const lines: string[] = [
      `# [即梦 / 可灵 (Kling) 强一致角色锁定短视频指令] ${brief.topic_title}`,
      `- 制作平台：即梦 AI / 可灵 Kling（主体参考图锁脸 + 首尾帧运镜 + 对口型）`,
      `- 视觉皮肤：**${castBundle.style.name}** ｜ 锁定角色：**${castBundle.characters.map((c) => c.name).join(" + ")}**`,
      `- 黄金时长控制：**${totalSec} 秒**（共 ${shots.length} 镜 × 7–8s，高完播黄金节奏）`,
      `- 画面规格：${ratioDesc} ｜ 品牌落款：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## 一、全局主体定妆照与画风锁定（先生成 1 张定妆照并在每镜开启「主体一致性参考」）",
      ...castBundle.castSummaryZh.map((c) => `- ${c}`),
      `- **定妆照参考指令**：\`${castBundle.shot00PortraitPromptEn}\``,
      "",
      "## 二、逐镜画面、运镜与人物对口型脚本（每镜强制延续同一角色穿搭与画风）",
    ];

    for (const sh of shots) {
      lines.push(
        "",
        `### 镜 ${sh.shotNo} ｜ ${sh.timeRange}（${sh.durationSec}秒）｜ ${sh.beat}`,
        `- **景别与运镜**：${sh.cameraZh}`,
        `- **即梦/可灵画面指令（含一致性锁）**：保持与定妆参考图 100% 相同人物五官、发型与穿搭（${castBundle.characters.map((c) => c.name).join("+")}），保持「${castBundle.style.name}」统一影调；${sh.visualZh}`,
        `- **人物对白 / 口播（用于对口型/配音）**：`,
        ...sh.dialogue.map((d) => `  - **${d.speaker}**（${d.tone}）：「${d.line}」`),
        `- **音效与 BGM**：${sh.sfxAndBgm}`,
        `- **剪映花字**：${sh.onScreenText} ｜ **转场**：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## 三、成片合成指引",
      "1. 先用上方定妆照指令生成 1 张高清定妆图，在可灵/即梦中开启「主体一致性参考」逐镜生成 5s/10s 视频段并裁剪至对应秒数。",
      "2. 导入剪映或 FrameOne 一镜合成字幕、BGM 与末尾 `By DAVYLAB` 落款导出 1080P MP4。"
    );
    return lines.join("\n");
  }

  // Sora / Runway Gen-4
  const lines: string[] = [
    `# [Sora / Runway Gen-4 Consistent Character Short Film Pack] ${brief.topic_title}`,
    `- Target Platform: Sora / Runway Gen-4`,
    `- Visual Style: **${castBundle.style.name}** ｜ Locked Cast: **${castBundle.characters.map((c) => c.name).join(" + ")}**`,
    `- Golden Runtime: **${totalSec}s** (${shots.length} shots × 7–8s optimal retention pacing)`,
    `- Aspect & Spec: ${ratioDesc} ｜ 24fps ｜ Brand Sign-off: \`By DAVYLAB\``,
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
      `New standalone clip (Shot S${sh.shotNo}): ${sh.cameraEn}. ${sh.visualEn} ${castBundle.castLockEn} ${castBundle.styleLockEn}, 24fps cinematic realism.`
    );
    lines.push(
      "",
      `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange} (${sh.durationSec}s) ｜ ${sh.beat}`,
      `- **Visual Prompt**: \`${soraPrompt}\``,
      `- **Dialogue / VO**: ${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]: "${d.line}"`).join(" | ")}`,
      `- **SFX & BGM**: ${sh.sfxAndBgm}`,
      `- **On-Screen Title**: \`${sh.onScreenText}\` ｜ **Cut**: ${sh.transition}`
    );
  }

  lines.push(
    "",
    "## 3. Final Assembly Checklist",
    "- Render each shot cleanly at 1080p using the same reference character image, assemble in timeline (or push directly into FrameOne), layer Mandarin voiceover/dialogue + SFX cues, and close with `By DAVYLAB`."
  );
  return lines.join("\n");
}
