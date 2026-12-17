import type { RawItem, TopicBrief } from "../types/api";

export type NarrativeArchetypeId =
  | "policy_report"
  | "fact_explainer"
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
  /** True when the topic is primarily fact/report/data driven and must NOT fabricate "two-sides fighting" */
  factFirstNoForcedDebate?: boolean;
}

export const NARRATIVE_ARCHETYPE_META: Record<NarrativeArchetypeId, NarrativeStyleMeta> = {
  policy_report: {
    id: "policy_report",
    label: "政策报告 · 成绩单与数据拆解",
    shortLabel: "政策/成绩单",
    fitDesc: "官方成绩单、周年总结、封关/自贸港/试点进展、白皮书、行业年度报告与核心数据通报",
    beatFlow: "硬核数据锚点 → 核心成绩单内容 → 关键政策落地细节 → 普通人/企业切身影响 → 冷静观察与后续考验 → 务实收尾",
    defaultTargetShots: 6,
    bgmStyleZh: "明快沉稳的现代纪实轻节拍，突出清晰数据播报与专业质感",
    visualMoodEn:
      "clean editorial broadcast studio lighting, crisp authoritative warm key light, uncluttered architectural background",
    factFirstNoForcedDebate: true,
  },
  fact_explainer: {
    id: "fact_explainer",
    label: "事实拆解 · 信息增量与解读",
    shortLabel: "事实拆解",
    fitDesc: "通用热点、行业进展、公共议题与科普解读（默认优先摆事实、讲数据，再延展观点）",
    beatFlow: "核心看点开场 → 一手事实还原 → 关键数据与细节 → 现实切身影响 → 理性延伸观察 → 开放互动",
    defaultTargetShots: 6,
    bgmStyleZh: "克制清爽的现代新闻节拍，人声清晰自然不浮夸",
    visualMoodEn:
      "refined warm documentary studio lighting, grounded conversational presence, clean depth of field",
    factFirstNoForcedDebate: true,
  },
  social_legal: {
    id: "social_legal",
    label: "社会法理 · 情感与纠纷故事",
    shortLabel: "社会法理",
    fitDesc: "社会热点、维权起诉、情感伦理、职场与民生争议（强共情与站队讨论）",
    beatFlow: "悬念设问 → 事件还原 → 双方冲突 → 情理/法理边界 → 换位互动",
    defaultTargetShots: 6,
    bgmStyleZh: "克制叙事钢琴与轻节奏铺底，突出人声讲故事的沉浸感",
    visualMoodEn:
      "authentic warm documentary indoor studio lighting, natural human empathy, clean uncluttered bokeh background",
  },
  breaking_safety: {
    id: "breaking_safety",
    label: "突发民生 · 预警与避坑清单",
    shortLabel: "突发民生",
    fitDesc: "灾情通报、健康安全、新规施行、防骗避坑（高转发提醒亲友）",
    beatFlow: "紧急直击 → 权威事实 → 切身影响 → 应对建议 → 转发提醒",
    defaultTargetShots: 5,
    bgmStyleZh: "干净利落的新闻脉冲轻节拍，人声清晰沉稳不制造恐慌",
    visualMoodEn:
      "crisp neutral broadcast studio lighting, serious calm credibility, clean architectural backdrop",
  },
  tech_ai: {
    id: "tech_ai",
    label: "AI 科技 · 亮点与上手拆解",
    shortLabel: "AI 科技",
    fitDesc: "大模型、具身智能、芯片硬件、开源工具与产品发布（高收藏干货）",
    beatFlow: "亮点钩子 → 核心突破 → 体验对比 → 怎么用上 → 趋势收束",
    defaultTargetShots: 6,
    bgmStyleZh: "现代轻电子极简律动（BPM 108），干脆有前沿感",
    visualMoodEn:
      "sleek contemporary tech studio lighting with subtle cool-blue rim light and warm skin key light",
  },
  finance_biz: {
    id: "finance_biz",
    label: "财经商业 · 趋势与利益拆解",
    shortLabel: "财经商业",
    fitDesc: "股市楼市、财报估值、利率汇率、产业竞争与商业模式",
    beatFlow: "反差开场 → 关键事实 → 利益链条 → 风险提示 → 冷静判断",
    defaultTargetShots: 6,
    bgmStyleZh: "沉稳现代财经节奏，低频克制不抢人声",
    visualMoodEn:
      "refined editorial financial studio lighting, deep slate tones with subtle warm amber accent light",
  },
  entertainment: {
    id: "entertainment",
    label: "文体娱乐 · 爆梗与共鸣热聊",
    shortLabel: "文体娱乐",
    fitDesc: "影视剧综、赛事夺冠、明星动态、全网玩梗（快节奏高点赞）",
    beatFlow: "名场面钩子 → 爆火原因 → 幕后反差 → 共鸣金句 → 投票互动",
    defaultTargetShots: 5,
    bgmStyleZh: "轻快有弹性的现代流行节拍（BPM 116），情绪明快",
    visualMoodEn:
      "vibrant cinematic warm studio key light, expressive lively framing, soft colorful ambient bokeh",
  },
  geopolitics: {
    id: "geopolitics",
    label: "国际时政 · 信号与格局解读",
    shortLabel: "国际时政",
    fitDesc: "外交会晤、重磅会议、地缘格局与宏观政策信号",
    beatFlow: "重磅信号 → 核心看点 → 各方诉求 → 现实传导 → 冷静收尾",
    defaultTargetShots: 6,
    bgmStyleZh: "克制宏大的低音弦乐脉冲，稳重有纵深感",
    visualMoodEn:
      "composed documentary newsroom lighting, balanced depth of field, dignified composed atmosphere",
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
    desc: "自动识别社会法理 / AI科技 / 财经 / 突发民生 / 文体 / 时政并切换对应节奏",
  },
  ...Object.values(NARRATIVE_ARCHETYPE_META).map((m) => ({
    id: m.id as NarrativeStyleSelection,
    label: m.label,
    desc: m.beatFlow,
  })),
];

// ---------- Speech Duration & Anti-Cutoff Math ----------
// Calibrated for Google Flow (Veo 3) / Kling / TTS clear Mandarin lip-sync.
export const SAFE_SPEECH_CHARS_PER_SEC = 3.35;
export const CLIP_LEAD_IN_SEC = 0.6;
export const CLIP_TAIL_BREATH_SEC = 0.75;

export function countSpokenChars(line: string): number {
  const cleaned = line
    .replace(/[\s「」『』“”"'()（）【】[\]《》—…·•]/g, "")
    .replace(/[，。！？；：、,.!?;:]/g, "");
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
  const raw =
    chars / SAFE_SPEECH_CHARS_PER_SEC + shortPauses * 0.18 + Math.max(0, endPauses - 1) * 0.25;
  return Number((CLIP_LEAD_IN_SEC + raw + CLIP_TAIL_BREATH_SEC).toFixed(1));
}

export function maxSafeCharsForSlot(slotSec: number): number {
  const availableSpeechSec = Math.max(2.4, slotSec - CLIP_LEAD_IN_SEC - CLIP_TAIL_BREATH_SEC);
  return Math.max(9, Math.floor(availableSpeechSec * SAFE_SPEECH_CHARS_PER_SEC));
}

export function recommendedSlotSecForLine(line: string, minSec = 5, maxSec = 8): number {
  const est = estimateSpokenDurationSec(line);
  return Math.min(maxSec, Math.max(minSec, Math.ceil(est)));
}

export function cleanPlatformPrefix(raw: string): string {
  return (raw || "")
    .replace(/^\[[^\]]+\]\s*/g, "")
    .replace(/^【[^】]+】\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSpokenSentence(raw: string): string {
  let s = cleanPlatformPrefix(raw)
    .replace(/\*\*|__|`|#+/g, "")
    .replace(/\.{2,}|…+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!s) return "";
  if (!/[。！？!?]$/.test(s)) {
    s = `${s.replace(/[，、；：,;:]+$/, "")}。`;
  }
  return s;
}

export function splitSpokenLineToBudget(rawLine: string, maxChars = 20): string[] {
  const normalized = normalizeSpokenSentence(rawLine);
  if (!normalized) return [];
  if (countSpokenChars(normalized) <= maxChars) return [normalized];

  const clauses = normalized
    .split(/(?<=[。！？!?，；,;])/)
    .map((c) => c.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buf = "";
  for (const clause of clauses) {
    const candidate = buf ? `${buf}${clause}` : clause;
    if (countSpokenChars(candidate) <= maxChars) {
      buf = candidate;
    } else {
      if (buf) chunks.push(normalizeSpokenSentence(buf));
      if (countSpokenChars(clause) <= maxChars) {
        buf = clause;
      } else {
        let piece = "";
        const tokens = clause.match(/[A-Za-z0-9]+|./g) || [];
        for (const tk of tokens) {
          if (countSpokenChars(piece + tk) > maxChars && piece) {
            chunks.push(normalizeSpokenSentence(piece));
            piece = tk;
          } else {
            piece += tk;
          }
        }
        buf = piece;
      }
    }
  }
  if (buf) chunks.push(normalizeSpokenSentence(buf));
  return chunks.filter(Boolean);
}

// ---------- Archetype Classification ----------

const ARCHETYPE_PATTERNS: Array<{ id: NarrativeArchetypeId; weight: number; re: RegExp }> = [
  {
    id: "policy_report",
    weight: 3.6,
    re: /成绩单|封关|自贸港|自贸区|白皮书|蓝皮书|年度报告|周年|进展|成效|工作报告|政策落地|新政|改革试点|免税|零关税|进出口|外贸|统计局|发布会|国新办|规划纲要|实施意见|数据出炉|突破.*亿|同比增长/i,
  },
  {
    id: "social_legal",
    weight: 3.1,
    re: /起诉|索赔|判决|法院|律师|维权|纠纷|赔偿|离婚|彩礼|赡养|职场|裁员|加班|校园|霸凌|医患|邻里|物业|消费者|投诉|诈骗|警方|通报/i,
  },
  {
    id: "breaking_safety",
    weight: 3.2,
    re: /地震|台风|暴雨|洪水|火灾|坍塌|事故|预警|应急|救援|停运|停课|新规|施行|禁用|召回|食品安全|疫情|流感|防骗|辟谣|急寻/i,
  },
  {
    id: "tech_ai",
    weight: 3.0,
    re: /\bAI\b|大模型|LLM|GPT|Claude|Gemini|DeepSeek|Sora|Veo|OpenAI|Anthropic|NVIDIA|英伟达|芯片|算力|机器人|具身智能|宇树|自动驾驶|开源|Agent|智能体|算法|操作系统|量子|卫星|火箭/i,
  },
  {
    id: "finance_biz",
    weight: 3.0,
    re: /A股|美股|港股|股价|涨停|跌停|降息|加息|美联储|央行|汇率|通胀|黄金|油价|房价|楼市|财报|营收|利润|市值|融资|IPO|并购|消费降级|GDP|CPI|基金|债券|估值/i,
  },
  {
    id: "entertainment",
    weight: 2.8,
    re: /电影|电视剧|热播|票房|综艺|演唱会|歌手|明星|演员|导演|官宣|冠军|决赛|夺冠|NBA|国足|奥运|电竞|游戏|黑神话|春晚|热梗|名场面/i,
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
    policy_report: 0,
    fact_explainer: 0,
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
    scores[rule.id] +=
      primaryMatches.length * rule.weight * 2.2 + secondaryMatches.length * rule.weight * 0.6;
  }

  if (/政策|宏观|政务|报告|经济/.test(categoryHint)) scores.policy_report += 2;
  if (/法治|维权/.test(categoryHint)) scores.social_legal += 2;
  if (/AI|具身|科技/.test(categoryHint)) scores.tech_ai += 2;
  if (/财经|商业/.test(categoryHint)) scores.finance_biz += 2;
  if (/娱乐|综艺|体育/.test(categoryHint)) scores.entertainment += 2;

  let best: NarrativeArchetypeId = "fact_explainer";
  let bestScore = 0;
  for (const [id, score] of Object.entries(scores) as Array<[NarrativeArchetypeId, number]>) {
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return bestScore > 0 ? best : "fact_explainer";
}

export interface DistilledTopic {
  archetype: NarrativeArchetypeId;
  cleanTitle: string;
  shortTitle: string;
  factA: string;
  factB: string;
}

function conciseClause(raw: string, maxUnits: number): string {
  const s = cleanPlatformPrefix(raw).replace(/[「」『』“”"']/g, "");
  if (countSpokenChars(s) <= maxUnits) return s;
  const firstClause = s.split(/[，。；：！？]/)[0]?.trim() || "";
  if (firstClause && countSpokenChars(firstClause) >= 4 && countSpokenChars(firstClause) <= maxUnits) {
    return firstClause;
  }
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

  return {
    archetype,
    cleanTitle,
    shortTitle: conciseClause(cleanTitle, 11),
    factA: cleanedFacts[0] ? conciseClause(cleanedFacts[0], 14) : conciseClause(cleanTitle, 13),
    factB: cleanedFacts[1] ? conciseClause(cleanedFacts[1], 13) : "",
  };
}

export function inferArchetypeForBrief(
  brief: TopicBrief,
  selectedStyle: NarrativeStyleSelection = "auto"
): DistilledTopic {
  return distillTopicContext(
    brief.topic_title,
    brief.result?.fact_check?.confirmed_facts || [],
    selectedStyle,
    ""
  );
}

// ---------- Lean Offline Structural Fallback (Only used when NO LLM API Key is configured) ----------

export interface NarrativeBeatBlueprint {
  beat: string;
  role: "hook" | "fact" | "conflict" | "turn" | "action" | "cta" | "deep_a" | "deep_b";
  cameraZh: string;
  cameraEn: string;
  visualZh: string;
  visualEn: string;
  soloLine: string;
  dualQuestion: string;
  dualAnswer: string;
  narrationLine: string;
  tone: string;
  sfxAndBgm: string;
  onScreenText: string;
  transition: string;
}

export function buildNarrativeBeatBlueprints(
  ctx: DistilledTopic,
  leadName: string
): NarrativeBeatBlueprint[] {
  const meta = NARRATIVE_ARCHETYPE_META[ctx.archetype];
  const st = ctx.shortTitle;
  const f1 = ctx.factA;
  const f2 = ctx.factB || `「${st}」的核心争点`;

  return [
    {
      beat: "开场钩子",
      role: "hook",
      cameraZh: "近景轻推（Medium close-up），直视镜头自然切入",
      cameraEn: "Medium close-up, gentle slow push-in, direct authentic eye contact, 50mm f/1.8",
      visualZh: `${leadName}神情聚焦直视镜头，自然引出「${st}」核心议题。`,
      visualEn: "Leans slightly forward with curious authentic expression, clean soft bokeh studio",
      soloLine: `刷到「${st}」了吗？这事最关键在一点。`,
      dualQuestion: `「${st}」突然刷屏，到底怎么回事？`,
      dualAnswer: `先别急站队，把核心事实摊开一看就懂。`,
      narrationLine: `刷到「${st}」了吗？关键细节很容易看漏。`,
      tone: "自然抛出悬念",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: `${st}：关键看这点`,
      transition: "干脆硬切进入事实交代",
    },
    {
      beat: "核心事实",
      role: "fact",
      cameraZh: "中景稳态平拍（Balanced medium shot）",
      cameraEn: "Balanced medium shot, steady tripod framing, calm conversational posture",
      visualZh: `${leadName}语气沉稳，配合自然手势交代已公开的关键信息。`,
      visualEn: "Calm explanatory posture with open natural hand gestures, balanced key light",
      soloLine: `目前最明确的一点是：${f1}。`,
      dualQuestion: `现在已经能确认的事实是什么？`,
      dualAnswer: `目前明确的信息集中在：${f1}。`,
      narrationLine: `先把已确认的事实讲清楚：${f1}。`,
      tone: "清晰客观",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: f1.slice(0, 14),
      transition: "镜头轻推切入争议点",
    },
    {
      beat: "关键细节与数据",
      role: "conflict",
      cameraZh: "中近景微侧切（Tight medium angle）",
      cameraEn: "Tight medium shot with slight 15-degree angle shift, crisp facial expression",
      visualZh: `${leadName}语气清晰，进一步拆解「${st}」里的关键数字与落地变化。`,
      visualEn: "Subtle lean-in with earnest analytical expression, clean depth of field",
      soloLine: `再看具体落地的细节：${f2}。`,
      dualQuestion: `除了标题之外，里面最实在的内容是什么？`,
      dualAnswer: `重点都在这条具体变化里：${f2}。`,
      narrationLine: `再往细了看，最关键的变化是${f2}。`,
      tone: "条理清晰",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: f2.slice(0, 14) || "核心细节与变化",
      transition: "动作顺接转入现实影响",
    },
    {
      beat: "延伸解读与判断",
      role: "turn",
      cameraZh: "中景稳定推镜（Steady medium push-in）",
      cameraEn: "Steady medium push-in, decisive expression, clean studio framing",
      visualZh: `${leadName}手势沉稳，基于前面摆出的事实进一步交代后续关键看点。`,
      visualEn: "Measured clarifying hand gesture separating two points, composed demeanor",
      soloLine: `把这几组事实合起来看，趋势就很清楚。`,
      dualQuestion: `那结合这些事实，接下来最该关注什么？`,
      dualAnswer: `核心要看这些举措落地后的持续兑现效果。`,
      narrationLine: `把已公开的数据和措施放在一起，方向就很明确。`,
      tone: "冷静笃定",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: "用事实和数据看趋势",
      transition: "平切至行动参考",
    },
    {
      beat: "现实参考",
      role: "action",
      cameraZh: "近景平视（Warm eye-level close-up）",
      cameraEn: "Warm eye-level close-up, grounded sincere expression, soft natural fill",
      visualZh: `${leadName}放缓语速，给出普通人面对该议题的务实观察建议。`,
      visualEn: "Sincere grounded eye contact with relaxed shoulders, warm studio lighting",
      soloLine: `对普通人来说，盯紧后续权威进展最稳妥。`,
      dualQuestion: `对我们普通人有什么实际提醒？`,
      dualAnswer: `先保留判断，盯紧官方后续和切身影响。`,
      narrationLine: `对普通人来说，盯紧后续权威进展比跟风更重要。`,
      tone: "务实真诚",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: "盯紧后续权威进展",
      transition: "缓拉进入互动收尾",
    },
    {
      beat: "互动收尾",
      role: "cta",
      cameraZh: "中景缓慢拉远（Slow pull-back），微笑互动",
      cameraEn: "Smooth slow pull-back to relaxed medium shot, warm inviting smile straight to lens",
      visualZh: `${leadName}微笑点头直视镜头，把讨论空间交回观众评论区。`,
      visualEn: "Warm genuine smile and gentle nod looking into camera, clean breathing tail frame",
      soloLine: `关于「${st}」你怎么看？评论区聊聊。`,
      dualQuestion: `如果是大家，会怎么看这件事？`,
      dualAnswer: `你的判断是什么？评论区一起聊聊。`,
      narrationLine: `关于「${st}」你怎么看？评论区聊聊。`,
      tone: "亲切开放",
      sfxAndBgm: "最后 1.5 秒自然渐弱留白",
      onScreenText: "你怎么看？评论区聊聊",
      transition: "自然淡出留白 0.5 秒",
    },
    {
      beat: "延伸视角 A",
      role: "deep_a",
      cameraZh: "中景侧光（Composed medium shot）",
      cameraEn: "Composed medium shot with subtle side key light, calm analytical demeanor",
      visualZh: `${leadName}补充延展背景脉络。`,
      visualEn: "Thoughtful explanation with steady hand emphasis, clean depth",
      soloLine: `拉长时间线看，这类争议其实早有苗头。`,
      dualQuestion: `这件事之前有没有类似前兆？`,
      dualAnswer: `拉长时间线看，类似信号早就出现过。`,
      narrationLine: `拉长时间线看，这类变化早有前兆。`,
      tone: "客观沉稳",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: "拉长时间线看前兆",
      transition: "顺切至延伸视角 B",
    },
    {
      beat: "延伸视角 B",
      role: "deep_b",
      cameraZh: "中近景平视（Balanced medium close-up）",
      cameraEn: "Balanced medium close-up, poised expression, soft rim light",
      visualZh: `${leadName}总结下一步需要持续追踪的关键变量。`,
      visualEn: "Poised summary framing, natural micro-expressions, clean studio background",
      soloLine: `接下来关键看各方如何回应与落地。`,
      dualQuestion: `后续最值得追踪的节点是什么？`,
      dualAnswer: `重点盯紧接下来几天的正式回应与执行细节。`,
      narrationLine: `接下来重点看正式回应与落地细节。`,
      tone: "收束有力",
      sfxAndBgm: meta.bgmStyleZh,
      onScreenText: "重点盯紧正式回应",
      transition: "顺切收尾",
    },
  ];
}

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
  _persona: string,
  matchedItems: RawItem[] = []
): ArchetypeBriefBundle {
  const categoryHint = matchedItems[0]?.category || "";
  const ctx = distillTopicContext(topicTitle, confirmedFacts, "auto", categoryHint);
  const meta = NARRATIVE_ARCHETYPE_META[ctx.archetype];
  const blueprints = buildNarrativeBeatBlueprints(ctx, "主理人");
  const shortT = ctx.shortTitle;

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

  return {
    archetype: ctx.archetype,
    archetypeLabel: meta.label,
    dominant_emotions: ["热议", "关切", "审慎"],
    audience_pain_points: [
      `碎片信息太多，难在第一时间看清「${shortT}」的核心脉络`,
      `需要可验证的事实依据，避免被情绪带偏`,
    ],
    debate_axes: [`「${shortT}」的表层热议 vs 现实规则与长远影响`],
    golden_quotes: [
      `看清「${shortT}」，先分清已证实事实和情绪猜测。`,
      `（提示：配置顶部「DeepSeek 官方 API Key」即可解锁基于实时素材的真 AI 深度脚本生成。）`,
    ],
    core_essence: `当前为离线结构骨架预览：围绕「${ctx.cleanTitle}」建议按「${meta.beatFlow}」展开；配置 DeepSeek API Key 后将由真 AI 结合原始素材直接成稿。`,
    underlying_drivers: [
      `题材赛道：${meta.label}`,
      `已采集关联线索：${confirmedFacts.length} 条`,
    ],
    contrarian_angles: [
      {
        angle_title: `事实还原视角：拆清「${shortT}」的关键节点`,
        thesis: `优先梳理已核实事实与未证实传闻边界，建立高信任度内容壁垒。`,
        target_audience: "追求信息密度与理性分析的读者",
      },
      {
        angle_title: `切身影响视角：「${shortT}」对普通人意味着什么`,
        thesis: `把宏观或突发新闻落到普通人的决策参考与行动清单。`,
        target_audience: "关注实用与避坑价值的泛受众",
      },
    ],
    wechat_titles: [
      `${ctx.cleanTitle}：先看清这 3 个关键事实再判断`,
      `刷屏的「${shortT}」，真正被忽略的细节是什么？`,
      `关于「${shortT}」，给普通人的一份冷静拆解`,
    ],
    wechat_core_thesis: `按「${meta.beatFlow}」梳理「${ctx.cleanTitle}」的核心事实与现实影响（配置 DeepSeek API Key 可一键生成完整深度成稿）。`,
    wechat_outline: [
      { heading: "一、事件核心脉络与已证实事实", key_points: confirmedFacts.slice(0, 3) },
      { heading: "二、核心分歧与待核实边界", key_points: ["区分一手事实与二手情绪解读", "聚焦后续关键变量"] },
      { heading: "三、给普通人的实用判断参考", key_points: ["提炼可执行判断标准", "预留评论区互动问题"] },
    ],
    video_hook_3s: storyBeats[0]?.soloLine || `刷到「${shortT}」了吗？关键看这一点。`,
    video_duration_target: `约 ${secCursor} 秒（${storyBeats.length} 镜 · 离线骨架）`,
    video_storyboard,
    pinned_comment_cta: `关于「${shortT}」你怎么看？评论区聊聊。`,
    share_trigger: `转给关心「${shortT}」的朋友一起看看。`,
    sticker_caption: `离线结构骨架：围绕「${ctx.cleanTitle}」整理 5 张核心拆解卡。配置顶部 DeepSeek API Key 可直出高质量成品文案。`,
    sticker_hashtags: [`#${shortT.replace(/\s+/g, "")}`, "#热点观察", "#DAVYLAB"],
    channel_hooks: {
      wechat: `关于「${ctx.cleanTitle}」，先把已证实的关键事实摊开看清楚。`,
      douyin: storyBeats[0]?.soloLine || `刷到「${shortT}」了吗？`,
      xhs: `一图看懂「${shortT}」核心事实与 3 个判断要点`,
      x: `Quick breakdown on "${ctx.cleanTitle}" — separating verified facts from noise.`,
    },
  };
}
