import type { RawItem, TopicBrief } from "../types/api";

export type NarrativeArchetypeId =
  | "social_legal"
  | "breaking_safety"
  | "tech_ai"
  | "finance_biz"
  | "entertainment"
  | "geopolitics";

export type NarrativeStyleSelection = "auto" | NarrativeArchetypeId;

export interface NarrativeStyleMeta {
  id: NarrativeArchetypeId;
  label: string;
  shortLabel: string;
  fitDesc: string;
  beatFlow: string;
  defaultTargetShots: number;
  bgmStyleZh: string;
  visualMoodEn: string;
}

export const NARRATIVE_ARCHETYPE_META: Record<NarrativeArchetypeId, NarrativeStyleMeta> = {
  social_legal: {
    id: "social_legal",
    label: "社会法理 · 情感与纠纷故事",
    shortLabel: "社会法理",
    fitDesc: "社会热点、维权起诉、情感伦理、职场与民生争议（强共情与站队讨论）",
    beatFlow: "悬念设问 → 事件还原 → 双方冲突 → 情理/法理边界 → 换位互动",
    defaultTargetShots: 6,
    bgmStyleZh: "克制叙事钢琴与轻节奏铺底，突出人声讲故事的沉浸感",
    visualMoodEn: "authentic warm documentary indoor studio lighting, natural human empathy, clean uncluttered bokeh background",
  },
  breaking_safety: {
    id: "breaking_safety",
    label: "突发民生 · 预警与避坑清单",
    shortLabel: "突发民生",
    fitDesc: "灾情通报、健康安全、新规施行、防骗避坑（高转发提醒亲友）",
    beatFlow: "紧急直击 → 权威事实 → 切身影响 → 应对建议 → 转发提醒",
    defaultTargetShots: 5,
    bgmStyleZh: "干净利落的新闻脉冲轻节拍，人声清晰沉稳不制造恐慌",
    visualMoodEn: "crisp neutral broadcast studio lighting, serious calm credibility, clean architectural backdrop",
  },
  tech_ai: {
    id: "tech_ai",
    label: "AI 科技 · 亮点与上手拆解",
    shortLabel: "AI 科技",
    fitDesc: "大模型、具身智能、芯片硬件、开源工具与产品发布（高收藏干货）",
    beatFlow: "亮点钩子 → 核心突破 → 体验对比 → 怎么用上 → 趋势收束",
    defaultTargetShots: 6,
    bgmStyleZh: "现代轻电子极简律动（BPM 108），干脆有前沿感",
    visualMoodEn: "sleek contemporary tech studio lighting with subtle cool-blue rim light and warm skin key light",
  },
  finance_biz: {
    id: "finance_biz",
    label: "财经商业 · 趋势与利益拆解",
    shortLabel: "财经商业",
    fitDesc: "股市楼市、财报估值、利率汇率、产业竞争与商业模式",
    beatFlow: "反差开场 → 关键事实 → 利益链条 → 风险提示 → 冷静判断",
    defaultTargetShots: 6,
    bgmStyleZh: "沉稳现代财经节奏，低频克制不抢人声",
    visualMoodEn: "refined editorial financial studio lighting, deep slate tones with subtle warm amber accent light",
  },
  entertainment: {
    id: "entertainment",
    label: "文体娱乐 · 爆梗与共鸣热聊",
    shortLabel: "文体娱乐",
    fitDesc: "影视剧综、赛事夺冠、明星动态、全网玩梗（快节奏高点赞）",
    beatFlow: "名场面钩子 → 爆火原因 → 幕后反差 → 共鸣金句 → 投票互动",
    defaultTargetShots: 5,
    bgmStyleZh: "轻快有弹性的现代流行节拍（BPM 116），情绪明快",
    visualMoodEn: "vibrant cinematic warm studio key light, expressive lively framing, soft colorful ambient bokeh",
  },
  geopolitics: {
    id: "geopolitics",
    label: "国际时政 · 信号与格局解读",
    shortLabel: "国际时政",
    fitDesc: "外交会晤、重磅会议、地缘格局与宏观政策信号",
    beatFlow: "重磅信号 → 核心看点 → 各方诉求 → 现实传导 → 冷静收尾",
    defaultTargetShots: 6,
    bgmStyleZh: "克制宏大的低音弦乐脉冲，稳重有纵深感",
    visualMoodEn: "composed documentary newsroom lighting, balanced depth of field, dignified composed atmosphere",
  },
};

export const NARRATIVE_STYLE_OPTIONS: Array<{
  id: NarrativeStyleSelection;
  label: string;
  desc: string;
}> = [
  {
    id: "auto",
    label: "智能匹配题材（推荐）",
    desc: "自动识别社会法理 / AI科技 / 财经 / 突发民生 / 文体 / 时政并切换对应剧本结构",
  },
  ...(Object.values(NARRATIVE_ARCHETYPE_META).map((m) => ({
    id: m.id as NarrativeStyleSelection,
    label: m.label,
    desc: m.beatFlow,
  }))),
];

// ---------- Speech Duration & Anti-Cutoff Math ----------
// Calibrated for Google Flow (Veo 3) / Kling / FrameOne clear Mandarin lip-sync.
// Natural crisp Mandarin = ~3.15 spoken chars/sec; reserve 0.65s lead-in + 0.85s tail breath.
export const SAFE_SPEECH_CHARS_PER_SEC = 3.15;
export const CLIP_LEAD_IN_SEC = 0.65;
export const CLIP_TAIL_BREATH_SEC = 0.85;

export function countSpokenChars(line: string): number {
  const cleaned = line
    .replace(/[\s「」『』“”"'()（）【】[\]《》—…·•]/g, "")
    .replace(/[，。！？；：、,.!?;:]/g, "");
  // Count CJK characters as 1 syllable unit; count contiguous English/number tokens by spoken syllables (~3 letters = 1 unit, max 3)
  let units = 0;
  const tokens = cleaned.match(/[A-Za-z0-9]+|[\u4e00-\u9fff]|[^\u4e00-\u9fffA-Za-z0-9]/g) || [];
  for (const tk of tokens) {
    if (/^[A-Za-z0-9]+$/.test(tk)) {
      units += Math.min(3, Math.max(1, Math.ceil(tk.length / 3)));
    } else {
      units += 1;
    }
  }
  return units;
}

export function estimateSpokenDurationSec(line: string): number {
  const chars = countSpokenChars(line);
  const shortPauses = (line.match(/[，、；,;：:]/g) || []).length;
  const endPauses = (line.match(/[。！？.!?]/g) || []).length;
  const raw = chars / SAFE_SPEECH_CHARS_PER_SEC + shortPauses * 0.18 + Math.max(0, endPauses - 1) * 0.25;
  return Number((CLIP_LEAD_IN_SEC + raw + CLIP_TAIL_BREATH_SEC).toFixed(1));
}

export function maxSafeCharsForSlot(slotSec: number): number {
  const availableSpeechSec = Math.max(2.4, slotSec - CLIP_LEAD_IN_SEC - CLIP_TAIL_BREATH_SEC);
  return Math.max(9, Math.floor(availableSpeechSec * SAFE_SPEECH_CHARS_PER_SEC));
}

export function recommendedSlotSecForLine(line: string, minSec = 5, maxSec = 8): number {
  const est = estimateSpokenDurationSec(line);
  const ceilSec = Math.ceil(est);
  return Math.min(maxSec, Math.max(minSec, ceilSec));
}

export function cleanPlatformPrefix(raw: string): string {
  return (raw || "")
    .replace(/^\[[^\]]+\]\s*/g, "")
    .replace(/^【[^】]+】\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strip markdown/ellipsis artifacts and ensure clean terminal punctuation so TTS never sounds truncated.
 */
export function normalizeSpokenSentence(raw: string): string {
  let s = cleanPlatformPrefix(raw)
    .replace(/\*\*|__|`|#+/g, "")
    .replace(/[「」『』]/g, "")
    .replace(/\.{2,}|…+/g, "。")
    .replace(/\s+/g, "")
    .replace(/([，。！？；：])\1+/g, "$1")
    .trim();
  if (!s) return "";
  if (!/[。！？!?]$/.test(s)) {
    s = `${s}。`;
  }
  return s;
}

/**
 * Split a long spoken sentence cleanly on natural Chinese punctuation so EVERY chunk fits inside
 * `maxChars` without ever slicing mid-word or inserting ellipsis.
 */
export function splitSpokenLineToBudget(rawLine: string, maxChars = 20): string[] {
  const normalized = normalizeSpokenSentence(rawLine);
  if (!normalized) return [];
  if (countSpokenChars(normalized) <= maxChars) {
    return [normalized];
  }

  // Split by sentence/clause delimiters while keeping punctuation attached.
  const tokens = normalized
    .split(/(?<=[。！？；，：])/)
    .map((t) => t.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buf = "";

  const pushBuf = () => {
    const trimmed = buf.trim().replace(/[，：；]$/, "");
    if (!trimmed) return;
    chunks.push(normalizeSpokenSentence(trimmed));
    buf = "";
  };

  for (const tk of tokens) {
    const candidate = `${buf}${tk}`;
    if (buf && countSpokenChars(candidate) > maxChars) {
      pushBuf();
    }
    if (countSpokenChars(tk) > maxChars) {
      // Gently split a single overlong clause on CJK/word boundaries without EVER slicing an English word in half.
      const bare = tk.replace(/[。！？；，：]$/, "");
      const endMark = tk.match(/[。！？]$/)?.[0] || "。";
      const units = bare.match(/[A-Za-z0-9]+|./g) || [];
      const mid = Math.ceil(units.length / 2);
      const part1 = units.slice(0, mid).join("");
      const part2 = units.slice(mid).join("");
      if (part1) chunks.push(normalizeSpokenSentence(part1));
      if (part2) chunks.push(normalizeSpokenSentence(`${part2}${endMark}`));
      buf = "";
    } else {
      buf = `${buf}${tk}`;
    }
  }
  pushBuf();
  // Avoid leaving tiny orphan fragments (<= 5 spoken units) as standalone shots
  const merged: string[] = [];
  for (const c of chunks) {
    if (merged.length > 0 && countSpokenChars(merged[merged.length - 1]) <= 5) {
      const prev = merged.pop()!.replace(/[。！？]$/, "，");
      merged.push(normalizeSpokenSentence(`${prev}${c}`));
    } else {
      merged.push(c);
    }
  }
  return merged.length > 0 ? merged : [normalized];
}

// ---------- Archetype Detection ----------

const ARCHETYPE_PATTERNS: Array<{ id: NarrativeArchetypeId; weight: number; re: RegExp }> = [
  {
    id: "social_legal",
    weight: 3,
    re: /起诉|索赔|告上法庭|法院|判了|律师|纠纷|维权|原主|捡到|收养|流浪狗|流浪猫|宠物|赔偿|物业|邻居|婚恋|离婚|彩礼|霸凌|退钱|讨薪|道歉|回应|道德|情理|男子|女子|老人|孩子|车主|房东|租客|网红.*(狗|猫|原主|起诉)/i,
  },
  {
    id: "breaking_safety",
    weight: 3,
    re: /地震|台风|暴雨|山洪|火灾|事故|救援|通报|预警|遇难|召回|致癌|中毒|食品安全|骗局|诈骗|新规|施行|罚款|医保|社保|公积金|停运|封路|流感|病毒|紧急提醒/i,
  },
  {
    id: "tech_ai",
    weight: 3,
    re: /\bAI\b|大模型|LLM|GPT|Claude|Gemini|DeepSeek|Sora|Veo|OpenAI|Anthropic|NVIDIA|英伟达|芯片|算力|机器人|具身智能|宇树|自动驾驶|开源|Agent|智能体|算法|手机发布|操作系统|量子|卫星|火箭/i,
  },
  {
    id: "finance_biz",
    weight: 3,
    re: /A股|美股|港股|股价|涨停|跌停|降息|加息|美联储|央行|汇率|通胀|黄金|油价|房价|楼市|财报|营收|利润|市值|融资|IPO|并购|消费降级|经济工作会议|GDP|CPI|基金|债券|裁员潮|估值/i,
  },
  {
    id: "entertainment",
    weight: 2.8,
    re: /电影|电视剧|热播|票房|综艺|演唱会|歌手|明星|演员|导演|官宣|冠军|决赛|夺冠|NBA|国足|奥运|电竞|游戏|黑神话|原神|春晚|热梗|名场面/i,
  },
  {
    id: "geopolitics",
    weight: 2.8,
    re: /峰会|会晤|元首|总统|总理|外交|制裁|停火|谈判|条约|协议|中东|俄乌|欧盟|联合国|北约|白宫|中美|地缘|航母|军演|大选|关税战/i,
  },
];

export function detectNarrativeArchetype(
  topicTitle: string,
  facts: string[] = [],
  categoryHint = ""
): NarrativeArchetypeId {
  const primaryText = `${topicTitle} ${categoryHint}`.trim();
  const secondaryText = facts.slice(0, 3).join(" ");

  const scores: Record<NarrativeArchetypeId, number> = {
    social_legal: 0,
    breaking_safety: 0,
    tech_ai: 0,
    finance_biz: 0,
    entertainment: 0,
    geopolitics: 0,
  };

  for (const rule of ARCHETYPE_PATTERNS) {
    const primaryMatches = primaryText.match(new RegExp(rule.re.source, "gi")) || [];
    const secondaryMatches = secondaryText.match(new RegExp(rule.re.source, "gi")) || [];
    scores[rule.id] += primaryMatches.length * rule.weight * 2.2 + secondaryMatches.length * rule.weight * 0.6;
  }

  // Category tie-breakers
  if (/社会|民生|法治/.test(categoryHint)) scores.social_legal += 2;
  if (/AI|具身|科技/.test(categoryHint)) scores.tech_ai += 2;
  if (/财经|商业/.test(categoryHint)) scores.finance_biz += 2;
  if (/娱乐|综艺|体育/.test(categoryHint)) scores.entertainment += 2;

  let best: NarrativeArchetypeId = "social_legal";
  let bestScore = -1;
  for (const [id, score] of Object.entries(scores) as Array<[NarrativeArchetypeId, number]>) {
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }

  return bestScore > 0 ? best : "social_legal";
}

// ---------- Natural Topic Distillation ----------

export interface DistilledTopic {
  archetype: NarrativeArchetypeId;
  cleanTitle: string;
  shortTitle: string;
  factA: string;
  factB: string;
  isDisputeWithRevenue: boolean;
  isLostPetDispute: boolean;
  isEarthquakeOrDisaster: boolean;
}

function conciseClause(raw: string, maxUnits: number): string {
  const s = cleanPlatformPrefix(raw).replace(/[「」『』“”"']/g, "");
  if (countSpokenChars(s) <= maxUnits) return s;
  // Prefer taking the first complete natural clause before comma/colon/space if it fits cleanly
  const firstClause = s.split(/[，。；：！？]/)[0]?.trim() || "";
  if (firstClause && countSpokenChars(firstClause) >= 4 && countSpokenChars(firstClause) <= maxUnits) {
    return firstClause;
  }
  // Otherwise accumulate whole English words / CJK characters up to maxUnits without breaking words
  const tokens = s.match(/[A-Za-z0-9]+|./g) || [];
  let acc = "";
  for (const tk of tokens) {
    const next = acc + tk;
    if (countSpokenChars(next) > maxUnits) break;
    acc = next;
  }
  return acc.trim().replace(/[，、：；\s]+$/, "") || s.slice(0, maxUnits);
}

export function distillTopicContext(
  topicTitle: string,
  confirmedFacts: string[],
  selectedStyle: NarrativeStyleSelection = "auto",
  categoryHint = ""
): DistilledTopic {
  const cleanTitle = cleanPlatformPrefix(topicTitle) || "近期热点事件";
  const cleanedFacts = confirmedFacts
    .map(cleanPlatformPrefix)
    .filter((f) => f && f !== cleanTitle && !f.includes("跨平台讨论正在快速升温"));

  const archetype =
    selectedStyle === "auto"
      ? detectNarrativeArchetype(cleanTitle, cleanedFacts, categoryHint)
      : selectedStyle;

  const combined = `${cleanTitle} ${cleanedFacts.slice(0, 2).join(" ")}`;
  const isLostPetDispute =
    /捡到|收养|流浪/.test(combined) &&
    /狗|猫|宠物/.test(combined) &&
    /原主|起诉|索赔|要回|收益|分成/.test(combined);
  const isDisputeWithRevenue =
    /起诉|索赔|纠纷|分成|收益|赔偿/.test(combined);
  const isEarthquakeOrDisaster =
    /地震|台风|暴雨|火灾|坍塌|事故|救援/.test(combined);

  return {
    archetype,
    cleanTitle,
    shortTitle: conciseClause(cleanTitle, 11),
    factA: cleanedFacts[0] ? conciseClause(cleanedFacts[0], 14) : conciseClause(cleanTitle, 13),
    factB: cleanedFacts[1] ? conciseClause(cleanedFacts[1], 13) : "",
    isDisputeWithRevenue,
    isLostPetDispute,
    isEarthquakeOrDisaster,
  };
}

// ---------- Narrative Script Blueprints (Zero Boilerplate!) ----------

export interface NarrativeBeatBlueprint {
  beat: string;
  role: "hook" | "fact" | "conflict" | "turn" | "action" | "cta" | "deep_a" | "deep_b";
  cameraZh: string;
  cameraEn: string;
  visualZh: string;
  visualEn: string; // STRICTLY zero text/caption/logo requests — pure live-action visual!
  soloLine: string;
  dualQuestion: string;
  dualAnswer: string;
  narrationLine: string;
  tone: string;
  sfxAndBgm: string;
  onScreenText: string; // Post-production overlay ONLY, never sent into Veo 3 pixels
  transition: string;
}

export function buildNarrativeBeatBlueprints(
  ctx: DistilledTopic,
  leadName: string
): NarrativeBeatBlueprint[] {
  const { archetype, shortTitle, factA, factB, isLostPetDispute, isDisputeWithRevenue, isEarthquakeOrDisaster } = ctx;

  if (archetype === "social_legal") {
    if (isLostPetDispute) {
      return [
        {
          beat: "悬念设问开场",
          role: "hook",
          cameraZh: "近景轻推（Medium close-up），眼神真诚直视镜头",
          cameraEn: "Intimate medium close-up, gentle slow push-in, direct authentic eye contact, 50mm f/1.8",
          visualZh: `${leadName}略微前倾抛出核心两难问题，神情带着惊讶与探究，背景温暖简洁。`,
          visualEn: "Leans slightly forward toward camera with genuine curiosity and raised eyebrows, warm sunlit living-room studio background softly out of focus, natural hand poise",
          soloLine: "捡来的狗走红后，原主来要收益，这合理吗？",
          dualQuestion: "捡来的狗养火了，原主来分钱合理吗？",
          dualAnswer: "这事吵翻了，关键得把狗和账号分开看。",
          narrationLine: "捡来的狗走红后，原主来要收益，这合理吗？",
          tone: "真诚抛出悬念",
          sfxAndBgm: "干净轻缓钢琴单音起势，无刺耳杂音，人声居中清晰",
          onScreenText: "捡来的狗养火了，原主来要收益？",
          transition: "干脆硬切进入事发还原",
        },
        {
          beat: "事发经过还原",
          role: "fact",
          cameraZh: "中景稳态平拍（Balanced medium shot），手势自然叙述",
          cameraEn: "Balanced medium shot, calm steady tripod framing, natural conversational hand gesture",
          visualZh: `${leadName}平静还原事件经过：好心人收留流浪狗并长期拍摄运营，账号渐渐做火。`,
          visualEn: "Speaks calmly with open storytelling hand gestures in a warm wooden-accent studio, relaxed authentic posture, soft window key light",
          soloLine: "男子好心收留流浪狗，长期拍视频把账号做火。",
          dualQuestion: "这件事的前因后果到底是怎么回事？",
          dualAnswer: "男子收留流浪狗，长期拍视频才把它养火。",
          narrationLine: "男子好心收留流浪狗，用心拍视频做成了热门账号。",
          tone: "清晰客观叙述",
          sfxAndBgm: "柔和叙述钢琴延续，保持温和节奏",
          onScreenText: "收留流浪狗，用心拍视频做火账号",
          transition: "镜头轻推进入冲突爆发",
        },
        {
          beat: "矛盾冲突爆发",
          role: "conflict",
          cameraZh: "中近景微侧切（Tight medium angle），加强情绪对比",
          cameraEn: "Tight medium shot with slight 15-degree angle shift, subtle contrast in warm-cool studio rim light",
          visualZh: `${leadName}眉头微皱，语气加重，点出账号有了收益后原主突然起诉分钱的反差。`,
          visualEn: "Subtle furrowed brow and empathetic earnest expression, gentle lean-in conveying tension and fairness debate, crisp facial focus",
          soloLine: "可账号刚有了收入，原主人却起诉索要收益。",
          dualQuestion: "那原主人是在什么时候突然冒出来的？",
          dualAnswer: "平时不见人影，等账号赚到钱才起诉分钱。",
          narrationLine: "可账号刚有了收入，原主人突然现身起诉要分钱。",
          tone: "带反差感、略有唏嘘",
          sfxAndBgm: "背景乐轻微抽离半拍，突出人声转折张力",
          onScreenText: "账号刚有收益，原主突然起诉分钱",
          transition: "动作顺接切入核心法理分析",
        },
        {
          beat: "情理与法理边界",
          role: "turn",
          cameraZh: "中景稳定推镜（Steady medium push-in），语气冷静笃定",
          cameraEn: "Measured medium push-in, balanced key light, composed decisive expression and clear palm gesture",
          visualZh: `${leadName}双手一左一右清晰比划，把「宠物归属」与「账号创作收益」两层彻底剥清。`,
          visualEn: "Uses calm two-handed separating gesture to illustrate two distinct points clearly, poised thoughtful expression, clean editorial studio frame",
          soloLine: "狗的归属可以谈，但爆红收益全靠后期创作。",
          dualQuestion: "从法律和情理来看，这笔收益真归原主吗？",
          dualAnswer: "狗本身可以谈归属，但流量钱是后期拍出来的。",
          narrationLine: "狗的归属可以依法谈，但流量收益源于后期心血。",
          tone: "冷静透彻、一针见血",
          sfxAndBgm: "清脆温和转场音后节奏明朗，突出理性判断",
          onScreenText: "归属归归属，流量收益是后期创作",
          transition: "轻切至普通人启示",
        },
        {
          beat: "现实启示与底线",
          role: "action",
          cameraZh: "近景平视（Warm eye-level close-up），口吻真诚务实",
          cameraEn: "Warm eye-level close-up, soft natural fill light, sincere grounded expression",
          visualZh: `${leadName}语气放缓，真诚提醒善意需要规则保护，捡到宠物应留存寻主与喂养凭证。`,
          visualEn: "Relaxed sincere expression speaking gently to camera, warm grounded ambiance, natural micro-expressions",
          soloLine: "法律保护物权，更不该寒了真心付出者的心。",
          dualQuestion: "那以后遇到类似捡到宠物，普通人该怎么做？",
          dualAnswer: "先发寻主启事留证，既守规则也护住自己的付出。",
          narrationLine: "法律保护物权，但更不该寒了善意付出者的心。",
          tone: "温暖有力量",
          sfxAndBgm: "钢琴和弦渐暖，托起情绪共鸣",
          onScreenText: "守住规则，更别寒了善意付出者的心",
          transition: "平稳拉远进入互动收尾",
        },
        {
          beat: "换位站队互动收尾",
          role: "cta",
          cameraZh: "中景缓慢拉远（Slow pull-back），自然微笑互动",
          cameraEn: "Smooth slow pull-back to relaxed medium shot, gentle inviting smile straight to lens, warm studio rim light",
          visualZh: `${leadName}微笑点头直视镜头，自然把选择权抛给观众评论区，留出干净呼吸尾帧。`,
          visualEn: "Warm genuine smile looking straight into lens with inviting nod, smooth slow pull-back leaving clean breathing frame",
          soloLine: "换成是你，这笔收益该分给原主吗？评论区见。",
          dualQuestion: "如果是大家遇到这事，你们会怎么判？",
          dualAnswer: "这笔收益到底该不该分？评论区聊聊你的想法。",
          narrationLine: "换成是你，这笔收益该分给原主吗？评论区聊聊。",
          tone: "亲切自然、引发讨论",
          sfxAndBgm: "最后 1.5 秒钢琴温柔收尾留白",
          onScreenText: "换成是你，收益该分给原主吗？",
          transition: "自然淡出留白 0.5 秒",
        },
        {
          beat: "深层补充 · 实务判例参考",
          role: "deep_a",
          cameraZh: "中景侧光（Composed medium shot）",
          cameraEn: "Composed medium shot with subtle side key light, calm analytical demeanor",
          visualZh: `${leadName}补充说明日常照料、医疗与运营投入在法理上同样受保护。`,
          visualEn: "Thoughtful composed explanation with steady hand emphasis, clean studio depth",
          soloLine: "日常喂养和医疗成本，原主同样理应先补齐。",
          dualQuestion: "就算要回狗，前期养狗的开销怎么算？",
          dualAnswer: "喂养和医疗开销，原主依法也得先补偿清楚。",
          narrationLine: "即便谈归还，前期的喂养与医疗投入也应先补偿。",
          tone: "客观扎实",
          sfxAndBgm: "平稳低音钢琴铺底",
          onScreenText: "前期喂养与医疗成本，依法应先补偿",
          transition: "自然顺切",
        },
        {
          beat: "深层补充 · 留证避坑提醒",
          role: "deep_b",
          cameraZh: "近景平视（Clean close-up）",
          cameraEn: "Clean eye-level close-up, warm studio light, reassuring expression",
          visualZh: `${leadName}用手指轻点，给出最实用的留证小提醒。`,
          visualEn: "Gentle reassuring nod with subtle counting gesture, clean studio backdrop",
          soloLine: "捡到宠物先登记发帖，留好记录就能少扯皮。",
          dualQuestion: "一句话，好心收留怎么避免以后扯皮？",
          dualAnswer: "先发寻主记录并留票据，善意才更有底气。",
          narrationLine: "捡到宠物先留寻主记录和账单，善意才更有底气。",
          tone: "贴心实用",
          sfxAndBgm: "轻快温和提示音",
          onScreenText: "先留寻主记录与票据，善意更有底气",
          transition: "平稳切入收尾",
        },
      ];
    }

    // General Social / Legal / Human-Interest Dispute
    return [
      {
        beat: "悬念设问开场",
        role: "hook",
        cameraZh: "近景轻推，眼神直视镜头抛出争议焦点",
        cameraEn: "Intimate medium close-up, gentle slow push-in, direct curious eye contact, 50mm f/1.8",
        visualZh: `${leadName}直视镜头，用自然聊天的语气抛出「${shortTitle}」中最让人纠结的争议点。`,
        visualEn: "Leans slightly toward camera with genuine thoughtful curiosity, warm natural indoor studio lighting, soft bokeh background",
        soloLine: `${shortTitle}，到底谁占理，你站哪一边？`,
        dualQuestion: `${shortTitle}吵翻了，你怎么看？`,
        dualAnswer: "别急着一边倒，这里面情理和规则拧在一起。",
        narrationLine: `${shortTitle}引发热议，到底谁更占理？`,
        tone: "自然抛出悬念",
        sfxAndBgm: "轻柔叙事钢琴起势，突出清晰人声",
        onScreenText: `${shortTitle}，谁更占理？`,
        transition: "干脆硬切入事实还原",
      },
      {
        beat: "事件脉络还原",
        role: "fact",
        cameraZh: "中景稳态平拍，语气平静客观",
        cameraEn: "Balanced medium shot, calm steady framing, natural conversational hand gesture",
        visualZh: `${leadName}条理清晰地还原事件来龙去脉，不带情绪偏向。`,
        visualEn: "Speaks calmly with clear storytelling gestures in a clean warm studio, natural expression",
        soloLine: isDisputeWithRevenue
          ? "事情起因并不复杂，核心矛盾卡在权益归属上。"
          : `先还原最关键的经过，${factA}。`,
        dualQuestion: "先把前因后果捋顺，到底发生了什么？",
        dualAnswer: `关键经过很清楚，${factA}。`,
        narrationLine: `回到事件本身，最关键的经过是${factA}。`,
        tone: "客观平实",
        sfxAndBgm: "柔和钢琴轻铺，稳定节奏",
        onScreenText: `事件经过：${factA.slice(0, 14)}`,
        transition: "轻推切入双方立场",
      },
      {
        beat: "双方立场交锋",
        role: "conflict",
        cameraZh: "中近景微侧切，呈现两难情绪张力",
        cameraEn: "Tight medium shot with slight angle shift, authentic empathetic facial focus",
        visualZh: `${leadName}神情关切，分别站在当事双方的角度点出为什么大家吵个不停。`,
        visualEn: "Empathetic earnest expression shifting hand balance gently to represent two opposing viewpoints, crisp studio lighting",
        soloLine: "一方讲的是白纸黑字，另一方咽不下心血委屈。",
        dualQuestion: "怪不得评论区吵成两派，双方各有各的理？",
        dualAnswer: "对，一边看重规则底线，一边在乎真心付出。",
        narrationLine: "之所以争论不休，是因为规则底线和人情付出撞了车。",
        tone: "真诚共情",
        sfxAndBgm: "音乐轻收半拍，拉近人声倾诉感",
        onScreenText: "规则底线 vs 真心付出",
        transition: "动作顺接至核心转折",
      },
      {
        beat: "情理与边界核心反转",
        role: "turn",
        cameraZh: "中景稳推，语气笃定清晰",
        cameraEn: "Steady medium push-in, calm decisive expression, clear structured hand gesture",
        visualZh: `${leadName}冷静点破争议最容易被混淆的边界，让观众豁然开朗。`,
        visualEn: "Poised confident delivery with measured clarifying hand gesture, balanced editorial lighting",
        soloLine: "把两件事拆开看，原本归属和后期付出不能混谈。",
        dualQuestion: "那抛开情绪吵架，这事最核心的界限在哪？",
        dualAnswer: "核心就一点，归属权和后期投入得一码归一码。",
        narrationLine: "拨开争吵看本质，权责边界和后期投入必须分开算。",
        tone: "冷静透彻",
        sfxAndBgm: "轻柔转场音后节奏明朗",
        onScreenText: "关键边界：一码归一码",
        transition: "平滑切入现实启示",
      },
      {
        beat: "普通人现实启示",
        role: "action",
        cameraZh: "近景平视，温暖务实",
        cameraEn: "Warm eye-level close-up, sincere grounded expression, soft studio key light",
        visualZh: `${leadName}给普通人一句真诚实在的提醒，落地到日常怎么保护自己。`,
        visualEn: "Sincere warm eye contact, subtle reassuring nod, calm grounded studio mood",
        soloLine: "遇到类似纠纷，保留原始证据比吵架管用得多。",
        dualQuestion: "普通人从这件事里，最该记住哪条经验？",
        dualAnswer: "遇事先留沟通和凭证，讲情理也得有证据兜底。",
        narrationLine: "对普通人而言，遇事先留好凭证，才是最稳妥的保护。",
        tone: "真诚务实",
        sfxAndBgm: "温暖钢琴和弦微升",
        onScreenText: "遇事先留原始凭证，更有底气",
        transition: "缓拉进入互动收尾",
      },
      {
        beat: "换位思考互动收尾",
        role: "cta",
        cameraZh: "中景缓慢拉远，微笑互动",
        cameraEn: "Slow smooth pull-back to clean medium shot, warm inviting smile straight into lens",
        visualZh: `${leadName}微笑点头，把话题交给观众讨论，留出干净尾帧。`,
        visualEn: "Friendly inviting smile looking into lens, smooth pull-back leaving clean breathing space",
        soloLine: "如果是你遇到这事，你会怎么选？评论区聊聊。",
        dualQuestion: "如果换位思考，评论区的朋友会怎么看？",
        dualAnswer: "换成是你遇到这事，你支持哪一方？评论区见。",
        narrationLine: "如果是你遇到这事，你会怎么选？评论区聊聊。",
        tone: "亲切自然",
        sfxAndBgm: "最后 1.5 秒轻柔收尾",
        onScreenText: "换成是你怎么选？评论区聊聊",
        transition: "自然淡出",
      },
      {
        beat: "补充细节 · 舆论风向",
        role: "deep_a",
        cameraZh: "中景平拍",
        cameraEn: "Steady medium shot, thoughtful journalistic tone, clean studio depth",
        visualZh: `${leadName}补充第二条公开线索，让判断更立体。`,
        visualEn: "Calm analytical posture adding a secondary detail naturally, warm studio key light",
        soloLine: factB ? `另一个细节也值得留意，${factB}。` : "大家真正介意的，是付出和回报能不能对等。",
        dualQuestion: "还有没有容易被忽略的细节？",
        dualAnswer: factB ? `还有一个细节很关键，${factB}。` : "大家在意的，其实是付出能不能得到起码尊重。",
        narrationLine: factB ? `还有一个细节值得留意，${factB}。` : "大家在意的，是善意付出能不能得到尊重。",
        tone: "沉稳细腻",
        sfxAndBgm: "柔和弦乐轻垫",
        onScreenText: "关键细节决定公平体感",
        transition: "自然顺切",
      },
      {
        beat: "补充视角 · 社会共识",
        role: "deep_b",
        cameraZh: "近景轻推",
        cameraEn: "Gentle close-up push-in, calm sincere expression",
        visualZh: `${leadName}从社会规则角度给出更有余韵的总结。`,
        visualEn: "Sincere calm gaze with gentle head nod, warm clean studio atmosphere",
        soloLine: "好规则既要守住底线，也要让人愿意继续行善。",
        dualQuestion: "这类争议最大的意义其实是什么？",
        dualAnswer: "立清规矩，以后大家既敢行善也不怕吃哑巴亏。",
        narrationLine: "立清规则的意义，是让普通人敢行善、不吃亏。",
        tone: "温和坚定",
        sfxAndBgm: "温暖和弦延展",
        onScreenText: "好规则，让人敢行善不吃亏",
        transition: "平滑切入收尾",
      },
    ];
  }

  if (archetype === "breaking_safety") {
    return [
      {
        beat: "紧急关注开场",
        role: "hook",
        cameraZh: "近景平视，沉稳直接抓重点",
        cameraEn: "Crisp eye-level close-up, calm urgent focus, steady framing, 50mm lens",
        visualZh: `${leadName}神情沉稳专注，第一时间讲清「${shortTitle}」最需要关注的核心情况。`,
        visualEn: "Composed earnest expression looking straight into lens, clean neutral broadcast studio lighting, calm credibility",
        soloLine: isEarthquakeOrDisaster
          ? `刚刚关注到${shortTitle}，这几件事务必先核实。`
          : `提醒大家留意${shortTitle}，关系到切身安全。`,
        dualQuestion: `${shortTitle}最新情况怎么样，需要担心吗？`,
        dualAnswer: "先别慌，先把权威通报和注意事项一次讲清。",
        narrationLine: `重点提醒，关于${shortTitle}，这几点务必提前看清。`,
        tone: "沉稳清晰、直击重点",
        sfxAndBgm: "干净克制新闻轻节奏，无惊悚刺耳音效",
        onScreenText: `重要提醒：${shortTitle}`,
        transition: "干脆硬切入权威事实",
      },
      {
        beat: "权威事实核查",
        role: "fact",
        cameraZh: "中景稳态平拍，手势干练克制",
        cameraEn: "Steady balanced medium shot, authoritative calm hand gestures, crisp architectural backdrop",
        visualZh: `${leadName}对照最新公开信息，冷静复述已核实的关键事实，不传未经证实的消息。`,
        visualEn: "Calm composed posture with steady factual delivery, crisp clean studio lighting",
        soloLine: `目前公开确认的情况很明确，${factA}。`,
        dualQuestion: "目前官方或权威渠道确认了什么消息？",
        dualAnswer: `已核实的核心事实是，${factA}。`,
        narrationLine: `以目前公开通报为准，${factA}。`,
        tone: "冷静客观",
        sfxAndBgm: "新闻轻律动平稳延续",
        onScreenText: `已核实情况：${factA.slice(0, 14)}`,
        transition: "平滑切入切身影响",
      },
      {
        beat: "切身影响与误区澄清",
        role: "conflict",
        cameraZh: "中近景轻推，明确划清谣言与事实",
        cameraEn: "Tight medium gentle push-in, focused reassuring gaze, clean neutral lighting",
        visualZh: `${leadName}摇头提醒大家别轻信网传截图，盯紧真正影响自己和家人的部分。`,
        visualEn: "Gentle reassuring shake of head dismissing rumors, steady calm expression, clear focus",
        soloLine: "网上传言很多，切记只看权威发布别乱转发。",
        dualQuestion: "现在网上各种说法满天飞，最容易踩什么坑？",
        dualAnswer: "最忌轻信未核实截图，紧盯本地官方通知最稳。",
        narrationLine: "面对突发信息，最怕被假消息带偏，务必以官方为准。",
        tone: "笃定安抚",
        sfxAndBgm: "人声突出，背景轻收",
        onScreenText: "不信未经核实传言，紧盯权威通报",
        transition: "顺切至实操应对清单",
      },
      {
        beat: "普通人应对清单",
        role: "action",
        cameraZh: "中景平视，干脆比出两点要点",
        cameraEn: "Clear medium shot, counting two practical steps cleanly on fingers, bright clear lighting",
        visualZh: `${leadName}竖起手指逐条说明普通人当下立刻能做的准备动作。`,
        visualEn: "Counts two crisp actionable steps calmly with clear hand gestures, reliable friendly demeanor",
        soloLine: isEarthquakeOrDisaster
          ? "排查隐患避开危险区，保持手机通畅备好应急物。"
          : "先自查自己是否涉及，有问题第一时间走官方通道。",
        dualQuestion: "那我们普通人现在立刻该做哪两件事？",
        dualAnswer: isEarthquakeOrDisaster
          ? "避开风险区域，同时和家人报平安备好应急物品。"
          : "先核对自己是否受影响，保留凭证走官方渠道。",
        narrationLine: isEarthquakeOrDisaster
          ? "第一时间远离隐患区域，保持通讯畅通并留意后续预警。"
          : "先自查是否受影响，保存相关记录并按官方指引处理。",
        tone: "清晰务实、节奏明快",
        sfxAndBgm: "两点提示轻音，干脆利落",
        onScreenText: isEarthquakeOrDisaster ? "远离隐患区 · 留意权威预警" : "先自查核对 · 走官方通道",
        transition: "切入转发提醒收尾",
      },
      {
        beat: "暖心转发提醒收尾",
        role: "cta",
        cameraZh: "中景缓拉，语气真诚关切",
        cameraEn: "Gentle pull-back to warm medium frame, sincere caring nod to camera",
        visualZh: `${leadName}真诚点头，提醒观众把这份实用信息顺手转给家里老人或身边亲友。`,
        visualEn: "Sincere caring expression with calm reassuring nod straight into lens, clean studio frame",
        soloLine: "顺手转给家人群提个醒，平安比什么都重要。",
        dualQuestion: "最后还有什么特别想叮嘱大家的？",
        dualAnswer: "记得顺手转给亲友群，多一份提醒就多一份安心。",
        narrationLine: "可以把这条提醒转给身边亲友，愿大家都平平安安。",
        tone: "温暖真诚",
        sfxAndBgm: "最后 1.5 秒温和收束",
        onScreenText: "顺手转给亲友群 · 平安第一",
        transition: "自然淡出",
      },
      {
        beat: "补充 · 后续跟踪节点",
        role: "turn",
        cameraZh: "中近景平拍",
        cameraEn: "Steady medium close-up, calm informed tone",
        visualZh: `${leadName}补充接下来需要持续关注的官方动态。`,
        visualEn: "Steady informative delivery, clean studio depth",
        soloLine: factB ? `后续还要继续留意，${factB}。` : "接下来 24 小时很关键，有新通报我会及时同步。",
        dualQuestion: "接下来还要重点关注什么动态？",
        dualAnswer: factB ? `紧盯这条进展，${factB}。` : "留意接下来 24 小时的权威续报，别放松警惕。",
        narrationLine: "接下来持续留意权威续报，及时调整日常安排。",
        tone: "稳健清晰",
        sfxAndBgm: "轻脉冲延续",
        onScreenText: "持续关注权威最新通报",
        transition: "平滑衔接",
      },
      {
        beat: "补充 · 细节核验",
        role: "deep_a",
        cameraZh: "中景稳推",
        cameraEn: "Measured medium push-in, calm reassuring tone",
        visualZh: `${leadName}补充说明日常核验信息渠道的方法。`,
        visualEn: "Clear reassuring hand motion, crisp clean studio light",
        soloLine: "收藏本地应急和官方号，关键时刻不抓瞎。",
        dualQuestion: "平时怎么第一时间拿到准消息？",
        dualAnswer: "直接认准本地权威发布号，比刷小道消息快得多。",
        narrationLine: "认准权威信息渠道，关键时刻才能最快做出判断。",
        tone: "务实可靠",
        sfxAndBgm: "平稳轻节奏",
        onScreenText: "认准官方发布号，关键时刻不慌",
        transition: "自然切镜",
      },
      {
        beat: "补充 · 家庭准备",
        role: "deep_b",
        cameraZh: "近景平视",
        cameraEn: "Warm eye-level close-up, friendly practical delivery",
        visualZh: `${leadName}温和收束，强调日常多一分准备少一分慌乱。`,
        visualEn: "Calm warm nod, natural studio lighting",
        soloLine: "平时多留一份心眼，真遇事才能稳稳应对。",
        dualQuestion: "最重要的心态是什么？",
        dualAnswer: "不焦虑也不大意，按清单准备就能稳住阵脚。",
        narrationLine: "平时多一分准备，真遇到变化就能少一分慌乱。",
        tone: "平和踏实",
        sfxAndBgm: "温和钢琴垫底",
        onScreenText: "多一分准备，少一分慌乱",
        transition: "自然切入收尾",
      },
    ];
  }

  if (archetype === "tech_ai") {
    return [
      {
        beat: "反常识技术亮点开场",
        role: "hook",
        cameraZh: "近景轻推，眼神带兴奋与锐度",
        cameraEn: "Sharp medium close-up with smooth slow push-in, energized insightful eye contact, sleek cool-rim studio lighting",
        visualZh: `${leadName}神情兴奋而干练，开场一句点出「${shortTitle}」最炸裂的体验变化。`,
        visualEn: "Energized tech presenter leaning subtly toward camera with crisp focus, modern minimal tech studio with subtle cool-blue rim light",
        soloLine: `${shortTitle}刚出来，体验和以前完全不一样了。`,
        dualQuestion: `${shortTitle}刷屏了，这次真有那么强吗？`,
        dualAnswer: "真不是小修小补，这次连底层用法都变了。",
        narrationLine: `${shortTitle}刚刚落地，行业的工作流可能要重写了。`,
        tone: "利落有前沿感",
        sfxAndBgm: "轻脆电子脉冲起势（BPM 108），干脆现代",
        onScreenText: `${shortTitle}，玩法彻底变了`,
        transition: "干脆硬切入核心突破",
      },
      {
        beat: "核心突破一句话讲透",
        role: "fact",
        cameraZh: "中景稳态平拍，手势利落",
        cameraEn: "Balanced medium shot, crisp modern studio light, precise open-palm gesture",
        visualZh: `${leadName}抛开晦涩参数，用大白话直接说透这次更新到底解决了什么卡点。`,
        visualEn: "Explains clearly with crisp confident hand gestures in a sleek modern studio, sharp focus",
        soloLine: `说人话，这次最硬核的突破是${factA}。`,
        dualQuestion: "别念参数了，用大白话说这次强在哪？",
        dualAnswer: `核心突破就一句，${factA}。`,
        narrationLine: `抛开复杂参数，核心突破在于${factA}。`,
        tone: "通俗干脆",
        sfxAndBgm: "轻快现代电子节拍延续",
        onScreenText: `核心突破：${factA.slice(0, 14)}`,
        transition: "顺切至新旧对比",
      },
      {
        beat: "新旧体验直观对比",
        role: "conflict",
        cameraZh: "中近景轻推，左右手势做直观对比",
        cameraEn: "Tight medium shot with subtle lateral camera glide, clear contrasting hand gestures",
        visualZh: `${leadName}左右手势直观比划，对比过去折腾半天与现在一步到位的体验差距。`,
        visualEn: "Compares old vs new workflow effortlessly with crisp left-to-right hand gestures, sharp modern studio lighting",
        soloLine: "以前得反复调试折腾，现在门槛直接打下来了。",
        dualQuestion: "和上一代工具比，体感差距真的很大吗？",
        dualAnswer: "差太远了，以前靠堆时间，现在直接省出一大半。",
        narrationLine: "对比上一代方案，它把最耗时间的步骤直接压缩了。",
        tone: "对比鲜明、有说服力",
        sfxAndBgm: "轻微金属质感转场音，节奏明快",
        onScreenText: "告别繁琐调试，效率直接翻倍",
        transition: "快切至真实局限",
      },
      {
        beat: "冷静实测边界",
        role: "turn",
        cameraZh: "近景平视，保持客观克制",
        cameraEn: "Steady close-up, composed objective expression, balanced warm key and cool rim light",
        visualZh: `${leadName}不盲目吹捧，冷静指出当前版本的适用范围与还不够完美的地方。`,
        visualEn: "Objective candid expression with subtle thoughtful nod, crisp modern editorial look",
        soloLine: "但它也不是万能药，复杂场景依然得靠人把关。",
        dualQuestion: "听着很神，那有没有现阶段搞不定的短板？",
        dualAnswer: "有，常规提效极快，但高难度判断还得人来兜底。",
        narrationLine: "不过别神话它，常规场景提效惊人，关键把关仍在人。",
        tone: "客观清醒",
        sfxAndBgm: "节拍微收，凸显理性克制",
        onScreenText: "提效神器，但关键判断仍靠人",
        transition: "切入实操建议",
      },
      {
        beat: "普通人怎么立刻用上",
        role: "action",
        cameraZh: "中景轻推，语气务实有行动感",
        cameraEn: "Dynamic medium push-in, upbeat practical hand gestures, crisp modern lighting",
        visualZh: `${leadName}直接告诉观众今天就能用它在哪类高频任务里省时间。`,
        visualEn: "Upbeat practical delivery pointing gently forward with confident energy, sleek clean studio",
        soloLine: "先拿它接管重复整理工作，马上就能尝到红利。",
        dualQuestion: "那我们普通人今天就能怎么用起来？",
        dualAnswer: "先丢给它最繁琐的初稿整理，省下时间做判断。",
        narrationLine: "最快上手的办法，就是先用它接管重复性初稿工作。",
        tone: "务实干脆",
        sfxAndBgm: "轻快清脆节奏抬升",
        onScreenText: "先接管重复工作，立刻吃第一波红利",
        transition: "平滑切入收尾",
      },
      {
        beat: "趋势落点与互动收尾",
        role: "cta",
        cameraZh: "中景缓拉，自信微笑",
        cameraEn: "Smooth slow pull-back to clean medium shot, confident warm smile straight into lens",
        visualZh: `${leadName}微笑点头，邀请观众在评论区分享自己最想拿它替代哪项工作。`,
        visualEn: "Confident warm smile looking straight into camera, smooth slow pull-back in sleek modern studio",
        soloLine: "你最想拿它帮你干哪件活？评论区告诉我。",
        dualQuestion: "你会第一时间上手试试吗？",
        dualAnswer: "你最想用它替代哪项工作？评论区聊聊看法。",
        narrationLine: "你最想拿它帮你省下哪项工作？评论区聊聊。",
        tone: "干脆友好",
        sfxAndBgm: "电子和弦干净收束",
        onScreenText: "你最想拿它干哪件活？评论区见",
        transition: "干脆淡出",
      },
      {
        beat: "深层观察 · 生态竞争",
        role: "deep_a",
        cameraZh: "中景微移",
        cameraEn: "Subtle lateral slider medium shot, analytical tech demeanor",
        visualZh: `${leadName}点出这项进展背后，整个上下游生态正在发生连锁反应。`,
        visualEn: "Composed analytical gesture in modern studio, clean depth of field",
        soloLine: factB ? `再看行业联动，${factB}。` : "模型卷完参数，接下来真正拼的是谁更贴近工作流。",
        dualQuestion: "这波更新对行业格局有什么影响？",
        dualAnswer: "纯拼参数时代过去了，接下来拼谁真能进工作流。",
        narrationLine: "参数竞赛告一段落，接下来拼的是谁能真正落地。",
        tone: "有格局感",
        sfxAndBgm: "沉稳现代电子铺底",
        onScreenText: "告别参数内卷，拼真实工作流落地",
        transition: "自然衔接",
      },
      {
        beat: "深层观察 · 成本拐点",
        role: "deep_b",
        cameraZh: "近景平视",
        cameraEn: "Sharp close-up, confident calm tone",
        visualZh: `${leadName}总结技术普惠节奏，提示早用早建立体感优势。`,
        visualEn: "Assured calm eye contact, crisp rim lighting",
        soloLine: "工具迭代太快，亲自用一次胜过看十篇评测。",
        dualQuestion: "面对天天更新的 AI，最怕什么？",
        dualAnswer: "最怕只看不试，亲手跑通一个场景最值钱。",
        narrationLine: "工具更新极快，亲手跑通一个场景远胜看十篇评测。",
        tone: "笃定提气",
        sfxAndBgm: "轻盈上扬收束",
        onScreenText: "亲手跑通一个场景，胜看十篇评测",
        transition: "平滑切入收尾",
      },
    ];
  }

  if (archetype === "finance_biz") {
    return [
      {
        beat: "反差开场抓利益点",
        role: "hook",
        cameraZh: "近景缓推，眼神犀利沉稳",
        cameraEn: "Sharp medium close-up, slow dolly push-in, calm authoritative gaze, refined slate-and-amber studio lighting",
        visualZh: `${leadName}沉稳直视镜头，一句点出「${shortTitle}」背后真正牵动钱袋子的变化。`,
        visualEn: "Composed confident financial commentator leaning slightly forward, refined warm key light and subtle slate background",
        soloLine: `${shortTitle}背后，真正影响钱袋子的是这一步。`,
        dualQuestion: `${shortTitle}刷屏了，对普通人钱包影响大吗？`,
        dualAnswer: "影响不小，表层看涨跌，底层其实是资金换方向。",
        narrationLine: `${shortTitle}引发市场波动，真正关键的信号藏在资金里。`,
        tone: "沉稳犀利",
        sfxAndBgm: "现代财经轻低频脉冲起势，克制高级",
        onScreenText: `${shortTitle}，钱袋子信号来了`,
        transition: "硬切入关键事实",
      },
      {
        beat: "关键事实与数字锚点",
        role: "fact",
        cameraZh: "中景稳拍，表达条理分明",
        cameraEn: "Steady medium shot, poised financial presenter posture, clean uncluttered studio frame",
        visualZh: `${leadName}干脆交代已落地的市场事实，不渲染焦虑。`,
        visualEn: "Measured authoritative hand gesture explaining facts calmly, refined studio depth",
        soloLine: `先看已经落地的硬事实，${factA}。`,
        dualQuestion: "先抛开猜测，眼下最实在的事实是什么？",
        dualAnswer: `摆在台面上的事实很清楚，${factA}。`,
        narrationLine: `先看最核心的客观变化，${factA}。`,
        tone: "冷静客观",
        sfxAndBgm: "平稳财经律动",
        onScreenText: `核心变化：${factA.slice(0, 14)}`,
        transition: "平滑推进至利益拆解",
      },
      {
        beat: "谁受益、谁承压",
        role: "conflict",
        cameraZh: "中近景微侧切，清晰拆解两面性",
        cameraEn: "Tight medium shot with slight side angle, clear composed expression",
        visualZh: `${leadName}双手稳健对比，点清产业链里谁拿走溢价、谁在扛成本。`,
        visualEn: "Balanced comparing hand gesture illustrating market winners and pressure points, crisp studio lighting",
        soloLine: "热闹背后从来不是普涨，有人赚溢价就有人扛成本。",
        dualQuestion: "这波变化里，到底谁在受益、谁在承压？",
        dualAnswer: "握有定价权的拿走利润，靠补贴硬撑的会最难受。",
        narrationLine: "每一轮格局变化，都是利润重新向头部集中的过程。",
        tone: "犀利清晰",
        sfxAndBgm: "节奏微提，干脆利落",
        onScreenText: "有人拿走溢价，有人扛住成本",
        transition: "顺切至底层判断",
      },
      {
        beat: "底层周期与真账判断",
        role: "turn",
        cameraZh: "中景稳推，神态笃定",
        cameraEn: "Confident medium push-in, calm decisive gaze, refined editorial lighting",
        visualZh: `${leadName}冷静拆开短期情绪与长期供需，给出清醒商业视角。`,
        visualEn: "Decisive composed gesture emphasizing a core insight, refined warm-and-slate studio mood",
        soloLine: "短期看情绪冲高，中长期只看真实需求能不能接住。",
        dualQuestion: "那这波热度到底是昙花一现，还是真趋势？",
        dualAnswer: "盯住真实成交和现金流，光靠喊口号走不远。",
        narrationLine: "短期走势看情绪，但能走远的永远靠真实需求兑现。",
        tone: "透彻冷静",
        sfxAndBgm: "轻金属转场音，层次分明",
        onScreenText: "短期看情绪，长期看真实需求",
        transition: "切入普通人避坑底线",
      },
      {
        beat: "普通人避坑与操作底线",
        role: "action",
        cameraZh: "近景平视，务实叮嘱",
        cameraEn: "Eye-level close-up, grounded trustworthy expression, clean lighting",
        visualZh: `${leadName}给出普通人守住本金与现金流的具体底线。`,
        visualEn: "Sincere grounded delivery with subtle firm nod, clean uncluttered background",
        soloLine: "记住一条底线，看不懂的钱不追高，留足现金流。",
        dualQuestion: "普通人眼下最稳妥的应对策略是什么？",
        dualAnswer: "别在最热闹时盲目追高，守好现金流比博一把稳。",
        narrationLine: "对普通家庭来说，不盲目追高、守好现金流永远第一。",
        tone: "稳健务实",
        sfxAndBgm: "清脆提示节奏",
        onScreenText: "不盲目追高，留足安全现金流",
        transition: "缓拉进入收尾",
      },
      {
        beat: "冷静金句与互动收尾",
        role: "cta",
        cameraZh: "中景缓拉，从容微笑",
        cameraEn: "Smooth slow pull-back to clean medium frame, calm assured smile to lens",
        visualZh: `${leadName}从容微笑收尾，邀请观众聊聊自己的观察。`,
        visualEn: "Calm assured smile straight into lens, smooth pull-back in refined editorial studio",
        soloLine: "这波风向你看多还是观望？评论区聊聊判断。",
        dualQuestion: "那你自己对接下来怎么看？",
        dualAnswer: "你现在是偏乐观还是先观望？评论区说说看。",
        narrationLine: "面对这波变化，你偏乐观还是先观望？评论区聊聊。",
        tone: "从容有余韵",
        sfxAndBgm: "最后 1.5 秒钢琴低音收束",
        onScreenText: "你看多还是先观望？评论区聊聊",
        transition: "平稳淡出",
      },
      {
        beat: "深层补充 · 历史参照",
        role: "deep_a",
        cameraZh: "中景平拍",
        cameraEn: "Steady medium shot, thoughtful experienced demeanor",
        visualZh: `${leadName}拉长三年视角对照历史同类周期。`,
        visualEn: "Thoughtful composed posture, subtle rim light",
        soloLine: factB ? `联动来看，${factB}。` : "回看过去三年类似行情，每次狂热后都会回归估值。",
        dualQuestion: "历史上类似行情最后一般怎么走？",
        dualAnswer: "每次都是情绪先跑前面，最后老老实实回归业绩。",
        narrationLine: "拉长三年周期看，所有溢价最终都会向真实业绩回归。",
        tone: "沉稳有纵深",
        sfxAndBgm: "低音弦乐铺底",
        onScreenText: "三年周期律：终将回归真实业绩",
        transition: "自然顺切",
      },
      {
        beat: "深层补充 · 领先指标",
        role: "deep_b",
        cameraZh: "近景稳推",
        cameraEn: "Clean close-up push-in, calm focused expression",
        visualZh: `${leadName}点出接下来最值得盯紧的一个真实指标。`,
        visualEn: "Poised confident gaze, clean studio backdrop",
        soloLine: "接下来盯紧真实复购和订单，它比热搜诚实得多。",
        dualQuestion: "接下来半年最该盯哪一个信号？",
        dualAnswer: "盯紧真实订单和利润率，数据比热搜诚实得多。",
        narrationLine: "未来半年，盯紧真实订单和利润率，比看热搜准得多。",
        tone: "果断清晰",
        sfxAndBgm: "轻脉冲引导收尾",
        onScreenText: "盯紧订单与利润，比热搜更诚实",
        transition: "平滑切入收尾",
      },
    ];
  }

  if (archetype === "entertainment") {
    return [
      {
        beat: "名场面热聊开场",
        role: "hook",
        cameraZh: "近景明快轻推，表情生动自然",
        cameraEn: "Lively medium close-up, bright warm studio lighting, expressive engaging smile and eye contact",
        visualZh: `${leadName}带着轻松笑意直视镜头，一句把观众拉进「${shortTitle}」的热聊氛围。`,
        visualEn: "Expressive lively host leaning slightly in with warm smile, vibrant cozy studio bokeh lighting",
        soloLine: `${shortTitle}直接刷屏了，你刷到名场面了吗？`,
        dualQuestion: `${shortTitle}怎么一夜之间全网都在玩梗？`,
        dualAnswer: "因为这次反差感太强，连路人都忍不住停下来看。",
        narrationLine: `${shortTitle}瞬间引爆全网，到底戳中了什么爽点？`,
        tone: "明快轻松、有感染力",
        sfxAndBgm: "轻快流行节拍（BPM 116），氛围明快",
        onScreenText: `${shortTitle}，全网都在刷！`,
        transition: "快切进入爆火拆解",
      },
      {
        beat: "爆火名场面还原",
        role: "fact",
        cameraZh: "中景活力平拍，肢体自然放松",
        cameraEn: "Upbeat medium shot, expressive relaxed hand gestures, warm colorful studio bokeh",
        visualZh: `${leadName}绘声绘色还原最出圈的那个关键片段。`,
        visualEn: "Animated authentic storytelling expression with natural hand gestures, warm vibrant studio frame",
        soloLine: `最出圈的就是这一幕，${factA}。`,
        dualQuestion: "还没补课的朋友最该看哪一段？",
        dualAnswer: `直接看最出圈这段，${factA}。`,
        narrationLine: `引爆讨论的核心瞬间很直观，${factA}。`,
        tone: "生动鲜活",
        sfxAndBgm: "轻快鼓点稳定律动",
        onScreenText: `出圈瞬间：${factA.slice(0, 14)}`,
        transition: "轻快跳切",
      },
      {
        beat: "幕后反差与情绪密码",
        role: "conflict",
        cameraZh: "中近景轻推，表情带惊喜感",
        cameraEn: "Tight medium shot with smooth push-in, playful insightful smile",
        visualZh: `${leadName}点出真正让观众上头的不是营销，而是那股真实不端着的反差感。`,
        visualEn: "Warm genuine chuckle and insightful nod, crisp facial detail, soft ambient studio glow",
        soloLine: "观众早就看腻了套路，真实不端着才最打动人。",
        dualQuestion: "为啥同类内容那么多，偏偏它能火出圈？",
        dualAnswer: "太真实了，没有硬凹人设，反而戳中大家笑点和泪点。",
        narrationLine: "观众早就不吃工业套路了，真实鲜活才是最强流量。",
        tone: "共鸣轻快",
        sfxAndBgm: "清脆转场音效，情绪上扬",
        onScreenText: "不端着、够真实，才最打动人",
        transition: "顺切至金句点评",
      },
      {
        beat: "走心共鸣落点",
        role: "turn",
        cameraZh: "近景平视，温暖真诚",
        cameraEn: "Warm eye-level close-up, sincere relaxed smile, soft cinematic backlight",
        visualZh: `${leadName}语速微缓，把热闹拉回一份好作品、好状态带来的情绪价值。`,
        visualEn: "Gentle heartfelt smile speaking naturally to lens, warm soft cinematic studio glow",
        soloLine: "好内容不用买热搜，观众自然会用点赞投票。",
        dualQuestion: "说到底，大家爱看的到底是什么？",
        dualAnswer: "看的是诚意，只要作品够硬，观众一定会买账。",
        narrationLine: "好作品从来不怕晚，只要够有诚意，观众自然买账。",
        tone: "真诚温暖",
        sfxAndBgm: "旋律微暖，舒展自然",
        onScreenText: "作品够有诚意，观众自然买账",
        transition: "缓拉进入互动投票",
      },
      {
        beat: "互动投票收尾",
        role: "cta",
        cameraZh: "中景缓拉，活力挥手互动",
        cameraEn: "Smooth pull-back to lively medium shot, warm engaging smile straight to lens",
        visualZh: `${leadName}微笑看向镜头，邀请大家打分或说出最喜欢的一幕。`,
        visualEn: "Warm inviting smile straight to camera, lively cozy studio backdrop",
        soloLine: "满十分你给这一波打几分？评论区晒出你的分。",
        dualQuestion: "你给这波表现打几分？",
        dualAnswer: "满分十分你打几分？最喜欢哪一幕评论区见。",
        narrationLine: "满分十分你给这波打几分？评论区聊聊你最爱的瞬间。",
        tone: "热情轻松",
        sfxAndBgm: "明快和弦利落收尾",
        onScreenText: "满分 10 分，你打几分？",
        transition: "干脆淡出",
      },
      {
        beat: "补充 · 二创热梗",
        role: "action",
        cameraZh: "中景平拍",
        cameraEn: "Upbeat medium shot, playful authentic delivery",
        visualZh: `${leadName}聊到网友的评论区二创比正片还精彩。`,
        visualEn: "Amused genuine expression gesturing casually, bright warm studio",
        soloLine: factB ? `网友脑洞更绝，${factB}。` : "现在评论区二创满天飞，快乐直接翻了好几倍。",
        dualQuestion: "网友的反应是不是比正片还好玩？",
        dualAnswer: "必须的，评论区全是神评，看一条能笑半天。",
        narrationLine: "全网二创接力，让这波快乐直接发酵出了新高度。",
        tone: "风趣轻松",
        sfxAndBgm: "轻盈弹跳音效",
        onScreenText: "评论区二创，快乐直接翻倍",
        transition: "快切",
      },
      {
        beat: "补充 · 幕后细节",
        role: "deep_a",
        cameraZh: "中近景",
        cameraEn: "Warm medium close-up, sincere admiring expression",
        visualZh: `${leadName}顺带提一句台前惊艳背后的长期打磨。`,
        visualEn: "Sincere appreciative nod, warm clean lighting",
        soloLine: "看似一夜爆红，其实背后早就默默攒了很久功夫。",
        dualQuestion: "这真是运气好碰巧火的吗？",
        dualAnswer: "哪有纯靠运气的，都是台下攒够了底气才接得住。",
        narrationLine: "看似突然出圈，背后其实是长期积累接住了机会。",
        tone: "诚恳走心",
        sfxAndBgm: "温暖旋律铺底",
        onScreenText: "台下攒足底气，才能接住流量",
        transition: "平滑切镜",
      },
      {
        beat: "补充 · 后续期待",
        role: "deep_b",
        cameraZh: "近景平视",
        cameraEn: "Bright close-up, optimistic friendly gaze",
        visualZh: `${leadName}展望下一波看点。`,
        visualEn: "Optimistic friendly smile, cozy studio lighting",
        soloLine: "热度能走多远，就看后面还能不能接着出好活。",
        dualQuestion: "接下来最期待什么？",
        dualAnswer: "期待稳住心态，继续拿扎实作品说话。",
        narrationLine: "期待这份热度之后，还能带来更多让人记住的作品。",
        tone: "期待友好",
        sfxAndBgm: "轻快和弦过渡",
        onScreenText: "期待继续拿好作品说话",
        transition: "切入收尾",
      },
    ];
  }

  // Geopolitics / Major Macro Policy
  return [
    {
      beat: "重磅信号开场",
      role: "hook",
      cameraZh: "近景沉稳轻推，庄重清晰",
      cameraEn: "Composed medium close-up, slow deliberate push-in, authoritative calm eye contact, newsroom studio lighting",
      visualZh: `${leadName}神情沉稳笃定，开场点出「${shortTitle}」释放的关键风向信号。`,
      visualEn: "Dignified composed commentator looking steadily into lens, refined broadcast newsroom studio lighting, clean depth",
      soloLine: `${shortTitle}释放了关键信号，这三个看点别漏掉。`,
      dualQuestion: `${shortTitle}全球都在盯，这次最关键的信号是什么？`,
      dualAnswer: "表面看礼节表态，真正核心是接下来定调的方向。",
      narrationLine: `${shortTitle}牵动全球目光，背后释放的信号远比表面深。`,
      tone: "沉稳大气、节奏清晰",
      sfxAndBgm: "克制低音弦乐脉冲起势，稳重有纵深",
      onScreenText: `${shortTitle}：关键信号解读`,
      transition: "稳切入核心事实",
    },
    {
      beat: "核心看点提炼",
      role: "fact",
      cameraZh: "中景稳态平拍，手势沉稳有力",
      cameraEn: "Balanced steady medium shot, composed measured hand gesture, clean newsroom backdrop",
      visualZh: `${leadName}提炼公开通报中最有分量的一条实质信息。`,
      visualEn: "Measured poised posture delivering verified details clearly, dignified studio light",
      soloLine: `从公开表述看，最核心的落点是${factA}。`,
      dualQuestion: "先把最实在的干货提炼出来，核心说了什么？",
      dualAnswer: `最核心的实质信息很清楚，${factA}。`,
      narrationLine: `梳理公开信息，最值得关注的实质内容是${factA}。`,
      tone: "严谨清晰",
      sfxAndBgm: "弦乐低频平稳推进",
      onScreenText: `核心看点：${factA.slice(0, 14)}`,
      transition: "顺切至各方诉求",
    },
    {
      beat: "各方真实诉求",
      role: "conflict",
      cameraZh: "中近景微侧切，剖析博弈焦点",
      cameraEn: "Tight medium shot with slight angle shift, composed analytical expression",
      visualZh: `${leadName}冷静拆解各方眼下的核心关切与现实考量。`,
      visualEn: "Analytical composed gaze, measured balanced hand gesture showing mutual priorities, crisp lighting",
      soloLine: "大家坐下来谈，本质都在为各自现实利益找平衡。",
      dualQuestion: "各方坐到同一张桌子上，真正在意的分别是什么？",
      dualAnswer: "既要守住核心底线，又都希望把风险控制在可控范围。",
      narrationLine: "大国互动的底层逻辑很务实，守住底线同时管控风险。",
      tone: "客观透彻",
      sfxAndBgm: "弦乐层次微升，保持沉稳",
      onScreenText: "守住核心底线 · 管控外溢风险",
      transition: "稳切至现实传导",
    },
    {
      beat: "对行业与普通人的传导",
      role: "turn",
      cameraZh: "中景稳推，拉近现实体感",
      cameraEn: "Steady medium push-in, relatable grounded expression, warm balanced studio key light",
      visualZh: `${leadName}把宏观大事件翻译成外贸、汇率、科技或日常生活的具体影响。`,
      visualEn: "Relatable calm explanation connecting macro events to everyday life with clear steady gestures",
      soloLine: "落到普通人身边，最先传导的就是汇率与外贸预期。",
      dualQuestion: "这种大新闻离我们很远吗，会怎么影响日常？",
      dualAnswer: "其实不远，外贸订单、汇率和科技供应链都会先有反应。",
      narrationLine: "宏观信号最终会沿供应链、汇率与预期传导到日常。",
      tone: "深入浅出",
      sfxAndBgm: "柔和脉冲推进",
      onScreenText: "传导路径：外贸 · 汇率 · 供应链",
      transition: "切入冷静观察建议",
    },
    {
      beat: "未来观察锚点",
      role: "action",
      cameraZh: "近景平视，笃定清晰",
      cameraEn: "Eye-level close-up, calm confident delivery, clean editorial lighting",
      visualZh: `${leadName}提醒大家别被单日标题牵着走，看后续实质动作落不落地。`,
      visualEn: "Calm assured eye contact with slight firm nod, refined studio backdrop",
      soloLine: "看大局别只听口号，盯紧后续具体协议落不落地。",
      dualQuestion: "接下来判断走势，我们主要看什么？",
      dualAnswer: "听其言更要观其行，盯紧后续实质举措有没有落地。",
      narrationLine: "判断后续走向，关键不在表态，而在具体举措能否落地。",
      tone: "冷静清醒",
      sfxAndBgm: "清晰定调过渡",
      onScreenText: "听其言观其行，看后续实质落地",
      transition: "缓拉进入收尾",
    },
    {
      beat: "沉稳互动收尾",
      role: "cta",
      cameraZh: "中景缓拉，从容微笑",
      cameraEn: "Smooth slow pull-back to balanced medium frame, dignified warm smile straight to lens",
      visualZh: `${leadName}从容收尾，邀请观众一起讨论对后续走势的判断。`,
      visualEn: "Dignified warm smile looking straight into camera, smooth slow pull-back",
      soloLine: "你觉得接下来风向会怎么走？评论区聊聊看法。",
      dualQuestion: "最后把问题留给屏幕前的朋友？",
      dualAnswer: "你看好后续走向稳步缓和吗？评论区聊聊判断。",
      narrationLine: "你认为接下来局势会如何演变？欢迎在评论区聊聊。",
      tone: "沉稳开放",
      sfxAndBgm: "弦乐低音和弦自然淡出",
      onScreenText: "你怎么看后续走向？评论区聊聊",
      transition: "平稳淡出",
    },
    {
      beat: "补充 · 关联动态",
      role: "deep_a",
      cameraZh: "中景稳拍",
      cameraEn: "Steady medium shot, thoughtful authoritative presence",
      visualZh: `${leadName}串联第二条公开动态，补全全局拼图。`,
      visualEn: "Composed analytical posture adding context smoothly",
      soloLine: factB ? `结合另一条动态看，${factB}。` : "把近期几场互动连起来看，节奏其实非常连贯。",
      dualQuestion: "结合近期其他消息，能看出什么脉络？",
      dualAnswer: factB ? `连起来看很清楚，${factB}。` : "近几周的动作前后呼应，都在为下一阶段铺路。",
      narrationLine: "把近期几条线索连起来看，整体节奏其实高度连贯。",
      tone: "纵深感强",
      sfxAndBgm: "稳健低音延续",
      onScreenText: "多条线索串联，节奏高度连贯",
      transition: "自然顺切",
    },
    {
      beat: "补充 · 长期视角",
      role: "deep_b",
      cameraZh: "近景平视",
      cameraEn: "Composed close-up, calm steady lighting",
      visualZh: `${leadName}以稳健心态总结宏观变化中的确定性。`,
      visualEn: "Calm grounded gaze, clean studio backdrop",
      soloLine: "外部风浪越急，越要稳住自己的核心节奏。",
      dualQuestion: "面对外部变化，普通人最该稳住什么？",
      dualAnswer: "看懂大势不盲动，把自己的确定性做好最关键。",
      narrationLine: "外部风浪越大，看清大势、稳住自身节奏就越重要。",
      tone: "沉稳坚定",
      sfxAndBgm: "弦乐轻收",
      onScreenText: "看清大势，稳住自身节奏",
      transition: "平滑切入收尾",
    },
  ];
}

// ---------- TopicBrief Archetype-Adaptive Synthesis (Replaces Hardcoded Finance Shell in client.ts) ----------

export interface ArchetypeBriefBundle {
  archetype: NarrativeArchetypeId;
  archetypeLabel: string;
  dominant_emotions: string[];
  audience_pain_points: string[];
  debate_axes: string[];
  golden_quotes: string[];
  core_essence: string;
  underlying_drivers: string[];
  contrarian_angles: Array<{ angle_title: string; thesis: string; target_audience: string }>;
  wechat_titles: string[];
  wechat_core_thesis: string;
  wechat_outline: Array<{ heading: string; key_points: string[] }>;
  video_hook_3s: string;
  video_duration_target: string;
  video_storyboard: Array<{
    time_range: string;
    visual_cue: string;
    voiceover: string;
    subtitle_highlight: string;
  }>;
  pinned_comment_cta: string;
  share_trigger: string;
  sticker_caption: string;
  sticker_hashtags: string[];
  channel_hooks: {
    wechat: string;
    douyin: string;
    xhs: string;
    x: string;
  };
}

export function buildArchetypeBriefBundle(
  topicTitle: string,
  confirmedFacts: string[],
  persona: string,
  matchedItems: RawItem[] = []
): ArchetypeBriefBundle {
  const categoryHint = matchedItems[0]?.category || "";
  const ctx = distillTopicContext(topicTitle, confirmedFacts, "auto", categoryHint);
  const meta = NARRATIVE_ARCHETYPE_META[ctx.archetype];
  const blueprints = buildNarrativeBeatBlueprints(ctx, "主理人");
  const shortT = ctx.shortTitle;

  // Build crisp, zero-cutoff video storyboard from the first 5-6 archetype beats
  const storyBeats = blueprints.slice(0, meta.defaultTargetShots);
  let secCursor = 0;
  const video_storyboard = storyBeats.map((b) => {
    const line = normalizeSpokenSentence(b.soloLine);
    const dur = recommendedSlotSecForLine(line, 5, 8);
    const start = secCursor;
    secCursor += dur;
    return {
      time_range: `${start}-${secCursor}s`,
      visual_cue: b.visualZh,
      voiceover: line,
      subtitle_highlight: b.onScreenText,
    };
  });
  const totalSec = secCursor;

  if (ctx.archetype === "social_legal") {
    const core = ctx.isLostPetDispute
      ? `「${ctx.cleanTitle}」引发广泛共鸣，本质不是单纯吃瓜，而是「原始归属权」与「后期用心照料和内容创作收益」的法理情理边界之争。`
      : `「${ctx.cleanTitle}」之所以迅速发酵，核心不在情绪站队，而在于个体权益、人情付出与规则边界的正面碰撞。`;
    return {
      archetype: ctx.archetype,
      archetypeLabel: meta.label,
      dominant_emotions: ["是非公平感", "同理心与代入感", "关注规则边界"],
      audience_pain_points: [
        ctx.isLostPetDispute
          ? "好心收养并倾注心血走红，原主回头索要收益，情理与法理怎么平衡？"
          : `面对「${shortT}」，站在当事双方立场究竟谁更委屈、谁更占理？`,
        "遇到类似纠纷，普通人怎么做才能既守规则又不吃哑巴亏？",
        "规则底线和人情温度发生冲突时，社会共识应该站在哪一边？",
      ],
      debate_axes: ["原始归属/规则底线 vs 后期投入/情理付出", "个案是非 vs 普适规则示范效应"],
      golden_quotes: ctx.isLostPetDispute
        ? [
            "“狗的归属可以依法谈，但流量收益是后期一点点拍出来的。”",
            "“法律保护物权，更不该寒了善意付出者的心。”",
          ]
        : [
            "“真正让人争论不休的，往往是规则底线和人心委屈撞了车。”",
            "“好规则既要守住底线，也要让人敢继续行善、不吃哑巴亏。”",
          ],
      core_essence: core,
      underlying_drivers: [
        "高度贴近普通人日常是非观，人人都有代入感",
        "情理与法理张力天然具备强评论讨论欲",
        `创作者视角：${persona}`,
      ],
      contrarian_angles: [
        {
          angle_title: ctx.isLostPetDispute
            ? "归属与收益拆解：宠物本身归谁，流量收益又该归谁？"
            : "双视角还原：把双方委屈和证据摆上桌面，一码归一码",
          thesis: ctx.isLostPetDispute
            ? "区分原物归属与后期内容创作价值，理清情理与法理边界。"
            : "不靠情绪扣帽子，从事实经过与权责边界给出清晰判断。",
          target_audience: "关注社会热点与法理是非的大众读者",
        },
        {
          angle_title: "普通人留证指南：遇到类似事怎么护住自己的善意？",
          thesis: "给出可直接照做的留证与沟通动作，避免好心办坏事。",
          target_audience: "爱收藏转发实用生活经验的视频号/小红书受众",
        },
        {
          angle_title: "换位思考：如果规则判错方向，会带来什么连锁反应？",
          thesis: "从个案延伸到社会信任成本，引发高质量理性讨论。",
          target_audience: "偏好深度观点与高价值评论互动的粉丝群体",
        },
      ],
      wechat_titles: [
        `${shortT}：吵翻全网的背后，真正卡住的是这层边界`,
        `评「${shortT}」：守住规则底线，也别寒了付出者的心`,
        `从「${shortT}」看懂一个现实：好心做事，为什么也要学会留证？`,
      ],
      wechat_core_thesis: core,
      wechat_outline: [
        { heading: "一、完整还原：到底发生了什么？", key_points: confirmedFacts.slice(0, 3) },
        { heading: "二、为什么全网吵成两派？情理与规则的正面碰撞", key_points: ["一方看重原始归属与规则", "另一方在乎真实心血与付出"] },
        { heading: "三、一码归一码：边界在哪，普通人该记住什么？", key_points: ["厘清权责与后期贡献边界", "遇事留证保护善意与自身权益"] },
      ],
      video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
      video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
      video_storyboard,
      pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
      share_trigger: "强是非代入感与换位思考提问，极易激发评论站队与好友转发讨论。",
      sticker_caption: [
        `${normalizeSpokenSentence(storyBeats[0].soloLine)}`,
        "",
        `01 事件经过：${ctx.factA}`,
        `02 核心边界：${ctx.isLostPetDispute ? "归属归归属，后期创作收益不能混为一谈。" : "情绪归情绪，权责与付出得一码归一码。"}`,
        `03 实用提醒：好心做事也要学会留痕留证，既守规则也护自己。`,
        "",
        `${normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine)} 👇`,
        `— By DAVYLAB`,
      ].join("\n"),
      sticker_hashtags: ["#社会观察", "#情理与法理", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
      channel_hooks: {
        wechat: `${shortT}：吵翻全网的背后，真正卡住的是情理与规则的边界`,
        douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
        xhs: `${shortT}吵翻了！看完理清情理与法理边界，普通人必存提醒`,
        x: `A viral debate over "${shortT}" raises a real question: where does legal ownership end and creative effort begin?`,
      },
    };
  }

  if (ctx.archetype === "breaking_safety") {
    const core = `「${ctx.cleanTitle}」属于高关注度民生/突发动态，核心价值在于第一时间核实权威事实、辟谣止慌，并给出普通人立刻可执行的应对动作。`;
    return {
      archetype: ctx.archetype,
      archetypeLabel: meta.label,
      dominant_emotions: ["关切平安", "求证权威事实", "提醒家人避坑"],
      audience_pain_points: [
        `「${shortT}」最新权威通报是什么？哪些网传说法不可信？`,
        "对身边亲友和日常出行/生活有哪些具体影响？",
        "普通人当下立刻该做好哪几项检查或准备？",
      ],
      debate_axes: ["权威通报核实 vs 网传失实信息", "情绪恐慌 vs 冷静按清单应对"],
      golden_quotes: [
        "“突发消息先核实再转发，冷静准备比情绪焦虑管用得多。”",
        "“多一份提前提醒，身边亲友就多一份踏实平安。”",
      ],
      core_essence: core,
      underlying_drivers: ["强民生关切与家人群转发刚需", "亟需去伪存真的实用应对清单", `创作者视角：${persona}`],
      contrarian_angles: [
        { angle_title: "权威事实速览：1 分钟分清已核实信息与网传谣言", thesis: "只保留可核验的官方通报与关键时间节点。", target_audience: "急需准确消息的公众与家庭群用户" },
        { angle_title: "立即可用应对清单：普通人现在最该核对的 3 件事", thesis: "拆成清晰步骤，适合一键转发给家人长辈。", target_audience: "视频号/微信群高转发受众" },
        { angle_title: "后续关键节点：接下来 24–72 小时盯紧什么信号？", thesis: "帮受众建立稳定预期，避免被碎片消息反复牵动。", target_audience: "关注实用民生指南的核心读者" },
      ],
      wechat_titles: [
        `重要提醒｜关于「${shortT}」，已核实的关键事实与应对清单`,
        `别被谣言带偏！一文看清「${shortT}」最新进展与自查要点`,
        `建议转给家人：「${shortT}」最实用的 3 条安全应对提醒`,
      ],
      wechat_core_thesis: core,
      wechat_outline: [
        { heading: "一、最新权威核实：已知事实与时间线", key_points: confirmedFacts.slice(0, 3) },
        { heading: "二、防误区提醒：哪些网传说法需要警惕？", key_points: ["核对发布主体与发布时间", "避免扩散未经证实截图"] },
        { heading: "三、实用应对清单（建议转发家人）", key_points: ["第一时间自查影响范围", "关注官方渠道后续续报"] },
      ],
      video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
      video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
      video_storyboard,
      pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
      share_trigger: "实用民生核实与安全提醒，天然具备极强家人群/好友群转发动力。",
      sticker_caption: [
        `重要提醒：${shortT}`,
        "",
        `01 权威核实：${ctx.factA}`,
        `02 防坑提示：不轻信未核实截图，紧盯官方通知。`,
        `03 实用动作：先自查影响并同步提醒身边亲友。`,
        "",
        `顺手转发给家人群提个醒 👇`,
        `— By DAVYLAB`,
      ].join("\n"),
      sticker_hashtags: ["#实用提醒", "#民生关注", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
      channel_hooks: {
        wechat: `重要提醒｜「${shortT}」权威核实与普通人应对清单`,
        douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
        xhs: `必看提醒！关于「${shortT}」已核实事实 + 应对清单（转给家人）`,
        x: `Verified update & practical checklist on "${shortT}" — cutting through rumors with confirmed facts.`,
      },
    };
  }

  if (ctx.archetype === "tech_ai") {
    const core = `「${ctx.cleanTitle}」代表新一轮产品与工程能力跃迁，真正值得关注的不是营销参数，而是它如何改写真实工作流与使用门槛。`;
    return {
      archetype: ctx.archetype,
      archetypeLabel: meta.label,
      dominant_emotions: ["技术好奇心", "效率焦虑与尝鲜欲", "想立刻知道怎么用"],
      audience_pain_points: [
        `「${shortT}」抛开宣传词，到底比上一代强在哪里？`,
        "普通人今天能不能直接上手，适合替代哪些高频重复工作？",
        "有哪些真实短板和成本坑，值不值得现在切换？",
      ],
      debate_axes: ["纸面跑分参数 vs 真实工作流体感", "技术替代焦虑 vs 个人效率杠杆"],
      golden_quotes: [
        "“工具迭代太快，亲手跑通一个真实场景胜过看十篇评测。”",
        "“纯拼参数的阶段过去了，接下来拼谁能真正进工作流。”",
      ],
      core_essence: core,
      underlying_drivers: ["新能力降低创作/工程门槛", "从业者亟需去水分实测与上手指南", `创作者视角：${persona}`],
      contrarian_angles: [
        { angle_title: "去水分实测：抛开参数表，体验到底强在哪？", thesis: "直击真实工作流提效点与仍然存在的边界。", target_audience: "关注 AI 与效率工具的职场/开发者受众" },
        { angle_title: "上手攻略：普通人今天就能用上的 3 个高频场景", thesis: "直接给场景与用法，强化收藏转发价值。", target_audience: "小红书/抖音实操干货受众" },
        { angle_title: "生态变化：谁会被重构，谁能吃到第一波红利？", thesis: "从单点功能延伸到上下游工作流演进。", target_audience: "科技行业深度读者" },
      ],
      wechat_titles: [
        `${shortT}实测拆解：抛开参数表，这 3 处变化最实用`,
        `别只看发布会！「${shortT}」普通人今天就能用上的 3 个场景`,
        `从「${shortT}」看清下一步：为什么工作流比参数更值钱？`,
      ],
      wechat_core_thesis: core,
      wechat_outline: [
        { heading: "一、一句话看懂：这次更新到底突破了什么？", key_points: confirmedFacts.slice(0, 3) },
        { heading: "二、新旧对比：真实提效点与当前局限", key_points: ["常规重复环节效率大幅提升", "复杂判断与质量把关仍需人工"] },
        { heading: "三、立刻上手：普通人最值得先试的 3 个用法", key_points: ["接管初稿整理与信息提炼", "嵌入现有高频工作流"] },
      ],
      video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
      video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
      video_storyboard,
      pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
      share_trigger: "直给上手场景与去水分实测对比，具备强收藏与职场群转发价值。",
      sticker_caption: [
        `${shortT}，抛开参数讲大白话！`,
        "",
        `01 核心突破：${ctx.factA}`,
        `02 真实体验：常规提效极快，复杂把关仍需人兜底。`,
        `03 上手建议：先拿它接管重复整理工作，马上见效。`,
        "",
        `你最想拿它帮你干哪件活？评论区聊聊 👇`,
        `— By DAVYLAB`,
      ].join("\n"),
      sticker_hashtags: ["#AI前沿", "#效率工具", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
      channel_hooks: {
        wechat: `${shortT}去水分拆解：抛开参数，这 3 个用法今天就能省时间`,
        douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
        xhs: `一口气看懂「${shortT}」🔥 实测亮点 + 普通人上手指南（建议收藏）`,
        x: `Hands-on breakdown of "${shortT}" — skipping benchmark hype to focus on real workflow gains.`,
      },
    };
  }

  if (ctx.archetype === "entertainment") {
    const core = `「${ctx.cleanTitle}」之所以引爆讨论，在于精准命中大众情绪共鸣与真实反差感，具备极强的二次创作与互动传播势能。`;
    return {
      archetype: ctx.archetype,
      archetypeLabel: meta.label,
      dominant_emotions: ["共鸣与惊喜", "玩梗参与感", "表达审美态度"],
      audience_pain_points: [
        `「${shortT}」最出圈的名场面到底在哪？为什么连路人都停下来看？`,
        "同类内容这么多，偏偏它能引爆全网的真实原因是什么？",
        "这波热度能持续多久，背后有哪些容易被忽略的细节？",
      ],
      debate_axes: ["工业套路营销 vs 真实鲜活打动人心", "短期出圈热度 vs 长期作品口碑"],
      golden_quotes: [
        "“观众早就不吃工业套路了，真实鲜活才是最强流量。”",
        "“好作品不用硬夸，观众自然会用点赞和二创投票。”",
      ],
      core_essence: core,
      underlying_drivers: ["强情绪爽点与二创玩梗空间", "真实反差打破审美疲劳", `创作者视角：${persona}`],
      contrarian_angles: [
        { angle_title: "出圈密码：为什么连路人都忍不住停下来看完？", thesis: "拆解最打动人的细节与真实反差感。", target_audience: "爱刷热梗与文娱点评的年轻受众" },
        { angle_title: "台前幕后：看似突然爆火，背后攒了多少底气？", thesis: "从热闹切入到真诚努力的故事线，拉高点赞与完播。", target_audience: "抖音/小红书高互动受众" },
        { angle_title: "口碑考验：热度之后，能不能留下真正经典？", thesis: "提供有温度但不跟风的独立观点。", target_audience: "偏好高质量文化评论的读者" },
      ],
      wechat_titles: [
        `${shortT}刷屏全网：大家真正爱看的，其实是这股真实劲儿`,
        `别只顾着笑！「${shortT}」出圈背后，藏着最打动人的细节`,
        `满十分打几分？聊透「${shortT}」为什么让全网集体上头`,
      ],
      wechat_core_thesis: core,
      wechat_outline: [
        { heading: "一、名场面复盘：哪一幕瞬间点燃全网？", key_points: confirmedFacts.slice(0, 3) },
        { heading: "二、为什么偏偏是它火了？真实反差才是杀手锏", key_points: ["拒绝端着与套路化", "精准戳中大众情绪共鸣"] },
        { heading: "三、热度之后：真正能留下来的东西", key_points: ["作品诚意决定口碑长度", "互动话题延续讨论热度"] },
      ],
      video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
      video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
      video_storyboard,
      pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
      share_trigger: "强情绪共鸣 + 满十分打分互动，极易触发点赞与评论区接龙。",
      sticker_caption: [
        `${shortT}直接刷屏了！`,
        "",
        `01 出圈瞬间：${ctx.factA}`,
        `02 上头原因：不端着、够真实，直接戳中情绪共鸣。`,
        `03 走心一句：好内容不用硬夸，观众自然会用点赞投票。`,
        "",
        `满分 10 分你打几分？评论区晒出来 👇`,
        `— By DAVYLAB`,
      ].join("\n"),
      sticker_hashtags: ["#热梗观察", "#文化热点", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
      channel_hooks: {
        wechat: `${shortT}为什么让全网集体上头？这股真实劲儿最难得`,
        douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
        xhs: `${shortT}刷屏了🔥 盘点最戳人的名场面，满分 10 分你打几分？`,
        x: `Why "${shortT}" just took over social feeds — authenticity still beats scripted hype.`,
      },
    };
  }

  if (ctx.archetype === "geopolitics") {
    const core = `「${ctx.cleanTitle}」是观察外部环境与宏观节奏的重要风向标，核心在于读懂各方真实底线以及向实体与日常的传导路径。`;
    return {
      archetype: ctx.archetype,
      archetypeLabel: meta.label,
      dominant_emotions: ["关注大势", "理性求稳", "追踪现实影响"],
      audience_pain_points: [
        `「${shortT}」最核心的实质表述是什么？释放了什么新变化？`,
        "各方真实诉求与底线分别在哪里？",
        "会通过哪些路径传导到外贸、汇率或普通人生活？",
      ],
      debate_axes: ["外交表态措辞 vs 实质举措落地", "短期博弈摩擦 vs 中长期风险管控"],
      golden_quotes: [
        "“看大局别只听口号，盯紧后续具体协议能不能落地。”",
        "“外部风浪越急，越要看清趋势、稳住自己的节奏。”",
      ],
      core_essence: core,
      underlying_drivers: ["重磅动态牵动跨市场预期", "读者需要冷静客观的脉络梳理", `创作者视角：${persona}`],
      contrarian_angles: [
        { angle_title: "信号提炼：剥离表面辞令，读懂 3 个实质看点", thesis: "用简明脉络把关键表态翻译成清晰判断。", target_audience: "关注宏观时局的深度读者" },
        { angle_title: "传导路径：宏观大事件如何影响外贸、汇率与行业？", thesis: "把宏大叙事落地到可感知的现实变量。", target_audience: "企业主、从业者与财经关注者" },
        { angle_title: "观察锚点：接下来 90 天盯紧哪些落地动作？", thesis: "提供清晰的持续跟踪指标，避免被噪音干扰。", target_audience: "偏好冷静长期视角的核心粉丝" },
      ],
      wechat_titles: [
        `深度解读｜「${shortT}」释放的关键信号，这 3 个看点最实质`,
        `看懂「${shortT}」：各方底线在哪，接下来会怎么传导？`,
        `冷静复盘「${shortT}」：听其言观其行，盯紧这 2 个落地锚点`,
      ],
      wechat_core_thesis: core,
      wechat_outline: [
        { heading: "一、关键看点：公开信息中最具分量的表述", key_points: confirmedFacts.slice(0, 3) },
        { heading: "二、各方诉求：底线与风险管控的平衡点", key_points: ["核心关切清晰明确", "务实管控外溢风险"] },
        { heading: "三、传导与观察：接下来盯紧什么实质动作？", key_points: ["观察外贸、汇率与供应链反馈", "跟踪后续具体协议落地"] },
      ],
      video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
      video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
      video_storyboard,
      pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
      share_trigger: "冷静克制的宏观脉络梳理，适合高认知圈层转发讨论。",
      sticker_caption: [
        `看懂「${shortT}」的关键信号`,
        "",
        `01 实质看点：${ctx.factA}`,
        `02 博弈逻辑：守住核心底线，同时管控外溢风险。`,
        `03 观察锚点：听其言更观其行，盯紧后续落地动作。`,
        "",
        `你怎么看后续走势？评论区聊聊 👇`,
        `— By DAVYLAB`,
      ].join("\n"),
      sticker_hashtags: ["#时局观察", "#深度解读", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
      channel_hooks: {
        wechat: `深度解读｜「${shortT}」释放的 3 个实质信号与后续看点`,
        douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
        xhs: `1 分钟看懂「${shortT}」：核心看点 + 对日常的传导路径`,
        x: `Reading between the lines of "${shortT}": core priorities, guardrails, and what actually matters next.`,
      },
    };
  }

  // finance_biz — ONLY here do we use commercial/economic accounting angles!
  const core = `「${ctx.cleanTitle}」表面是市场热度，底层是资金定价、供需结构与风险偏好的重新平衡。`;
  return {
    archetype: ctx.archetype,
    archetypeLabel: meta.label,
    dominant_emotions: ["资产与收益关切", "警惕追高踩坑", "寻找稳健判断依据"],
    audience_pain_points: [
      `「${shortT}」会如何传导到普通人的资产、现金流或职业选择？`,
      "这波行情里谁在拿走溢价，谁在承担隐性成本？",
      "现在该顺势布局、按兵不动还是守好现金流？",
    ],
    debate_axes: ["短期情绪冲高 vs 中长期业绩兑现", "头部定价权 vs 行业内卷承压"],
    golden_quotes: [
      "“短期走势看情绪，能走远的永远靠真实需求与现金流。”",
      "“看不懂的钱不追高，留足安全现金流永远排第一。”",
    ],
    core_essence: core,
    underlying_drivers: ["定价权与利润重新分配", "市场需要冷静去噪的决策框架", `创作者视角：${persona}`],
    contrarian_angles: [
      { angle_title: "利益链拆解：这波变化里，谁拿溢价、谁扛成本？", thesis: "穿透表面涨跌，看清上下游利润流向与真实承压点。", target_audience: "关注商业财经与深度逻辑的读者" },
      { angle_title: "普通人守底线清单：接下来半年的 3 个实操信号", thesis: "不鼓吹盲目追高，给出可验证的订单与现金流指标。", target_audience: "爱收藏实用财经视角的视频号/小红书受众" },
      { angle_title: "三年周期对照：历史同类行情最终如何收场？", thesis: "对照过往周期律，给出冷静反共识风控视角。", target_audience: "高认知密度核心粉丝" },
    ],
    wechat_titles: [
      `${shortT}背后：看清资金流向与真实承压点`,
      `别在热闹里追高：拆解「${shortT}」的利益链与风险底线`,
      `从「${shortT}」看懂接下来半年：盯紧这两个比热搜更诚实的指标`,
    ],
    wechat_core_thesis: core,
    wechat_outline: [
      { heading: "一、落地事实：市场已经发生了哪些实质变化？", key_points: confirmedFacts.slice(0, 3) },
      { heading: "二、利益链条：谁受益、谁承压？", key_points: ["定价权向核心环节集中", "辨别真实需求与短期炒作"] },
      { heading: "三、稳健底线与后续跟踪指标", key_points: ["盯紧真实成交、订单与现金流", "不盲目追高，留足安全垫"] },
    ],
    video_hook_3s: normalizeSpokenSentence(storyBeats[0].soloLine),
    video_duration_target: `${totalSec}秒（按剧本智能适配 ${storyBeats.length} 镜）`,
    video_storyboard,
    pinned_comment_cta: normalizeSpokenSentence(storyBeats[storyBeats.length - 1].soloLine),
    share_trigger: "清晰的利益链拆解与稳健风控底线，适合收藏及转发亲友参考。",
    sticker_caption: [
      `${shortT}，真正影响钱袋子的信号在这`,
      "",
      `01 核心事实：${ctx.factA}`,
      `02 底层规律：短期看情绪，中长期只看真实需求与现金流。`,
      `03 稳健底线：看不懂不追高，留足安全现金流。`,
      "",
      `你看多还是先观望？评论区聊聊 👇`,
      `— By DAVYLAB`,
    ].join("\n"),
    sticker_hashtags: ["#财经观察", "#商业逻辑", `#${shortT.slice(0, 8)}`, "#DAVYLAB"],
    channel_hooks: {
      wechat: `${shortT}：看清资金流向、利益链与普通人风控底线`,
      douyin: normalizeSpokenSentence(storyBeats[0].soloLine),
      xhs: `1 分钟看懂「${shortT}」：谁受益、谁承压、普通人怎么守底线`,
      x: `Unpacking "${shortT}": where capital is actually flowing and what risk signals to watch next.`,
    },
  };
}

export function inferArchetypeForBrief(brief: TopicBrief, selectedStyle: NarrativeStyleSelection = "auto"): DistilledTopic {
  const facts = brief.result?.fact_check?.confirmed_facts || [];
  return distillTopicContext(brief.topic_title, facts, selectedStyle);
}
