import type { TopicBrief } from "../types/api";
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

interface DialogueLine {
  speaker: string;
  tone: string;
  line: string;
}

interface DirectorShot {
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

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function trimSentence(text: string, maxLen: number): string {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  return cleaned.length <= maxLen ? cleaned : cleaned.slice(0, maxLen - 1) + "…";
}

function buildCastProfile(castMode: VideoCastMode, persona: string) {
  if (castMode === "dual_dialogue") {
    return {
      zh: [
        "主角 A（主持人 Davy）：32 岁东亚男性，深海军蓝立领休闲西装、金属细框眼镜、神态沉稳克制；中低男声，语速利落有穿透力。",
        "主角 B（提问者 Mimi）：27 岁东亚女性，米白色针织开衫、利落齐肩短发、表情生动直率；清亮女声，代表普通观众追问痛点。",
        `拍摄环境：现代极简播客演播室，暖色钨丝灯与冷蓝玻璃幕墙对比，前景虚化桌面与麦克风（人设基调：${persona || "深度理性观察者"}）。`,
      ],
      en: [
        "Character A (Host Davy): 32yo East Asian man, tailored dark navy Mandarin-collar blazer, thin metallic glasses, composed sharp expression, warm authoritative baritone voice.",
        "Character B (Co-host Mimi): 27yo East Asian woman, ivory knit cardigan, shoulder-length bob hair, expressive curious gaze, clear energetic voice representing everyday viewers.",
        "Set / Lighting: Sleek editorial podcast studio, soft tungsten key light contrasting cool twilight city skyline through glass wall, shallow depth-of-field 50mm f/1.8 lens, Kodak Vision3 color grade.",
      ],
    };
  }
  if (castMode === "cinematic_narration") {
    return {
      zh: [
        "画面主角：30 岁都市职场观察者（深灰风衣、手持数据平板），穿梭于城市夜景天桥、透明玻璃会议室与清晨咖啡馆。",
        `画外音旁白：沉稳有电影纪录片质感的中文旁白，每句紧扣画面节拍，不抢镜头呼吸感（人设基调：${persona || "深度理性观察者"}）。`,
        "视觉影调：高级电影纪录片质感，35mm 变形宽银幕光感，青橙微冷调，柔和胶片颗粒与数据 HUD 轻量化叠层。",
      ],
      en: [
        "Protagonist: 30yo urban observer in a minimalist charcoal trench coat holding a sleek tablet, moving across dusk city skybridges, glass conference rooms, and warm morning cafés.",
        "Voiceover: Crisp cinematic documentary Mandarin narrator, calm magnetic cadence synced cleanly to visual cuts.",
        "Cinematography: 35mm anamorphic cinema look, subtle teal-and-amber contrast, soft volumetric light, restrained editorial motion-graphics accents.",
      ],
    };
  }
  return {
    zh: [
      "出镜主角（Davy）：32 岁东亚男性，深蓝衬衫配简约浅灰西装外套、圆框眼镜，自然手势、直视镜头有强眼神交流；声音清亮沉稳。",
      `拍摄环境：高质感极简书房/观察室，背景为柔和虚化的书架与暖色氛围灯带，中景与近景交替（人设基调：${persona || "深度理性观察者"}）。`,
    ],
    en: [
      "Host (Davy): 32yo East Asian man, crisp navy shirt under minimalist light-gray unstructured jacket, round glasses, natural confident hand gestures, direct eye contact, clear authoritative Mandarin voice.",
      "Set / Lighting: Refined minimalist editorial studio with softly blurred bookshelves and warm practical rim light, 50mm f/1.8 shallow depth of field, clean magazine-grade color palette.",
    ],
  };
}

function buildDirectorShots(
  brief: TopicBrief,
  config: VideoProductionConfig
): DirectorShot[] {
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
        { speaker: "Mimi", tone: "急切好奇", line: dualQ },
        { speaker: "Davy", tone, line: dualA },
      ];
    }
    if (config.castMode === "cinematic_narration") {
      return [{ speaker: "旁白", tone, line: narrationLine }];
    }
    return [{ speaker: "Davy", tone, line: soloLine }];
  };

  // 核心 8 镜母版（按 30s=4镜 / 45s=6镜 / 60s=8镜 精准截取并重算时间轴）
  const allBeats: Array<Omit<DirectorShot, "shotNo" | "timeRange">> = [
    {
      durationSec: 7,
      beat: "黄金3秒强钩子",
      cameraZh: "特写极速缓推（Close-up slow push-in），前 2 秒眼神锁定镜头",
      cameraEn: "Tight medium close-up, crisp slow dolly push-in, direct eye contact, 50mm f/1.8",
      visualZh: `开场直击：人物微倾身体直视镜头，背景浮现「${shortTopic}」冷光关键词轻叠层，画面干脆利落瞬间抓人。`,
      visualEn: `Opening hook: subject leans slightly toward camera with urgent focus, subtle glassmorphic news headline pulse behind for '${shortTopic}', high-contrast studio lighting, razor-sharp focus.`,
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
      visualZh: `人物自然摊手展开事实脉络，画面右侧同步弹出清晰时间线/数据节点：「${fact1}」。`,
      visualEn: `Subject gestures calmly while presenting verified facts; crisp editorial timeline graphic subtly animates on frame right highlighting key event details about '${shortTopic}', clean natural motion.`,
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
      visualZh: `镜头拉近捕捉人物微皱眉的共情神态，配合对比画面呈现大众真实焦虑：「${pain}」。`,
      visualEn: `Camera glides closer capturing authentic empathetic expression, subtle split-light mood contrasting surface hype against real-world pressure on everyday people.`,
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
      visualZh: `画面呈现「表层热闹 vs 底层真账」左右视觉对比，人物用简洁手势点出关键逻辑：「${insight1}」。`,
      visualEn: `Clean visual metaphor showing surface noise vs underlying economics, subject points decisively with measured confidence, refined navy-and-amber accents.`,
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
      visualZh: `人物伸出手指逐条比划，画面干净弹出两条硬核判断标准，提示观众别盲目跟风。`,
      visualEn: `Subject counts key takeaways cleanly on fingers, sharp minimalist numbered overlay badges animating rhythmically, bright clean contrast for mobile readability.`,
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
      visualZh: `人物微笑点头直视镜头给出收尾金句，画面右下角/底部优雅浮现「MERIDIAN · By DAVYLAB」标识与关注引导。`,
      visualEn: `Subject smiles with calm authority looking straight into lens, camera pulls back gently revealing clean studio frame, refined 'By DAVYLAB' watermark fading in smoothly at bottom.`,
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
      visualZh: `切入近三年相似行业案例对照画面，直观展示“初期炒作 → 价值回归”的完整周期曲线。`,
      visualEn: `Sleek editorial visualization of a 3-year market cycle curve moving from hype peak to real value consolidation, refined typography, cinematic depth.`,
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
      visualZh: `人物点出未来 6 个月最值得跟踪的 1 个领先指标，让观众产生强收藏欲。`,
      visualEn: `Subject highlights a single forward-looking indicator with poised gesture, crisp minimal radar icon pulse in background, high clarity.`,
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

export function buildVideoProductionPrompt(
  brief: TopicBrief,
  config: VideoProductionConfig
): string {
  const shots = buildDirectorShots(brief, config);
  const cast = buildCastProfile(config.castMode, brief.persona || "深度理性观察者");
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
      `# [Google Flow · Veo 3 导演级完整成片指令] ${brief.topic_title}`,
      `- 制作平台：Google Flow (Veo 3 / Scenebuilder + Ingredients)`,
      `- 黄金时长控制：**${totalSec} 秒**（共 ${shots.length} 镜 × 7–8s，严格贴合大众短视频完播曲线与 Veo 3 单镜上限）`,
      `- 画面规格：${ratioDesc} ｜ 24fps 电影级帧率 ｜ 品牌落款：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## Step 1 · 先在 Google Flow 创建「Ingredients（角色与场景一致性资产）」",
      "> 在 Flow 左侧 Ingredients 面板先锁定以下资产，后续所有分镜均引用同一组 Ingredients，确保全片不换脸、不换装、影调统一：",
      ...cast.en.map((c, i) => `- Ingredient ${i + 1}: \`${c}\``),
      "",
      "## Step 2 · Scenebuilder 逐镜生成指令（按顺序粘贴生成并串联成完整视频）",
    ];

    for (const sh of shots) {
      const spokenEnBlock = sh.dialogue
        .map((d) => `${d.speaker} speaks in natural, clear Mandarin (${d.tone}): "${d.line}"`)
        .join(" Then ");
      lines.push(
        "",
        `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange}（${sh.durationSec}s）｜ ${sh.beat}`,
        `- **Flow / Veo 3 Prompt（直接粘贴）**：`,
        `  \`[${config.aspect} vertical cinema, ${sh.durationSec}s] ${sh.cameraEn}. ${sh.visualEn} ${spokenEnBlock} Audio: ${sh.sfxAndBgm}; crisp studio dialogue clarity, no garbled speech, no unwanted subtitles.\``,
        `- **人物台词校对**：${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]：“${d.line}”`).join(" / ")}`,
        `- **屏幕花字（后期叠加）**：\`${sh.onScreenText}\``,
        `- **镜头衔接**：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## Step 3 · 完整成片导出与终检清单",
      "1. 在 Flow Scenebuilder 中按 Shot 01 → Shot " +
        String(shots.length).padStart(2, "0") +
        " 顺序拼接并导出 1080p 高清成片。",
      "2. 如需精准中文花字，将成片导入剪映/CapCut 按上方「屏幕花字」逐镜叠加，保留 15% 上下安全区避开平台 UI。",
      "3. 结尾 2 秒确认 `By DAVYLAB` 品牌落款清晰可读，评论区同步置顶互动 CTA。"
    );
    return lines.join("\n");
  }

  if (config.platform === "jimeng_kling") {
    const lines: string[] = [
      `# [即梦 / 可灵 (Kling) 导演级短视频成片指令] ${brief.topic_title}`,
      `- 制作平台：即梦 AI / 可灵 Kling（主体参考 + 首尾帧运镜 + 对口型）`,
      `- 黄金时长控制：**${totalSec} 秒**（共 ${shots.length} 镜 × 7–8s，高完播黄金节奏）`,
      `- 画面规格：${ratioDesc} ｜ 品牌落款：\`By DAVYLAB\``,
      ...viralDirectorLinesZh,
      "",
      "## 一、全局主体与场景参考设定（先生成 1 张定妆照作为全片主体参考图）",
      ...cast.zh.map((c) => `- ${c}`),
      "",
      "## 二、逐镜画面、运镜与人物对口型脚本",
    ];

    for (const sh of shots) {
      lines.push(
        "",
        `### 镜 ${sh.shotNo} ｜ ${sh.timeRange}（${sh.durationSec}秒）｜ ${sh.beat}`,
        `- **景别与运镜**：${sh.cameraZh}`,
        `- **即梦/可灵画面指令**：${sh.visualZh}`,
        `- **人物对白 / 口播（用于对口型/配音）**：`,
        ...sh.dialogue.map((d) => `  - **${d.speaker}**（${d.tone}）：「${d.line}」`),
        `- **音效与 BGM**：${sh.sfxAndBgm}`,
        `- **剪映花字**：${sh.onScreenText} ｜ **转场**：${sh.transition}`
      );
    }

    lines.push(
      "",
      "## 三、成片合成指引",
      "1. 先用「全局主体设定」生成 1 张高清人物/场景定妆图，在可灵/即梦中开启「主体一致性参考」逐镜生成 5s/10s 视频段并裁剪至对应秒数。",
      "2. 导入剪映使用「对口型」或原声配音对齐每镜台词，按上述花字时间轴添加醒目字幕，末尾落款 `By DAVYLAB` 导出 1080P 30fps MP4。"
    );
    return lines.join("\n");
  }

  // Sora / Runway Gen-4
  const lines: string[] = [
    `# [Sora / Runway Gen-4 Cinematic Short Film Pack] ${brief.topic_title}`,
    `- Target Platform: Sora / Runway Gen-4`,
    `- Golden Runtime: **${totalSec}s** (${shots.length} shots × 7–8s optimal retention pacing)`,
    `- Aspect & Spec: ${ratioDesc} ｜ 24fps ｜ Brand Sign-off: \`By DAVYLAB\``,
    ...viralDirectorLinesEn,
    "",
    "## 1. Global Visual Bible (Consistency Anchor)",
    ...cast.en.map((c) => `- ${c}`),
    "",
    "## 2. Shot-by-Shot Cinematic Prompts & Dialogue Sheet",
  ];

  for (const sh of shots) {
    lines.push(
      "",
      `### Shot ${String(sh.shotNo).padStart(2, "0")} ｜ ${sh.timeRange} (${sh.durationSec}s) ｜ ${sh.beat}`,
      `- **Visual Prompt**: \`${sh.cameraEn}. ${sh.visualEn} Aspect ratio ${config.aspect}, 24fps cinematic realism, consistent character wardrobe and studio lighting.\``,
      `- **Dialogue / VO**: ${sh.dialogue.map((d) => `**${d.speaker}** [${d.tone}]: "${d.line}"`).join(" | ")}`,
      `- **SFX & BGM**: ${sh.sfxAndBgm}`,
      `- **On-Screen Title**: \`${sh.onScreenText}\` ｜ **Cut**: ${sh.transition}`
    );
  }

  lines.push(
    "",
    "## 3. Final Assembly Checklist",
    "- Render each shot cleanly at 1080p, assemble in timeline matching exact timestamps, layer Mandarin voiceover/dialogue + SFX cues, and close with `By DAVYLAB`."
  );
  return lines.join("\n");
}
