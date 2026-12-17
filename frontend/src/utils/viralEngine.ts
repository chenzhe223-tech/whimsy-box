import type { RawItem, TopicBrief } from "../types/api";
import { callUnifiedLlmJson } from "./llmClient";
import type { AspectRatioId, PaletteId, VisualStyleId } from "./visualThemes";
import type { GoldenDurationSec, VideoCastMode } from "./videoStudioPromptBuilder";

export type ViralGoalId = "share" | "save" | "like" | "reach";

export type ViralSortMode = "composite" | ViralGoalId;

export interface ViralGoalMeta {
  id: ViralGoalId;
  label: string;
  shortLabel: string;
  badgeText: string;
  color: string;
  bgTint: string;
  borderTint: string;
  psychology: string;
  triggerFormula: string;
  titleFormula: string;
  hookRule: string;
  ctaFormula: string;
  videoBeatRule: string;
  posterDirection: string;
  defaultPoster: {
    styleId: VisualStyleId;
    paletteId: PaletteId;
    ratioId: AspectRatioId;
    engineMode: "poster" | "roadbook";
  };
}

export const VIRAL_GOAL_ORDER_DEFAULT: ViralGoalId[] = [
  "reach",
  "share",
  "save",
  "like",
];

export const VIRAL_PRIORITY_WEIGHTS = [50, 30, 15, 5] as const;

export const VIRAL_GOAL_META: Record<ViralGoalId, ViralGoalMeta> = {
  share: {
    id: "share",
    label: "高转发",
    shortLabel: "转发",
    badgeText: "↗ 转发",
    color: "#2563eb",
    bgTint: "rgba(37, 99, 235, 0.10)",
    borderTint: "rgba(37, 99, 235, 0.34)",
    psychology: "社交货币 + 身份表达 + 利他提醒（转发显眼光、替人说透、帮朋友避坑）",
    triggerFormula: "圈层身份标签 + 3句可截图发朋友圈的金句卡 + 利他转发场景指令",
    titleFormula: "【人群/身份点名】+ 反常识判断 / 重要变动提醒（让读者转发即可表达立场）",
    hookRule: "开篇直接点名受益/受损人群与切身利害，给出“外行看热闹、内行看门道”的社交谈资。",
    ctaFormula: "结尾置入利他触发器（如“转给正在做XX的同事/家人，少走弯路”），不空喊求转发。",
    videoBeatRule: "第 1 镜人群点名 + 中段给 2 句大字高对比金句卡（方便截屏转发）+ 尾镜定向提醒朋友。",
    posterDirection: "强标题大字金句 + 杂志感社交货币卡片排版，留白利落、一眼适合发朋友圈/群聊。",
    defaultPoster: {
      styleId: "swiss",
      paletteId: "editorial_warm",
      ratioId: "3:4",
      engineMode: "poster",
    },
  },
  save: {
    id: "save",
    label: "高收藏",
    shortLabel: "收藏",
    badgeText: "★ 收藏",
    color: "#059669",
    bgTint: "rgba(5, 150, 105, 0.10)",
    borderTint: "rgba(5, 150, 105, 0.34)",
    psychology: "延迟满足 + 工具稀缺 + 怕丢攻略（现在来不及细看/以后一定用得上）",
    triggerFormula: "数字量化框架（3步/5工具/1张表）+ 可直接抄作业的模板/SOP/Checklist",
    titleFormula: "【量化数字】+ 工具/步骤/避坑清单 + 明确结果承诺（让人下意识先码住）",
    hookRule: "前 3 秒/首段直接亮出“省下X小时/一图看懂全部清单”的成果总览，制造信息密度压迫感。",
    ctaFormula: "文末附带“一页速查清单 / 可复制模板”，搭配“建议先收藏防走丢，实操时对照看”。",
    videoBeatRule: "60s 节奏拆为清晰编号步骤（Step 1/2/3），画面高频弹出结构化信息卡与参数对比表。",
    posterDirection: "高信息密度清单/路线图/对比表版式，结构清晰、层次分明，具备“存图当手册”价值。",
    defaultPoster: {
      styleId: "blueprint",
      paletteId: "obsidian_cobalt",
      ratioId: "3:4",
      engineMode: "roadbook",
    },
  },
  like: {
    id: "like",
    label: "高点赞",
    shortLabel: "点赞",
    badgeText: "♥ 点赞",
    color: "#e11d48",
    bgTint: "rgba(225, 29, 72, 0.10)",
    borderTint: "rgba(225, 29, 72, 0.34)",
    psychology: "即时多巴胺 + 情绪共振 + 嘴替爽感（说到心坎里/反差太绝/视觉极度舒适）",
    triggerFormula: "前3秒强反差情绪直击 + 每8秒一个反转/共鸣金句 + 极低阅读门槛",
    titleFormula: "【情绪痛点/强反差对比】+ 嘴替式直白断言（零晦涩术语，瞬间共情）",
    hookRule: "拒绝铺垫！第一句直接抛反差事实或扎心真相，让受众 3 秒内产生“太对了/演我呢”反应。",
    ctaFormula: "用认同型收尾金句收束情绪高点（“同意的把赞点亮 / 愿我们都不再内耗”）。",
    videoBeatRule: "30-45s 强节奏剪辑，前 3 秒特写反差钩子，中段双情绪起伏，结尾反转拉满爽感。",
    posterDirection: "高审美极简视觉冲击 + 强情绪主标题与撞色视觉焦点，第一眼产生审美愉悦。",
    defaultPoster: {
      styleId: "risograph",
      paletteId: "riso_coral",
      ratioId: "9:16",
      engineMode: "poster",
    },
  },
  reach: {
    id: "reach",
    label: "高传播",
    shortLabel: "传播",
    badgeText: "⚡ 破圈",
    color: "#7c3aed",
    bgTint: "rgba(124, 58, 237, 0.10)",
    borderTint: "rgba(124, 58, 237, 0.34)",
    psychology: "公域算法破圈 + 争议讨论 + 跨平台信息差套利（高完播 + 高评论率驱动冷启动推流）",
    triggerFormula: "硬核话题大众化翻译 + A/B 站队争议开关（评论区引战讨论）+ 黄金窗口抢跑",
    titleFormula: "【大事件/跨圈冲突】+ 悬念/立场对立提问（打破圈层壁垒，路人也能秒懂并参与讨论）",
    hookRule: "将小圈层/海外前沿信号降维翻译成大众切身利益，开场抛出高张力冲突或时间差红利。",
    ctaFormula: "结尾故意留出 A vs B 开放站队问题 + 预设置顶神评引导，最大化评论率撬动公域推流。",
    videoBeatRule: "45s 黄金完播档，中段埋入悬念留存钩（“但更离谱的在后面”），结尾抛 A/B 争议投票。",
    posterDirection: "强对比数据/格局碰撞视觉，大字号悬念冲突标题 + 清晰核心看点，提升公域信息流点击率。",
    defaultPoster: {
      styleId: "nocturne",
      paletteId: "titanium_violet",
      ratioId: "9:16",
      engineMode: "poster",
    },
  },
};

export interface ViralScores {
  share: number;
  save: number;
  like: number;
  reach: number;
}

export interface ViralProfile {
  scores: ViralScores;
  compositeScore: number;
  priorityOrder: ViralGoalId[];
  primaryGoal: ViralGoalId;
  secondaryGoal: ViralGoalId;
  archetype: string;
  isBlueOcean: boolean;
  recommendedFormats: string[];
  recommendedChannels: string[];
  recommendedVideoDuration: GoldenDurationSec;
  recommendedVideoCast: VideoCastMode;
  recommendedPoster: {
    styleId: VisualStyleId;
    paletteId: PaletteId;
    ratioId: AspectRatioId;
    engineMode: "poster" | "roadbook";
    reason: string;
  };
  diagnosisReasons: string[];
  hookBlueprint: string;
  titlePattern: string;
  ctaBlueprint: string;
  debateTrigger: string;
}

export interface RankedViralItem {
  item: RawItem;
  profile: ViralProfile;
  rankScore: number;
}

export interface ViralAuditDimension {
  goal: ViralGoalId;
  label: string;
  score: number;
  status: "strong" | "good" | "improve";
  note: string;
}

export interface ViralAuditReport {
  overallScore: number;
  grade: "S+" | "S" | "A" | "B";
  dimensions: ViralAuditDimension[];
  suggestions: string[];
}

const SAVE_KEYWORDS = [
  "教程", "指南", "清单", "汇总", "盘点", "工具", "合集", "攻略", "模板", "提示词",
  "prompt", "开源", "github", "测评", "对比", "评测", "实测", "工作流", "workflow",
  "框架", "步骤", "方法论", "报告", "白皮书", "数据", "研报", "代码", "api", "sdk",
  "免费", "效率", "技巧", "手册", "架构", "配置", "部署", "避坑指南", "一图看懂",
  "benchmark", "guide", "tutorial", "open source", "how to", "checklist", "dataset",
];

const SHARE_KEYWORDS = [
  "政策", "新规", "发布", "重大", "官方", "央行", "暴涨", "暴跌", "裁员", "降薪",
  "行业", "格局", "洗牌", "趋势", "预警", "提醒", "必看", "曝光", "真相", "内幕",
  "颠覆", "重磅", "独家", "深度", "拐点", "变天", "避坑", "警惕", "社保", "医保",
  "房价", "股市", "经济", "关税", "芯片", "大模型", "融资", "上市", "收购", "财报",
  "breaking", "launch", "announces", "report", "market", "economy", "policy",
];

const LIKE_KEYWORDS = [
  "治愈", "破防", "泪目", "感动", "反转", "神评", "绝了", "太真实", "嘴替", "扎心",
  "反差", "离谱", "好笑", "爆笑", "燃", "绝美", "惊艳", "日常", "职场", "打工人",
  "恋爱", "家庭", "父母", "孩子", "自律", "成长", "觉醒", "情绪", "共鸣", "人间清醒",
  "bgm", "神曲", "热歌", "视觉", "漫画", "故事", "普通人", "逆袭", "坚持",
];

const REACH_KEYWORDS = [
  "争议", "吵翻", "热议", "回应", "道歉", "冲突", "对决", "pk", "对比", "vs",
  "首次", "全球", "世界", "第一", "史上", "突破", "炸裂", "刷屏", "爆火", "疯传",
  "全网", "热搜", "挑战", "淘汰", "替代", "消失", "失业", "AI", "agent", "机器人",
  "具身", "openai", "claude", "gemini", "deepseek", "sora", "tesla", "apple",
  "为什么", "到底", "凭什么", "真的吗", "揭秘", "预测", "未来", "2026", "2027",
];

const OVERSEAS_PLATFORMS = new Set([
  "hackernews",
  "github",
  "reddit",
  "producthunt",
  "arxiv",
  "x",
  "twitter",
  "youtube",
  "techcrunch",
  "theverge",
  "huggingface",
]);

function clamp(v: number, min = 38, max = 98): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function countHits(text: string, keywords: string[]): number {
  let hits = 0;
  for (const kw of keywords) {
    if (text.includes(kw)) hits += 1;
  }
  return hits;
}

function toNumber(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/[,+\s]/g, "").toLowerCase();
    if (cleaned.endsWith("万") || cleaned.endsWith("w")) {
      const n = parseFloat(cleaned.slice(0, -1));
      return Number.isFinite(n) ? n * 10000 : 0;
    }
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function computeFreshnessDelta(publishedAt?: string | null, fetchedAt?: string | null): number {
  const ref = publishedAt || fetchedAt;
  if (!ref) return 0;
  const ts = Date.parse(ref);
  if (!Number.isFinite(ts)) return 0;
  const ageHours = Math.max(0, (Date.now() - ts) / 3600000);
  if (ageHours <= 4) return 12;
  if (ageHours <= 12) return 9;
  if (ageHours <= 24) return 4;
  if (ageHours <= 48) return -7;
  return -15;
}

function titleBigramsForResonance(title: string): Set<string> {
  const clean = (title || "")
    .replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "")
    .toLowerCase();
  const grams = new Set<string>();
  for (let i = 0; i < clean.length - 1; i += 1) {
    grams.add(clean.slice(i, i + 2));
  }
  return grams;
}

function computePoolCrossPlatformResonance(items: RawItem[]): Map<string, string[]> {
  const gramSets = items.map((it) => ({
    hash: it.item_hash,
    platform: (it.platform || "").toLowerCase(),
    grams: titleBigramsForResonance(it.title),
  }));
  const map = new Map<string, string[]>();
  const n = Math.min(gramSets.length, 220);

  for (let i = 0; i < n; i += 1) {
    const a = gramSets[i];
    const platforms = new Set<string>([a.platform]);
    if (a.grams.size >= 3) {
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const b = gramSets[j];
        if (b.platform === a.platform || b.grams.size < 3) continue;
        let overlap = 0;
        for (const g of a.grams) {
          if (b.grams.has(g)) overlap += 1;
        }
        const sim = overlap / Math.min(a.grams.size, b.grams.size);
        if (sim >= 0.42) {
          platforms.add(b.platform);
        }
      }
    }
    map.set(a.hash, Array.from(platforms));
  }
  return map;
}

function trimTitle(title: string, maxLen = 28): string {
  const clean = (title || "").replace(/\s+/g, " ").trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

export function normalizePriorityOrder(order?: ViralGoalId[] | null): ViralGoalId[] {
  const valid: ViralGoalId[] = [];
  if (order && order.length > 0) {
    for (const id of order) {
      if (id in VIRAL_GOAL_META && !valid.includes(id)) {
        valid.push(id);
      }
    }
  }
  for (const fallback of VIRAL_GOAL_ORDER_DEFAULT) {
    if (!valid.includes(fallback)) valid.push(fallback);
  }
  return valid;
}

function computeWeightedComposite(scores: ViralScores, order: ViralGoalId[]): number {
  const weights = [0.42, 0.28, 0.18, 0.12];
  let total = 0;
  order.forEach((g, idx) => {
    total += scores[g] * (weights[idx] ?? 0.1);
  });
  return Math.round(total);
}

function pickArchetype(p1: ViralGoalId, p2: ViralGoalId, isBlueOcean: boolean): string {
  if (isBlueOcean && p1 === "reach") return "蓝海信息差 · 抢跑破圈型";
  if (p1 === "save" && p2 === "share") return "硬核干货清单 · 收藏转发双杀型";
  if (p1 === "save") return "工具方法论 · 高收藏长尾型";
  if (p1 === "share" && p2 === "reach") return "行业震动谈资 · 社交裂变型";
  if (p1 === "share") return "圈层身份观点 · 高转发社交货币型";
  if (p1 === "like" && p2 === "reach") return "强反差情绪 · 双击破圈型";
  if (p1 === "like") return "情绪嘴替共鸣 · 高点赞爆款型";
  return "公域争议热点 · 强算法破圈型";
}

function buildRecommendations(
  p1: ViralGoalId,
  p2: ViralGoalId,
  category: string,
  platform: string,
  isBlueOcean: boolean
): {
  formats: string[];
  channels: string[];
  videoDuration: GoldenDurationSec;
  videoCast: VideoCastMode;
  poster: ViralProfile["recommendedPoster"];
} {
  const isTechOrAi =
    category.includes("AI") ||
    category.includes("科技") ||
    category.includes("开发") ||
    platform === "github" ||
    platform === "hackernews";

  let formats: string[] = ["微信公众号文章", "短视频"];
  let channels: string[] = ["微信", "抖音"];
  let videoDuration: GoldenDurationSec = 45;
  let videoCast: VideoCastMode = "solo_host";

  if (p1 === "save") {
    formats = ["微信贴图", "微信公众号文章", "短视频"];
    channels = ["微信", "小红书", "抖音"];
    videoDuration = 60;
    videoCast = "solo_host";
  } else if (p1 === "share") {
    formats = ["微信公众号文章", "微信贴图"];
    channels = isTechOrAi ? ["微信", "X", "小红书"] : ["微信", "抖音", "小红书"];
    videoDuration = 45;
    videoCast = "dual_dialogue";
  } else if (p1 === "like") {
    formats = ["短视频", "微信贴图", "系列漫画"];
    channels = ["抖音", "小红书", "微信"];
    videoDuration = 30;
    videoCast = p2 === "share" ? "dual_dialogue" : "cinematic_narration";
  } else {
    // reach
    formats = ["短视频", "微信公众号文章"];
    channels = isBlueOcean ? ["抖音", "小红书", "微信", "X"] : ["抖音", "微信", "小红书"];
    videoDuration = 45;
    videoCast = p2 === "like" ? "solo_host" : "dual_dialogue";
  }

  const meta = VIRAL_GOAL_META[p1];
  const poster = {
    ...meta.defaultPoster,
    reason:
      p1 === "save"
        ? "高收藏优先：采用蓝图/路线图高信息密度结构，增强读者存图当手册的动力"
        : p1 === "share"
        ? "高转发优先：采用瑞士杂志大字金句排版，具备极强朋友圈社交货币质感"
        : p1 === "like"
        ? "高点赞优先：采用孔版撞色高审美竖屏构图，拉满第一眼情绪与点赞欲"
        : "高传播优先：采用夜曲科技强对比构图，突出信息差与话题张力提升信息流点击率",
  };

  return { formats, channels, videoDuration, videoCast, poster };
}

function buildBlueprints(
  title: string,
  p1: ViralGoalId,
  p2: ViralGoalId,
  isBlueOcean: boolean
) {
  const shortT = trimTitle(title, 26);

  const hookMap: Record<ViralGoalId, string> = {
    share: `“别再只看表面热闹了——「${shortT}」真正影响的是我们这批人的底层饭碗，建议先转给身边同行看。”`,
    save: `“花 1 分钟把「${shortT}」拆成 3 个可直接抄作业的步骤与避坑清单，先收藏防走丢。”`,
    like: `“刷到「${shortT}」那一刻我直接破防了：你以为只是个例，其实说透了大多数人的真实处境。”`,
    reach: isBlueOcean
      ? `“海外/圈内刚炸锅的「${shortT}」，国内 90% 的人还没看懂背后的红利窗口，30 秒讲透！”`
      : `“全网都在吵「${shortT}」，但最关键的底层逻辑几乎没人点破——你是站 A 方还是 B 方？”`,
  };

  const titleMap: Record<ViralGoalId, string> = {
    share: `圈层谈资式：《${shortT}：为什么内行人都在悄悄转发这个信号？》`,
    save: `量化干货式：《一文拆透「${shortT}」：3 个核心要点 + 避坑清单（建议收藏）》`,
    like: `情绪反差式：《看懂「${shortT}」才明白：原来我们一直都想反了》`,
    reach: `争议破圈式：《「${shortT}」彻底引爆热议：是新一轮机会，还是隐形陷阱？》`,
  };

  const ctaMap: Record<ViralGoalId, string> = {
    share: `主攻高转发 + 协同${VIRAL_GOAL_META[p2].label}：文末放 1 张总结金句卡 + “转给关心此事的朋友/同事”。`,
    save: `主攻高收藏 + 协同${VIRAL_GOAL_META[p2].label}：文末附“3条实操 Checklist”，提示“先码住，用时直接照抄”。`,
    like: `主攻高点赞 + 协同${VIRAL_GOAL_META[p2].label}：结尾用一句高共鸣金句收束，“戳中你的点个赞留个记号”。`,
    reach: `主攻高传播 + 协同${VIRAL_GOAL_META[p2].label}：结尾抛 A/B 站队二选一问题 + 自留置顶神评引爆讨论。`,
  };

  const debateTrigger =
    p1 === "save"
      ? `评论区互动开关：“你平时最卡壳的是第几步？打在评论区，点赞最高的我出续集实操模板。”`
      : `评论区争议开关：“关于「${shortT}」，你认为是长期趋势（扣 1）还是短期泡沫（扣 2）？评论区见真章。”`;

  return {
    hookBlueprint: hookMap[p1],
    titlePattern: titleMap[p1],
    ctaBlueprint: ctaMap[p1],
    debateTrigger,
  };
}

export function evaluateTopicViralProfile(
  input: {
    title: string;
    summary?: string;
    category?: string;
    platform?: string;
    platforms?: string[];
    hotScore?: number;
    rank?: number | null;
    publishedAt?: string | null;
    fetchedAt?: string | null;
    metrics?: Record<string, unknown>;
    region?: string;
  },
  customPriority?: ViralGoalId[] | null
): ViralProfile {
  const title = (input.title || "").trim();
  const summary = (input.summary || "").trim();
  const category = (input.category || "").trim();
  const platform = (input.platform || "").toLowerCase();
  const platforms = Array.from(
    new Set((input.platforms || (platform ? [platform] : [])).map((p) => p.toLowerCase()))
  );
  const fullText = `${title} ${summary} ${category}`.toLowerCase();

  // Cap keyword bonuses so keywords act as soft signal tags rather than inflating noise to 90+
  const saveHits = countHits(fullText, SAVE_KEYWORDS);
  const shareHits = countHits(fullText, SHARE_KEYWORDS);
  const likeHits = countHits(fullText, LIKE_KEYWORDS);
  const reachHits = countHits(fullText, REACH_KEYWORDS);

  const saveKwBonus = Math.min(10, saveHits * 3.5);
  const shareKwBonus = Math.min(10, shareHits * 3.5);
  const likeKwBonus = Math.min(10, likeHits * 3.5);
  const reachKwBonus = Math.min(9, reachHits * 3.2);

  const hasDigits = /\d+/.test(title);
  const hasQuestionOrBang = /[?？!！]/.test(title);
  const isOverseas =
    platforms.some((p) => OVERSEAS_PLATFORMS.has(p)) ||
    (input.region || "").toUpperCase().includes("US") ||
    (input.region || "").toUpperCase().includes("GLOBAL");
  const isBlueOcean =
    isOverseas &&
    !platforms.some((p) => p === "douyin" || p === "weibo" || p === "xiaohongshu");

  // Evidence-first objective signals: freshness (with real staleness penalty), rank, cross-platform resonance
  const freshness = computeFreshnessDelta(input.publishedAt, input.fetchedAt);
  const hotNorm = Math.min(16, Math.max(0, ((input.hotScore || 50) / 100) * 16));
  const rankBonus =
    typeof input.rank === "number" && input.rank > 0
      ? input.rank <= 5
        ? 8
        : input.rank <= 15
          ? 4
          : 0
      : 0;
  const crossPlatformCount = platforms.length;
  const resonanceBonus =
    crossPlatformCount >= 3 ? 14 : crossPlatformCount === 2 ? 8 : 0;

  let share = 46 + shareKwBonus + hotNorm * 0.65 + freshness * 0.55 + rankBonus * 0.6 + resonanceBonus * 0.8;
  let save = 44 + saveKwBonus + (hasDigits ? 5 : 0) + (summary.length > 70 ? 5 : 0) + freshness * 0.35 + resonanceBonus * 0.5;
  let like = 45 + likeKwBonus + (hasQuestionOrBang ? 4 : 0) + hotNorm * 0.55 + freshness * 0.6 + rankBonus * 0.7;
  let reach =
    46 +
    reachKwBonus +
    hotNorm * 0.8 +
    freshness * 0.85 +
    rankBonus +
    resonanceBonus +
    (isBlueOcean ? 9 : 0);

  // Category & platform affinity tuning (moderate calibrated weights)
  if (category.includes("AI") || category.includes("科技") || category.includes("开发")) {
    save += 7;
    reach += 4;
    share += 4;
  }
  if (category.includes("财经") || category.includes("商业") || category.includes("创投")) {
    share += 8;
    save += 5;
  }
  if (category.includes("社会") || category.includes("职场") || category.includes("热点")) {
    like += 6;
    share += 6;
    reach += 6;
  }
  if (category.includes("娱乐") || category.includes("生活") || category.includes("文化")) {
    like += 8;
    reach += 5;
  }

  if (platform === "github" || platform === "arxiv" || platform === "hackernews") {
    save += 8;
    reach += 5;
  } else if (platform === "douyin" || platform === "bilibili" || platform === "xiaohongshu") {
    like += 6;
    reach += 6;
  } else if (platform === "wechat" || platform === "wechat_mp" || platform === "cls" || platform === "36kr") {
    share += 7;
    save += 5;
  } else if (platform === "weibo" || platform === "zhihu" || platform === "baidu") {
    reach += 6;
    like += 4;
  }

  // Real engagement metric calibration (e.g. Apify Douyin digg/share/collect/comment)
  const m = input.metrics || {};
  const likesCount = toNumber(m.likes ?? m.digg_count ?? m.diggCount ?? m.ups);
  const sharesCount = toNumber(m.shares ?? m.share_count ?? m.shareCount);
  const savesCount = toNumber(m.collects ?? m.collect_count ?? m.collectCount ?? m.stars);
  const commentsCount = toNumber(m.comments ?? m.comment_count ?? m.commentCount);
  const playsCount = toNumber(m.plays ?? m.play_count ?? m.playCount ?? m.views);

  if (sharesCount > 0) share += Math.min(14, Math.log10(sharesCount + 10) * 3.2);
  if (savesCount > 0) save += Math.min(14, Math.log10(savesCount + 10) * 3.2);
  if (likesCount > 0) like += Math.min(14, Math.log10(likesCount + 10) * 2.8);
  if (commentsCount > 0 || playsCount > 0) {
    reach += Math.min(14, Math.log10(commentsCount + playsCount * 0.05 + 10) * 3.0);
  }
  if (m.provider === "apify" || m.type === "music") {
    reach += 6;
    like += 5;
  }

  const scores: ViralScores = {
    share: clamp(share),
    save: clamp(save),
    like: clamp(like),
    reach: clamp(reach),
  };

  const autoOrder = (Object.keys(scores) as ViralGoalId[]).sort(
    (a, b) => scores[b] - scores[a]
  );
  const priorityOrder =
    customPriority && customPriority.length > 0
      ? normalizePriorityOrder(customPriority)
      : autoOrder;

  const primaryGoal = priorityOrder[0];
  const secondaryGoal = priorityOrder[1];
  const compositeScore = computeWeightedComposite(scores, priorityOrder);
  const archetype = pickArchetype(primaryGoal, secondaryGoal, isBlueOcean);
  const rec = buildRecommendations(
    primaryGoal,
    secondaryGoal,
    category,
    platform,
    isBlueOcean
  );
  const blueprints = buildBlueprints(title || "当前选题", primaryGoal, secondaryGoal, isBlueOcean);

  const diagnosisReasons: string[] = [];
  if (crossPlatformCount >= 2) {
    diagnosisReasons.push(`已检测跨 ${crossPlatformCount} 个平台同步共振，真实破圈信号明确`);
  }
  if (rankBonus >= 8) {
    diagnosisReasons.push(`位列平台热榜 Top 5，当前具备强自然流量势能`);
  }
  if (isBlueOcean) {
    diagnosisReasons.push("存在海外/垂直圈层到国内公域的信息差，适合抢跑破圈");
  }
  if (freshness >= 9) {
    diagnosisReasons.push("处于 12 小时内高时效黄金扩散窗，算法冷启动友好");
  } else if (freshness < 0) {
    diagnosisReasons.push("信息发布超过 24 小时，建议仅做深度复盘或差异化角度切入");
  }
  if (saveHits >= 1 || hasDigits) {
    diagnosisReasons.push("自带数字/方法论或工具信号，具备较强收藏属性");
  }
  if (diagnosisReasons.length === 0) {
    diagnosisReasons.push(
      `综合信号最契合「${VIRAL_GOAL_META[primaryGoal].label} + ${VIRAL_GOAL_META[secondaryGoal].label}」打法`
    );
  }

  return {
    scores,
    compositeScore,
    priorityOrder,
    primaryGoal,
    secondaryGoal,
    archetype,
    isBlueOcean,
    recommendedFormats: rec.formats,
    recommendedChannels: rec.channels,
    recommendedVideoDuration: rec.videoDuration,
    recommendedVideoCast: rec.videoCast,
    recommendedPoster: rec.poster,
    diagnosisReasons: diagnosisReasons.slice(0, 3),
    ...blueprints,
  };
}

export function evaluateItemViralProfile(
  item: RawItem,
  customPriority?: ViralGoalId[] | null,
  matchedPlatforms?: string[]
): ViralProfile {
  return evaluateTopicViralProfile(
    {
      title: item.title,
      summary: item.summary,
      category: item.category,
      platform: item.platform,
      platforms: matchedPlatforms && matchedPlatforms.length > 0 ? matchedPlatforms : [item.platform],
      hotScore: item.hot_score,
      rank: item.rank,
      publishedAt: item.published_at,
      fetchedAt: item.fetched_at,
      metrics: item.metrics,
      region: item.region,
    },
    customPriority
  );
}

export function rankItemsByViralGoal(
  items: RawItem[],
  mode: ViralSortMode,
  customPriority?: ViralGoalId[] | null
): RankedViralItem[] {
  const effectivePriority =
    customPriority && customPriority.length > 0
      ? normalizePriorityOrder(customPriority)
      : mode !== "composite"
      ? normalizePriorityOrder([mode])
      : null;

  const resonanceMap = computePoolCrossPlatformResonance(items);

  return items
    .map((item) => {
      const matchedPlatforms = resonanceMap.get(item.item_hash) || [item.platform];
      const profile = evaluateItemViralProfile(item, effectivePriority, matchedPlatforms);
      const rankScore =
        mode === "composite"
          ? profile.compositeScore
          : Math.round(profile.scores[mode] * 0.78 + profile.compositeScore * 0.22);
      return { item, profile, rankScore };
    })
    .sort((a, b) => b.rankScore - a.rankScore);
}

export interface AiScreenedPick {
  item_hash: string;
  title: string;
  verdict: "强推" | "可做" | "观望";
  why_now: string;
  differentiated_angle: string;
  recommended_format: string;
}

export async function aiScreenTopCandidates(
  candidates: RankedViralItem[],
  goalMode: ViralSortMode
): Promise<{ picks: AiScreenedPick[]; modelUsed: string; estimatedUsd: number; fallbackNotice?: string }> {
  const topList = candidates.slice(0, 15);
  if (topList.length === 0) {
    throw new Error("当前候选池为空，请先刷新热点数据。");
  }

  const compactInput = topList.map((c, idx) => ({
    idx: idx + 1,
    item_hash: c.item.item_hash,
    platform: c.item.platform,
    category: c.item.category,
    rank: c.item.rank,
    hot_score: Math.round(c.item.hot_score),
    title: c.item.title,
    summary: (c.item.summary || "").slice(0, 120),
    rule_score: c.rankScore,
  }));

  const goalLabel =
    goalMode === "composite" ? "综合爆款潜能" : VIRAL_GOAL_META[goalMode].label;

  const { data, meta } = await callUnifiedLlmJson<{
    picks?: Array<{
      item_hash?: string;
      verdict?: string;
      why_now?: string;
      differentiated_angle?: string;
      recommended_format?: string;
    }>;
  }>({
    systemPrompt: [
      "你是资深新媒体主编，负责从实时热点候选池中甄别真正值得投入创作的高价值选题，淘汰标题党、过时旧闻与空洞水文。",
      "严禁使用「底层逻辑、赋能、抓手、算笔真账」等 AI 套话，用直白、有判断力的一线主编口吻输出。",
      "必须严格返回合法 JSON：{ \"picks\": [ { \"item_hash\": \"原样返回\", \"verdict\": \"强推|可做|观望\", \"why_now\": \"一句大白话说明为何现在值得做（≤36字）\", \"differentiated_angle\": \"避开同质化的具体切入角（≤42字）\", \"recommended_format\": \"公众号长文 / 45s口播短视频 / 微信贴图\" } ] }，精选最有价值的 5 条。",
    ].join("\n"),
    userPrompt: `当前筛选重心：${goalLabel}\n候选列表（共 ${compactInput.length} 条）：\n${JSON.stringify(compactInput, null, 2)}`,
    tier: "fast",
    temperature: 0.35,
  });

  const byHash = new Map(topList.map((c) => [c.item.item_hash, c.item]));
  const rawPicks = Array.isArray(data?.picks) ? data.picks : [];
  const picks: AiScreenedPick[] = rawPicks
    .map((p) => {
      const hash = String(p?.item_hash || "").trim();
      const matched = byHash.get(hash);
      if (!matched) return null;
      const vRaw = String(p?.verdict || "可做");
      const verdict: "强推" | "可做" | "观望" = vRaw.includes("强推")
        ? "强推"
        : vRaw.includes("观望")
          ? "观望"
          : "可做";
      return {
        item_hash: hash,
        title: matched.title,
        verdict,
        why_now: String(p?.why_now || "").trim(),
        differentiated_angle: String(p?.differentiated_angle || "").trim(),
        recommended_format: String(p?.recommended_format || "短视频 / 公众号").trim(),
      };
    })
    .filter((x): x is AiScreenedPick => Boolean(x && x.why_now))
    .slice(0, 5);

  return {
    picks,
    modelUsed: `${meta.providerUsed}:${meta.modelUsed}`,
    estimatedUsd: meta.estimatedUsd,
    fallbackNotice: meta.fallbackNotice,
  };
}

/**
 * 生成可注入所有内容形态（图文/贴图/短视频/漫画/海报）的爆款优先级工程指令。
 */
export function buildViralStrategyDirective(
  priorityOrder: ViralGoalId[],
  topicTitle: string,
  profile?: ViralProfile | null
): string {
  const order = normalizePriorityOrder(priorityOrder);
  const p1 = VIRAL_GOAL_META[order[0]];
  const p2 = VIRAL_GOAL_META[order[1]];
  const p3 = VIRAL_GOAL_META[order[2]];
  const p4 = VIRAL_GOAL_META[order[3]];

  const resolved =
    profile ||
    evaluateTopicViralProfile({ title: topicTitle }, order);

  return [
    `## 爆款目标优先级与传播工程配方（严格按权重执行）`,
    `- **优先级队列**：P1 主攻「${p1.label}」(${VIRAL_PRIORITY_WEIGHTS[0]}%) → P2 协同「${p2.label}」(${VIRAL_PRIORITY_WEIGHTS[1]}%) → P3 辅助「${p3.label}」(${VIRAL_PRIORITY_WEIGHTS[2]}%) → P4 兜底「${p4.label}」(${VIRAL_PRIORITY_WEIGHTS[3]}%)`,
    `- **信息基因判定**：${resolved.archetype}${resolved.isBlueOcean ? "（蓝海跨平台信息差抢跑）" : ""}`,
    `- **P1 主攻核心机制（${p1.label}）**：${p1.triggerFormula}`,
    `  - 标题公式：${p1.titleFormula}`,
    `  - 开场钩子规范：${p1.hookRule}`,
    `  - 转化/行动指令：${p1.ctaFormula}`,
    `- **P2 协同放大机制（${p2.label}）**：${p2.triggerFormula}`,
    `- **定制参考钩子**：${resolved.hookBlueprint}`,
    `- **评论区互动/争议开关**：${resolved.debateTrigger}`,
    `- **硬性约束**：严禁空洞套话与无效铺垫；所有金句必须可独立截图，所有干货必须结构化可复用。`,
  ].join("\n");
}

/**
 * 爆款出厂质检仪：检测当前生成的 TopicBrief 在 4 大传播目标上的实际完备度。
 */
export function auditBriefViralReadiness(
  brief: TopicBrief,
  priorityOrder: ViralGoalId[],
  formats: string[]
): ViralAuditReport {
  const order = normalizePriorityOrder(priorityOrder);
  const r = brief.result;

  const titles = r.wechat_mp?.title_candidates || [];
  const quotes = r.emotion_insight?.golden_quotes || [];
  const facts = r.fact_check?.confirmed_facts || [];
  const outline = r.wechat_mp?.outline || [];
  const angles = r.deep_logic?.contrarian_angles || [];
  const debateAxes = r.emotion_insight?.debate_axes || [];
  const storyboard = r.wechat_video?.storyboard || [];
  const hook3s = r.wechat_video?.hook_3s || "";
  const shareTrigger = r.wechat_video?.share_trigger || "";
  const pinnedCta = r.wechat_video?.pinned_comment_cta || "";
  const stickerCount = r.wechat_stickers?.stickers?.length || 0;

  // 1. Share readiness
  const shareScore = clamp(
    52 +
      Math.min(18, quotes.length * 5) +
      Math.min(12, angles.length * 4) +
      (shareTrigger.length > 8 ? 10 : 0) +
      (titles.length >= 3 ? 6 : 0),
    45,
    98
  );

  // 2. Save readiness
  const saveScore = clamp(
    48 +
      Math.min(18, facts.length * 4) +
      Math.min(16, outline.length * 4) +
      (stickerCount >= 4 ? 10 : 0) +
      (formats.includes("微信公众号文章") || formats.includes("微信贴图") ? 6 : 0),
    45,
    98
  );

  // 3. Like readiness
  const likeScore = clamp(
    50 +
      (hook3s.length > 10 ? 14 : 4) +
      Math.min(14, (r.emotion_insight?.dominant_emotions?.length || 0) * 5) +
      Math.min(12, quotes.length * 4) +
      (formats.includes("短视频") || formats.includes("系列漫画") ? 8 : 2),
    45,
    98
  );

  // 4. Reach readiness
  const reachScore = clamp(
    50 +
      Math.min(16, debateAxes.length * 6) +
      (pinnedCta.length > 8 ? 12 : 0) +
      (storyboard.length >= 4 ? 10 : 4) +
      Math.min(10, (r.channel_matrix?.length || 0) * 3),
    45,
    98
  );

  const scoreMap: ViralScores = {
    share: shareScore,
    save: saveScore,
    like: likeScore,
    reach: reachScore,
  };

  const noteMap: Record<ViralGoalId, string> = {
    share:
      shareScore >= 82
        ? `已具备 ${quotes.length} 条金句与社交转发触发点`
        : "建议增加 1-2 句圈层身份金句与明确利他转发场景",
    save:
      saveScore >= 82
        ? `含 ${facts.length} 条事实支撑与 ${outline.length} 节结构化拆解`
        : "建议在正文末尾追加可抄作业的 3 步 Checklist 或工具对比表",
    like:
      likeScore >= 82
        ? "前 3 秒情绪钩子与共鸣金句密度充沛"
        : "建议强化开篇反差冲突，压低前 2 句阅读门槛",
    reach:
      reachScore >= 82
        ? `含 ${debateAxes.length} 组争议对立轴与置顶评论引流开关`
        : "建议结尾增设 A vs B 站队提问以拉升公域评论率",
  };

  const dimensions: ViralAuditDimension[] = order.map((goal) => {
    const score = scoreMap[goal];
    return {
      goal,
      label: VIRAL_GOAL_META[goal].label,
      score,
      status: score >= 82 ? "strong" : score >= 68 ? "good" : "improve",
      note: noteMap[goal],
    };
  });

  const overallScore = computeWeightedComposite(scoreMap, order);
  const grade: ViralAuditReport["grade"] =
    overallScore >= 88
      ? "S+"
      : overallScore >= 80
      ? "S"
      : overallScore >= 70
      ? "A"
      : "B";

  const suggestions: string[] = [];
  dimensions.slice(0, 2).forEach((d, idx) => {
    if (d.score < 84) {
      suggestions.push(`P${idx + 1}（${d.label}）优化建议：${d.note}`);
    }
  });
  if (suggestions.length === 0) {
    const p1 = VIRAL_GOAL_META[order[0]];
    suggestions.push(
      `当前资产已高度匹配 P1「${p1.label}」标准，可直接移交 AI 生成终稿或一键导出发布。`
    );
  }

  return { overallScore, grade, dimensions, suggestions };
}
