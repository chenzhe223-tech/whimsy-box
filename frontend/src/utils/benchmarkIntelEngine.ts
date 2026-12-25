import type { CustomFeed, RawItem } from "../types/api";
import { callUnifiedLlmJson, isLlmConfigured } from "./llmClient";

export type BenchmarkFormatTag = "小绿书/贴图" | "深度长文" | "快评/短视频";
export type BenchmarkTier = "S" | "A" | "B";
export type BenchmarkNoiseReason = "系统占位提示语" | "高度重复抓取" | "低价值推广";

export interface CleanedBenchmarkItem {
  raw: RawItem;
  cleanedTitle: string;
  cleanedSummary: string;
  normalizedTitle: string;
  authorKey: string;
  feedId: number | null;
  domain: string;
  timestampMs: number;
  recencyHours: number;
  formats: BenchmarkFormatTag[];
  isNoise: boolean;
  noiseReason: BenchmarkNoiseReason | null;
  duplicateOfHash: string | null;
}

export interface BenchmarkClusterSource {
  item: CleanedBenchmarkItem;
  account: string;
  domain: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  stance: string;
}

export interface BenchmarkRewriteTitle {
  type: "小绿书" | "公众号" | "短视频";
  title: string;
}

export interface BenchmarkClusterScoreBreakdown {
  resonance: number; // 0-40
  crossDomain: number; // 0-20
  visualFormat: number; // 0-25
  recency: number; // 0-15
}

export interface BenchmarkCluster {
  id: string;
  contentHash: string;
  title: string;
  domain: string;
  crossDomains: string[];
  sources: BenchmarkClusterSource[];
  resonanceCount: number;
  score: number;
  tier: BenchmarkTier;
  scoreBreakdown: BenchmarkClusterScoreBreakdown;
  formats: BenchmarkFormatTag[];
  summary: string;
  whyHot: string;
  differentiationAngle: string;
  hookFormula: string;
  rewriteTitles: BenchmarkRewriteTitle[];
  aiEnhanced: boolean;
  aiModelUsed?: string;
  aiUpdatedAt?: string;
  latestTimestampMs: number;
  latestIso: string;
}

export interface RankedBenchmarkArticle {
  item: CleanedBenchmarkItem;
  score: number;
  tier: BenchmarkTier;
  clusterId: string;
  clusterResonanceCount: number;
  scoreBreakdown: BenchmarkClusterScoreBreakdown;
}

export interface BenchmarkAiEnrichment {
  summary: string;
  whyHot: string;
  differentiationAngle: string;
  hookFormula: string;
  rewriteTitles: BenchmarkRewriteTitle[];
  modelUsed: string;
  updatedAt: string;
}

export type MatrixHealthStatus = "healthy" | "noisy" | "idle" | "muted";

export interface MatrixAccountHealth {
  feed: CustomFeed;
  isMuted: boolean;
  totalRawCount: number;
  cleanCount: number;
  recent7dCount: number;
  noiseCount: number;
  placeholderCount: number;
  duplicateCount: number;
  resonanceClusterCount: number;
  resonanceRate: number; // 0-100
  status: MatrixHealthStatus;
  statusLabel: string;
  diagnosis: string;
  isHighYield: boolean;
}

export interface DomainSignalSummary {
  domain: string;
  accountCount: number;
  activeAccountCount: number;
  clusterCount: number;
  multiResonanceCount: number;
  cleanArticleCount: number;
  hasHotSignal: boolean;
}

export interface DailyBriefStats {
  headline: string;
  resonanceClusterCount: number;
  sTierCount: number;
  stickerFitCount: number;
  noiseCount: number;
  totalRawCount: number;
  compressionRate: number; // 0-100
}

const MUTED_FEEDS_KEY = "meridian_benchmark_muted_feed_ids_v2";
const AI_CACHE_KEY = "meridian_benchmark_cluster_ai_cache_v2";
const AI_CACHE_MAX_ENTRIES = 120;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&ensp;": " ",
  "&emsp;": " ",
  "&thinsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&mdash;": "—",
  "&ndash;": "–",
  "&hellip;": "…",
  "&lsquo;": "‘",
  "&rsquo;": "’",
  "&ldquo;": "“",
  "&rdquo;": "”",
  "&middot;": "·",
  "&bull;": "•",
  "&copy;": "©",
  "&reg;": "®",
  "&trade;": "™",
  "&times;": "×",
  "&divide;": "÷",
  "&plusmn;": "±",
  "&deg;": "°",
  "&yen;": "¥",
  "&euro;": "€",
  "&pound;": "£",
};

const STOP_BIGRAMS = new Set([
  "我们", "你们", "他们", "自己", "什么", "怎么", "为什么", "如何", "可以", "可能",
  "已经", "正在", "开始", "实现", "使用", "成为", "带来", "进行", "通过", "关于",
  "以及", "但是", "因为", "所以", "如果", "没有", "还是", "或者", "这个", "那个",
  "这里", "那里", "这些", "那些", "一个", "一种", "一些", "很多", "更多", "最新",
  "今天", "昨天", "明天", "今年", "去年", "目前", "未来", "现在", "刚刚", "重磅",
  "深度", "解析", "全面", "终于", "来了", "真的", "到底", "其实", "就是", "不是",
  "不会", "需要", "应该", "能够", "发布", "推出", "上线", "曝光", "消息", "动态",
  "文章", "内容", "作者", "来源", "点击", "查看", "全文", "阅读", "关注", "公众号",
  "行业", "市场", "世界", "中国", "全球", "国内", "海外", "公司", "企业", "用户",
  "产品", "技术", "方式", "问题", "答案", "情况", "变化", "机会", "影响", "趋势",
  "数据", "报告", "研究", "分析", "指南", "合集", "推荐", "分享", "科普", "干货",
  "视频", "图文", "贴图", "标题", "时候", "时间", "平台", "系统", "工具", "模式",
  "第一", "第二", "第三", "背后", "真相", "逻辑", "思考", "复盘", "总结", "观察",
  "真的", "值得", "一起", "大家", "看到", "发现", "知道", "告诉", "这样", "那样",
]);

const STOP_LATIN = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "will", "can", "not", "but", "how", "why", "what", "when", "who", "all",
  "new", "more", "most", "out", "into", "over", "about", "after", "before",
  "your", "our", "its", "their", "has", "have", "had", "been", "just", "now",
  "com", "www", "http", "https", "html", "rss", "xml", "amp", "nbsp", "pdf",
  "app", "pro", "top", "hot", "day", "week", "year", "news", "post", "blog",
]);

const PLACEHOLDER_TITLE_RE = /【已绑定(?:文章)?】|（点击查看原文）|\[已绑定\]/;
const PLACEHOLDER_SUMMARY_RE =
  /已通过公众号名称自动聚合全网近期收录文章|如需\s*100%\s*同步该号全部历史群发|请在左侧填入免费\s*WeWe-RSS|WeWe-RSS\s*桥接地址|Edge\s*通道.*配置|点击上方.*刷新.*拉取|暂无摘要.*请点击原文/;

const PROMO_RE =
  /免费领票|扫码报名|限时抢票|报名通道|立即报名|直播预约|讲座预告|诚邀参加|活动招募|早鸟票|赠送门票|点击领取|福利来袭|限时免费领取|双\s*11\s*大促|618\s*必买|转发抽奖|抽奖送|招聘启事|内推码|诚聘英才|商务合作联系|限时优惠券|领券立减|立即抢购|参会报名|峰会报名|沙龙报名|公开课报名|训练营招生/;

// ==================== 1. HTML 实体解码与基础工具 ====================

export function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  let text = String(input);
  for (let pass = 0; pass < 2; pass++) {
    const next = text
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : "";
      })
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : "";
      })
      .replace(
        /&(nbsp|ensp|emsp|thinsp|amp|lt|gt|quot|apos|mdash|ndash|hellip|lsquo|rsquo|ldquo|rdquo|middot|bull|copy|reg|trade|times|divide|plusmn|deg|yen|euro|pound);/gi,
        (entity) => NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? entity
      );
    if (next === text) break;
    text = next;
  }
  return text
    .replace(/[\u00a0\u2002\u2003\u2009\ufeff\u200b-\u200d]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTitleForMatch(title: string): string {
  const cleaned = decodeHtmlEntities(title)
    .replace(/【[^】]{0,10}】/g, "")
    .replace(/\s*[|\-｜—–]\s*[^|\-｜—–]{2,14}$/g, "")
    .toLowerCase();
  return cleaned.replace(/[\s\p{P}\p{S}]+/gu, "");
}

function charBigrams(str: string): Set<string> {
  const set = new Set<string>();
  if (str.length < 2) {
    if (str) set.add(str);
    return set;
  }
  for (let i = 0; i < str.length - 1; i++) {
    set.add(str.slice(i, i + 2));
  }
  return set;
}

export function computeTitleSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const shorter = Math.min(normA.length, normB.length);
  const longer = Math.max(normA.length, normB.length);
  if (shorter >= 8 && (normA.includes(normB) || normB.includes(normA))) {
    return shorter / longer >= 0.72 ? 0.9 : 0.83;
  }
  const biA = charBigrams(normA);
  const biB = charBigrams(normB);
  if (biA.size === 0 || biB.size === 0) return 0;
  let inter = 0;
  for (const bg of biA) {
    if (biB.has(bg)) inter++;
  }
  const dice = (2 * inter) / (biA.size + biB.size);
  const containment = inter / Math.min(biA.size, biB.size);
  return Math.max(dice, containment * 0.92);
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function parseFeedId(item: RawItem): number | null {
  const fromMetric = Number(item.metrics?.custom_feed_id);
  if (Number.isFinite(fromMetric) && fromMetric > 0) return fromMetric;
  const match = /^custom_(\d+)/.exec(item.source_id || "");
  if (match) return Number(match[1]);
  return null;
}

function inferItemFormats(item: RawItem, title: string, summary: string): BenchmarkFormatTag[] {
  const text = `${title} ${summary}`;
  const formats: BenchmarkFormatTag[] = [];
  const isSticker =
    item.metrics?.content_type === "sticker_post" ||
    /贴图|小绿书|图解|一图读懂|卡片|清单|合集|对比|\d+\s*[个条大张项种招步]/.test(text);
  const isDeep =
    summary.length >= 110 ||
    /深度|长文|复盘|研报|白皮书|报告|架构|拆解|观察|思考|真相|底层逻辑|趋势|万字/.test(text);
  const isQuick =
    /快评|速览|突发|刚刚|最新|热议|怎么看|为何|实测|教程|3分钟|1分钟|发布|上线|辟谣/.test(text) ||
    title.length <= 24;

  if (isSticker) formats.push("小绿书/贴图");
  if (isDeep) formats.push("深度长文");
  if (isQuick) formats.push("快评/短视频");
  if (formats.length === 0) formats.push("快评/短视频");
  return formats;
}

function truncateCodePoints(text: string, maxLen: number): string {
  const chars = Array.from(text.trim());
  if (chars.length <= maxLen) return chars.join("");
  return chars.slice(0, maxLen).join("");
}

function formatStanceFromItem(title: string, summary: string): string {
  const t = `${title} ${summary}`;
  if (/避坑|踩坑|警示|风险|泡沫|崩盘|翻车|质疑|警惕|别再/.test(t)) return "风险警示 / 反共识视角";
  if (/实测|体验|教程|清单|指南|工作流|手把手|开源|免费/.test(t)) return "实操拆解 / 工具方法";
  if (/报告|数据|同比|增长|财报|营收|估值|融资|占比/.test(t)) return "数据洞察 / 商业判断";
  if (/趋势|预测|未来|重塑|变革|拐点|时代|格局/.test(t)) return "趋势研判 / 宏观观察";
  return "一线讯息 / 事实梳理";
}

// ==================== 2. 静音账号持久化 ====================

export function loadMutedFeedIds(): number[] {
  try {
    const raw = localStorage.getItem(MUTED_FEEDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveMutedFeedIds(ids: number[]): void {
  try {
    const unique = Array.from(new Set(ids.filter((n) => Number.isFinite(n) && n > 0)));
    localStorage.setItem(MUTED_FEEDS_KEY, JSON.stringify(unique));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleMutedFeedId(currentIds: number[], feedId: number): number[] {
  const set = new Set(currentIds);
  if (set.has(feedId)) set.delete(feedId);
  else set.add(feedId);
  const next = Array.from(set);
  saveMutedFeedIds(next);
  return next;
}

// ==================== 3. 数据清洗与自动降噪管线 ====================

export function cleanAndTagBenchmarkItems(rawItems: RawItem[], nowMs = Date.now()): CleanedBenchmarkItem[] {
  // First pass: decode HTML entities + classify placeholder / promo
  const staged: CleanedBenchmarkItem[] = rawItems.map((raw) => {
    const cleanedTitle = decodeHtmlEntities(raw.title || "");
    const cleanedSummary = decodeHtmlEntities(raw.summary || "");
    const normalizedTitle = normalizeTitleForMatch(cleanedTitle);
    const authorKey = decodeHtmlEntities(raw.author || raw.source_id || "未知账号").trim();
    const feedId = parseFeedId(raw);
    const domain = decodeHtmlEntities(raw.category || raw.sub_sector || "其他").trim() || "其他";
    const iso = raw.published_at || raw.fetched_at || "";
    const parsedMs = iso ? Date.parse(iso) : NaN;
    const timestampMs = Number.isFinite(parsedMs) ? parsedMs : 0;
    const recencyHours = timestampMs > 0 ? Math.max(0, (nowMs - timestampMs) / 3600000) : 999;

    let isNoise = false;
    let noiseReason: BenchmarkNoiseReason | null = null;

    if (
      PLACEHOLDER_TITLE_RE.test(raw.title || "") ||
      PLACEHOLDER_TITLE_RE.test(cleanedTitle) ||
      PLACEHOLDER_SUMMARY_RE.test(cleanedSummary)
    ) {
      isNoise = true;
      noiseReason = "系统占位提示语";
    } else if (
      PROMO_RE.test(cleanedTitle) ||
      (cleanedSummary.length < 140 && PROMO_RE.test(cleanedSummary))
    ) {
      isNoise = true;
      noiseReason = "低价值推广";
    }

    return {
      raw,
      cleanedTitle,
      cleanedSummary,
      normalizedTitle,
      authorKey,
      feedId,
      domain,
      timestampMs,
      recencyHours,
      formats: inferItemFormats(raw, cleanedTitle, cleanedSummary),
      isNoise,
      noiseReason,
      duplicateOfHash: null,
    };
  });

  // Second pass: deduplicate high-similarity titles (≥ 0.82), keeping richest primary item
  const candidateOrder = staged
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      if (a.item.isNoise !== b.item.isNoise) return a.item.isNoise ? 1 : -1;
      const richA = (a.item.cleanedSummary.length > 20 ? 1 : 0) + a.item.cleanedSummary.length / 400;
      const richB = (b.item.cleanedSummary.length > 20 ? 1 : 0) + b.item.cleanedSummary.length / 400;
      if (Math.abs(richB - richA) > 0.25) return richB - richA;
      return b.item.timestampMs - a.item.timestampMs;
    });

  const keptPrimaries: Array<{ norm: string; hash: string }> = [];
  for (const { item } of candidateOrder) {
    if (item.isNoise) continue;
    if (item.normalizedTitle.length < 6) continue;

    let dupOf: string | null = null;
    for (const primary of keptPrimaries) {
      if (Math.abs(primary.norm.length - item.normalizedTitle.length) > Math.max(12, primary.norm.length * 0.5)) {
        continue;
      }
      if (computeTitleSimilarity(item.normalizedTitle, primary.norm) >= 0.82) {
        dupOf = primary.hash;
        break;
      }
    }

    if (dupOf) {
      item.isNoise = true;
      item.noiseReason = "高度重复抓取";
      item.duplicateOfHash = dupOf;
    } else {
      keptPrimaries.push({ norm: item.normalizedTitle, hash: item.raw.item_hash });
    }
  }

  return staged.sort((a, b) => b.timestampMs - a.timestampMs);
}

// ==================== 4. 关键词提取与启发式共振聚类 ====================

interface TopicToken {
  key: string;
  weight: number;
}

function extractTopicTokens(item: CleanedBenchmarkItem): TopicToken[] {
  const titleText = item.cleanedTitle;
  const bodyText = `${item.cleanedTitle} ${item.cleanedSummary.slice(0, 140)}`;
  const map = new Map<string, number>();

  const bump = (key: string, weight: number) => {
    map.set(key, Math.max(map.get(key) || 0, weight));
  };

  // High-signal English / model / brand / acronym tokens
  const latinMatches = bodyText.match(/[A-Za-z][A-Za-z0-9.+#-]{1,18}/g) || [];
  for (const rawTok of latinMatches) {
    const low = rawTok.toLowerCase().replace(/[.-]+$/g, "");
    if (low.length < 2 || STOP_LATIN.has(low)) continue;
    const inTitle = titleText.toLowerCase().includes(low);
    const hasDigitOrUpper = /\d/.test(rawTok) || /[A-Z]{2,}/.test(rawTok);
    const w = (inTitle ? 2.6 : 1.1) * (hasDigitOrUpper ? 1.25 : 1);
    bump(`en:${low}`, w);
  }

  // CJK segments -> 2-char bigrams (title weighted higher)
  const titleCjk = titleText.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const seg of titleCjk) {
    for (let i = 0; i < seg.length - 1; i++) {
      const bg = seg.slice(i, i + 2);
      if (STOP_BIGRAMS.has(bg)) continue;
      bump(`zh:${bg}`, 1.7);
    }
  }

  // Also capture strong 2-4 char quoted/bracketed entities in title
  const entityMatches = titleText.match(/[「《“"]([^」》”"]{2,10})[」》”"]/g) || [];
  for (const m of entityMatches) {
    const inner = m.slice(1, -1).trim();
    if (inner.length >= 2) bump(`ent:${inner.toLowerCase()}`, 3.2);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([key, weight]) => ({ key, weight }));
}

function tokenSimilarity(tokensA: TopicToken[], tokensB: TopicToken[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const mapB = new Map<string, number>();
  let totalB = 0;
  for (const t of tokensB) {
    mapB.set(t.key, t.weight);
    totalB += t.weight;
  }
  let totalA = 0;
  let shared = 0;
  let strongEntityHits = 0;
  for (const t of tokensA) {
    totalA += t.weight;
    const wb = mapB.get(t.key);
    if (wb !== undefined) {
      shared += Math.min(t.weight, wb);
      if (t.key.startsWith("en:") || t.key.startsWith("ent:")) strongEntityHits++;
    }
  }
  const weightedDice = (2 * shared) / Math.max(1, totalA + totalB);
  const bonus = strongEntityHits >= 2 ? 0.14 : strongEntityHits === 1 ? 0.05 : 0;
  return weightedDice + bonus;
}

function computeScoreBreakdown(params: {
  resonanceCount: number;
  crossDomainCount: number;
  formats: BenchmarkFormatTag[];
  textBlob: string;
  recencyHours: number;
  hasStickerMetric: boolean;
}): { breakdown: BenchmarkClusterScoreBreakdown; score: number; tier: BenchmarkTier } {
  // 1) 共振号数 40%
  const resonance =
    params.resonanceCount >= 5
      ? 40
      : params.resonanceCount === 4
        ? 38
        : params.resonanceCount === 3
          ? 35
          : params.resonanceCount === 2
            ? 29
            : 18;

  // 2) 跨领域加权 20%
  const crossDomain =
    params.crossDomainCount >= 3 ? 20 : params.crossDomainCount === 2 ? 15 : 8;

  // 3) 小绿书/图文特征 25%
  let visualFormat = 8;
  if (params.hasStickerMetric) visualFormat += 10;
  if (params.formats.includes("小绿书/贴图")) visualFormat += 6;
  if (/清单|图解|对比|实测|指南|避坑|工具|速览|合集|\d+\s*[个条大张项步招]/.test(params.textBlob)) {
    visualFormat += 5;
  }
  if (params.formats.includes("深度长文")) visualFormat += 2;
  visualFormat = Math.min(25, visualFormat);

  // 4) 时效性 15%
  const recency =
    params.recencyHours <= 6
      ? 15
      : params.recencyHours <= 24
        ? 13
        : params.recencyHours <= 72
          ? 10
          : params.recencyHours <= 168
            ? 7
            : 3;

  const score = Math.max(0, Math.min(100, Math.round(resonance + crossDomain + visualFormat + recency)));
  const tier: BenchmarkTier = score >= 90 ? "S" : score >= 80 ? "A" : "B";
  return {
    breakdown: { resonance, crossDomain, visualFormat, recency },
    score,
    tier,
  };
}

function pickPrimaryDomain(sources: BenchmarkClusterSource[]): { domain: string; crossDomains: string[] } {
  const counts = new Map<string, number>();
  for (const s of sources) {
    const d = s.domain || "其他";
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return {
    domain: sorted[0]?.[0] || "其他",
    crossDomains: sorted.map(([d]) => d),
  };
}

function buildHeuristicClusterMeta(
  leadTitle: string,
  sources: BenchmarkClusterSource[],
  domain: string,
  crossDomains: string[],
  formats: BenchmarkFormatTag[]
): {
  summary: string;
  whyHot: string;
  differentiationAngle: string;
  hookFormula: string;
  rewriteTitles: BenchmarkRewriteTitle[];
} {
  const uniqueAccounts = Array.from(new Set(sources.map((s) => s.account)));
  const snippets = sources
    .map((s) => s.summary)
    .filter((s) => s.length >= 16)
    .slice(0, 2);

  const summary =
    snippets.length > 0
      ? `已合并 ${sources.length} 篇标杆（${uniqueAccounts.slice(0, 3).join("、")}${
          uniqueAccounts.length > 3 ? " 等" : ""
        }）：${snippets.join(" / ").slice(0, 145)}${snippets.join(" / ").length > 145 ? "…" : ""}`
      : `围绕「${leadTitle}」已聚合 ${sources.length} 篇来自 ${uniqueAccounts.slice(0, 3).join("、")} 的近期报道，建议点击「深度拆解」补全 AI 提炼。`;

  const crossHint =
    crossDomains.length > 1
      ? `跨 ${crossDomains.join(" × ")} ${crossDomains.length} 个领域联动发酵`
      : `集中在「${domain}」垂直赛道密集讨论`;

  const whyHot =
    uniqueAccounts.length >= 2
      ? `${uniqueAccounts.length} 个独立对标号同步关注，${crossHint}，具备强情绪/决策锚点。`
      : `${crossHint}，${formats.includes("小绿书/贴图") ? "天然适合拆解为高收藏图文清单" : "具备快速切入与抢占先发窗口机会"}。`;

  const differentiationAngle =
    uniqueAccounts.length >= 2
      ? `避开同质化复述新闻，用「1张结论对比图 + 3个普通人/开发者可执行动作」切入，补上标杆号普遍缺失的实测边界与成本账。`
      : `把「${leadTitle}」从资讯转译为「避坑指南 / 对比清单 / 3步上手模板」，直接承接收藏与转发需求。`;

  const hookFormula = "反常识结论 + 具体数字锚点 + 你现在该做什么";

  const shortCore = leadTitle
    .replace(/^[【\[][^】\]]+[】\]]\s*/, "")
    .replace(/[！!。？?：:].*$/, "")
    .trim();
  const baseShort = shortCore.length >= 5 ? shortCore : leadTitle;

  const rewriteTitles: BenchmarkRewriteTitle[] = [
    {
      type: "小绿书",
      title: truncateCodePoints(`看懂${baseShort.slice(0, 10)}：3个关键结论`, 18),
    },
    {
      type: "公众号",
      title: `${baseShort.slice(0, 20)}背后，真正值得留意的 3 个变量`,
    },
    {
      type: "短视频",
      title: `别再只看热闹了！30秒说透「${baseShort.slice(0, 14)}」对你意味着什么`,
    },
  ];

  return { summary, whyHot, differentiationAngle, hookFormula, rewriteTitles };
}

function getCacheMap(): Record<string, BenchmarkAiEnrichment> {
  try {
    const raw = localStorage.getItem(AI_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, BenchmarkAiEnrichment>) : {};
  } catch {
    return {};
  }
}

function saveCacheEntry(cacheKey: string, enrichment: BenchmarkAiEnrichment): void {
  try {
    const map = getCacheMap();
    map[cacheKey] = enrichment;
    const entries = Object.entries(map);
    if (entries.length > AI_CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => (b[1].updatedAt || "").localeCompare(a[1].updatedAt || ""));
      const trimmed = Object.fromEntries(entries.slice(0, AI_CACHE_MAX_ENTRIES));
      localStorage.setItem(AI_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getClusterCacheKey(cluster: Pick<BenchmarkCluster, "id" | "contentHash">): string {
  return `${cluster.id}::${cluster.contentHash}`;
}

export function buildBenchmarkClusters(cleanedItems: CleanedBenchmarkItem[]): {
  clusters: BenchmarkCluster[];
  rankedArticles: RankedBenchmarkArticle[];
} {
  const usable = cleanedItems.filter((i) => !i.isNoise);
  const tokenized = usable.map((item) => ({ item, tokens: extractTopicTokens(item) }));

  // Greedy clustering by weighted token similarity
  const groups: Array<{
    lead: CleanedBenchmarkItem;
    seedTokens: TopicToken[];
    members: CleanedBenchmarkItem[];
  }> = [];

  for (const entry of tokenized) {
    let bestIdx = -1;
    let bestSim = 0;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      // Prevent runaway mega-clusters
      if (g.members.length >= 12) continue;
      const sim = tokenSimilarity(entry.tokens, g.seedTokens);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestSim >= 0.31) {
      groups[bestIdx].members.push(entry.item);
    } else {
      groups.push({
        lead: entry.item,
        seedTokens: entry.tokens,
        members: [entry.item],
      });
    }
  }

  const aiCache = getCacheMap();
  const articleClusterMeta = new Map<
    string,
    { clusterId: string; resonanceCount: number; breakdown: BenchmarkClusterScoreBreakdown; score: number; tier: BenchmarkTier }
  >();

  const clusters: BenchmarkCluster[] = groups.map((g) => {
    const sortedMembers = [...g.members].sort((a, b) => {
      const richDiff = b.cleanedSummary.length - a.cleanedSummary.length;
      if (Math.abs(richDiff) > 40) return richDiff;
      return b.timestampMs - a.timestampMs;
    });
    const leadItem = sortedMembers[0];

    const sources: BenchmarkClusterSource[] = sortedMembers.map((m) => ({
      item: m,
      account: m.authorKey,
      domain: m.domain,
      title: m.cleanedTitle,
      summary: m.cleanedSummary,
      url: m.raw.url,
      publishedAt: m.raw.published_at || m.raw.fetched_at || "",
      stance: formatStanceFromItem(m.cleanedTitle, m.cleanedSummary),
    }));

    const distinctAccounts = new Set(sources.map((s) => s.account));
    const resonanceCount = distinctAccounts.size;
    const { domain, crossDomains } = pickPrimaryDomain(sources);

    const formatSet = new Set<BenchmarkFormatTag>();
    let hasStickerMetric = false;
    let latestTimestampMs = 0;
    let minRecencyHours = 999;
    for (const m of sortedMembers) {
      for (const f of m.formats) formatSet.add(f);
      if (m.raw.metrics?.content_type === "sticker_post") hasStickerMetric = true;
      if (m.timestampMs > latestTimestampMs) latestTimestampMs = m.timestampMs;
      if (m.recencyHours < minRecencyHours) minRecencyHours = m.recencyHours;
    }
    const formats = Array.from(formatSet);
    const textBlob = sortedMembers.map((m) => `${m.cleanedTitle} ${m.cleanedSummary.slice(0, 80)}`).join(" ");

    const { breakdown, score, tier } = computeScoreBreakdown({
      resonanceCount,
      crossDomainCount: crossDomains.length,
      formats,
      textBlob,
      recencyHours: minRecencyHours,
      hasStickerMetric,
    });

    const hashSeed = sortedMembers
      .map((m) => m.raw.item_hash)
      .sort()
      .join("|");
    const clusterId = `bmc_${simpleHash(leadItem.normalizedTitle.slice(0, 24) || leadItem.raw.item_hash)}`;
    const contentHash = simpleHash(hashSeed);

    const heuristic = buildHeuristicClusterMeta(
      leadItem.cleanedTitle,
      sources,
      domain,
      crossDomains,
      formats
    );

    const cached = aiCache[`${clusterId}::${contentHash}`];

    const cluster: BenchmarkCluster = {
      id: clusterId,
      contentHash,
      title: leadItem.cleanedTitle,
      domain,
      crossDomains,
      sources,
      resonanceCount,
      score,
      tier,
      scoreBreakdown: breakdown,
      formats,
      summary: cached?.summary || heuristic.summary,
      whyHot: cached?.whyHot || heuristic.whyHot,
      differentiationAngle: cached?.differentiationAngle || heuristic.differentiationAngle,
      hookFormula: cached?.hookFormula || heuristic.hookFormula,
      rewriteTitles: cached?.rewriteTitles?.length ? cached.rewriteTitles : heuristic.rewriteTitles,
      aiEnhanced: Boolean(cached),
      aiModelUsed: cached?.modelUsed,
      aiUpdatedAt: cached?.updatedAt,
      latestTimestampMs,
      latestIso: latestTimestampMs > 0 ? new Date(latestTimestampMs).toISOString() : "",
    };

    for (const m of sortedMembers) {
      const itemScore = computeScoreBreakdown({
        resonanceCount,
        crossDomainCount: crossDomains.length,
        formats: m.formats,
        textBlob: `${m.cleanedTitle} ${m.cleanedSummary.slice(0, 80)}`,
        recencyHours: m.recencyHours,
        hasStickerMetric: m.raw.metrics?.content_type === "sticker_post",
      });
      articleClusterMeta.set(m.raw.item_hash, {
        clusterId,
        resonanceCount,
        breakdown: itemScore.breakdown,
        score: itemScore.score,
        tier: itemScore.tier,
      });
    }

    return cluster;
  });

  clusters.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.resonanceCount !== a.resonanceCount) return b.resonanceCount - a.resonanceCount;
    return b.latestTimestampMs - a.latestTimestampMs;
  });

  const rankedArticles: RankedBenchmarkArticle[] = usable
    .map((item) => {
      const meta = articleClusterMeta.get(item.raw.item_hash);
      return {
        item,
        score: meta?.score ?? 50,
        tier: meta?.tier ?? "B",
        clusterId: meta?.clusterId ?? "",
        clusterResonanceCount: meta?.resonanceCount ?? 1,
        scoreBreakdown: meta?.breakdown ?? { resonance: 18, crossDomain: 8, visualFormat: 12, recency: 10 },
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.item.timestampMs - a.item.timestampMs;
    });

  return { clusters, rankedArticles };
}

// ==================== 5. 按需 AI 提炼与缓存 ====================

export async function enrichClusterWithAi(cluster: BenchmarkCluster): Promise<BenchmarkCluster> {
  if (!isLlmConfigured()) {
    throw new Error("尚未配置 AI 引擎（Gemini 或 DeepSeek），请先点击顶部「AI 引擎」完成配置。");
  }

  const sourceDigest = cluster.sources
    .slice(0, 6)
    .map(
      (s, i) =>
        `[${i + 1}] 账号：${s.account}（${s.domain}）\n标题：${s.title}\n摘要：${
          s.summary.slice(0, 220) || "无"
        }`
    )
    .join("\n\n");

  const systemPrompt = `你是 DAVYLAB 子午线(MERIDIAN)总编辑与情报分析师。你的任务是将多篇对标公众号的同主题报道合并提炼为可直接执行的选题作战卡。
严格遵守：
1. 仅输出合法 JSON，不要 markdown 代码块或额外解释。
2. 事实与观点分离，不得虚构未在样本中出现的数据。
3. 小绿书标题必须 <= 18 个字符（含标点，符合微信小绿书 <=20 字规范）。`;

  const userPrompt = `请针对以下议题集群（${cluster.resonanceCount} 个对标号共振，领域：${cluster.crossDomains.join(" / ")}，当前启发式分：${cluster.score}）输出深度拆解 JSON：

主议题：${cluster.title}

原标杆样本：
${sourceDigest}

请返回 JSON 结构：
{
  "summary": "合并事实提炼（60-110字，直接说清发生了什么、涉及哪些核心对象/数字）",
  "whyHot": "爆点评估（40-80字，解释为何引发多号共振或高收藏潜力）",
  "differentiationAngle": "建议差异化切入角（50-90字，指出标杆号普遍漏掉了什么角度、我方怎么做出信息增量）",
  "hookFormula": "一句话爆款钩子公式（例如：反常识痛点 + 数据对比 + 可执行清单）",
  "rewriteTitles": [
    { "type": "小绿书", "title": "<=18字真实钩子标题" },
    { "type": "公众号", "title": "公众号深度爆款标题（18-30字）" },
    { "type": "短视频", "title": "前3秒口播钩子标题" }
  ]
}`;

  const { data, meta } = await callUnifiedLlmJson<{
    summary?: string;
    whyHot?: string;
    differentiationAngle?: string;
    hookFormula?: string;
    rewriteTitles?: Array<{ type?: string; title?: string }>;
  }>({
    systemPrompt,
    userPrompt,
    tier: "fast",
    temperature: 0.45,
    maxTokens: 1600,
  });

  const normalizedTitles: BenchmarkRewriteTitle[] = (data.rewriteTitles || [])
    .filter((t) => t?.title?.trim())
    .slice(0, 3)
    .map((t) => {
      const tp: "小绿书" | "公众号" | "短视频" =
        t.type === "小绿书" || t.type === "公众号" || t.type === "短视频"
          ? t.type
          : "公众号";
      const cleanTitle =
        tp === "小绿书"
          ? truncateCodePoints(t.title!.trim(), 18)
          : t.title!.trim();
      return { type: tp, title: cleanTitle };
    });

  const enrichment: BenchmarkAiEnrichment = {
    summary: data.summary?.trim() || cluster.summary,
    whyHot: data.whyHot?.trim() || cluster.whyHot,
    differentiationAngle: data.differentiationAngle?.trim() || cluster.differentiationAngle,
    hookFormula: data.hookFormula?.trim() || cluster.hookFormula,
    rewriteTitles: normalizedTitles.length > 0 ? normalizedTitles : cluster.rewriteTitles,
    modelUsed: meta.modelUsed,
    updatedAt: new Date().toISOString(),
  };

  saveCacheEntry(getClusterCacheKey(cluster), enrichment);

  return {
    ...cluster,
    ...enrichment,
    aiEnhanced: true,
    aiModelUsed: enrichment.modelUsed,
    aiUpdatedAt: enrichment.updatedAt,
  };
}

export async function enrichTopClustersBatch(
  clusters: BenchmarkCluster[],
  maxCount = 3,
  onEach?: (updated: BenchmarkCluster, done: number, total: number) => void
): Promise<{ updatedCount: number; skippedCached: number }> {
  const uncached = clusters.filter((c) => !c.aiEnhanced).slice(0, maxCount);
  const skippedCached = Math.min(maxCount, clusters.filter((c) => c.aiEnhanced).length);
  let updatedCount = 0;

  for (let i = 0; i < uncached.length; i++) {
    try {
      const next = await enrichClusterWithAi(uncached[i]);
      updatedCount++;
      onEach?.(next, i + 1, uncached.length);
    } catch {
      onEach?.(uncached[i], i + 1, uncached.length);
    }
  }
  return { updatedCount, skippedCached };
}

// ==================== 6. 战报 KPI、领域分布与矩阵健康度 ====================

export function computeDailyBriefStats(
  clusters: BenchmarkCluster[],
  allCleaned: CleanedBenchmarkItem[]
): DailyBriefStats {
  const resonanceClusterCount = clusters.filter((c) => c.resonanceCount >= 2).length;
  const sTierCount = clusters.filter((c) => c.tier === "S").length;
  const stickerFitCount = clusters.filter((c) => c.formats.includes("小绿书/贴图")).length;
  const noiseCount = allCleaned.filter((i) => i.isNoise).length;
  const totalRawCount = allCleaned.length;
  const compressionRate =
    totalRawCount > 0 ? Math.round(((totalRawCount - clusters.length) / totalRawCount) * 100) : 0;

  const topCluster = clusters[0];
  let headline = "暂未发现高密度共振议题，建议点击「智能刷新 & 聚类」更新对标样本。";
  if (topCluster) {
    if (resonanceClusterCount > 0) {
      headline = `今日主线聚焦「${topCluster.title.slice(0, 26)}${
        topCluster.title.length > 26 ? "…" : ""
      }」等 ${resonanceClusterCount} 个多号共振议题，已帮你从 ${totalRawCount} 条原始抓取压缩出 ${sTierCount} 个 S 级必做切口。`;
    } else {
      headline = `已从 ${totalRawCount} 条样本中降噪 ${noiseCount} 条并聚合成 ${clusters.length} 个独立议题，当前最高潜切口来自「${topCluster.domain}」：${topCluster.title.slice(0, 28)}。`;
    }
  }

  return {
    headline,
    resonanceClusterCount,
    sTierCount,
    stickerFitCount,
    noiseCount,
    totalRawCount,
    compressionRate,
  };
}

export function computeDomainSignals(
  feeds: CustomFeed[],
  mutedSet: Set<number>,
  cleanedActiveItems: CleanedBenchmarkItem[],
  clusters: BenchmarkCluster[]
): DomainSignalSummary[] {
  const map = new Map<string, DomainSignalSummary>();

  for (const f of feeds) {
    const dom = f.category || "其他订阅";
    const entry = map.get(dom) || {
      domain: dom,
      accountCount: 0,
      activeAccountCount: 0,
      clusterCount: 0,
      multiResonanceCount: 0,
      cleanArticleCount: 0,
      hasHotSignal: false,
    };
    entry.accountCount++;
    map.set(dom, entry);
  }

  const activeFeedsByDomain = new Map<string, Set<string>>();
  for (const item of cleanedActiveItems) {
    if (item.isNoise) continue;
    const dom = item.domain || "其他订阅";
    const entry = map.get(dom) || {
      domain: dom,
      accountCount: 0,
      activeAccountCount: 0,
      clusterCount: 0,
      multiResonanceCount: 0,
      cleanArticleCount: 0,
      hasHotSignal: false,
    };
    entry.cleanArticleCount++;
    map.set(dom, entry);
    const accSet = activeFeedsByDomain.get(dom) || new Set<string>();
    accSet.add(item.authorKey);
    activeFeedsByDomain.set(dom, accSet);
  }

  for (const [dom, accSet] of activeFeedsByDomain.entries()) {
    const entry = map.get(dom);
    if (entry) entry.activeAccountCount = accSet.size;
  }

  for (const c of clusters) {
    for (const dom of c.crossDomains) {
      const entry = map.get(dom);
      if (!entry) continue;
      entry.clusterCount++;
      if (c.resonanceCount >= 2) {
        entry.multiResonanceCount++;
        entry.hasHotSignal = true;
      }
      if (c.tier === "S") entry.hasHotSignal = true;
    }
  }

  // Ensure muted-only accounts are still visible in accountCount
  void mutedSet;

  return Array.from(map.values()).sort((a, b) => {
    if (b.multiResonanceCount !== a.multiResonanceCount) {
      return b.multiResonanceCount - a.multiResonanceCount;
    }
    return b.cleanArticleCount - a.cleanArticleCount;
  });
}

export function computeMatrixHealth(
  feeds: CustomFeed[],
  itemsByFeed: Record<number, RawItem[]>,
  mutedSet: Set<number>,
  clusters: BenchmarkCluster[]
): MatrixAccountHealth[] {
  const multiClusters = clusters.filter((c) => c.resonanceCount >= 2);
  const totalMulti = Math.max(1, multiClusters.length);
  const clusterAccounts = multiClusters.map(
    (c) => new Set(c.sources.map((s) => s.account.toLowerCase()))
  );

  return feeds
    .map((feed) => {
      const rawList = itemsByFeed[feed.id] || [];
      const cleaned = cleanAndTagBenchmarkItems(rawList);
      const isMuted = mutedSet.has(feed.id);
      const cleanCount = cleaned.filter((i) => !i.isNoise).length;
      const recent7dCount = cleaned.filter((i) => !i.isNoise && i.recencyHours <= 168).length;
      const noiseCount = cleaned.filter((i) => i.isNoise).length;
      const placeholderCount = cleaned.filter((i) => i.noiseReason === "系统占位提示语").length;
      const duplicateCount = cleaned.filter((i) => i.noiseReason === "高度重复抓取").length;

      const feedNameLow = feed.name.trim().toLowerCase();
      let resonanceClusterCount = 0;
      if (!isMuted) {
        for (const accSet of clusterAccounts) {
          if (accSet.has(feedNameLow)) resonanceClusterCount++;
        }
      }
      const resonanceRate =
        multiClusters.length > 0 ? Math.round((resonanceClusterCount / totalMulti) * 100) : 0;

      let status: MatrixHealthStatus = "healthy";
      let statusLabel = "健康活跃";
      let diagnosis = `近 7 日有效产出 ${recent7dCount} 篇，参与 ${resonanceClusterCount} 个多号共振议题。`;

      if (isMuted) {
        status = "muted";
        statusLabel = "已静音";
        diagnosis = "已暂时静音，其样本不会进入主情报雷达与共振计算，可随时恢复。";
      } else if (rawList.length === 0) {
        status = "idle";
        statusLabel = "0篇待检";
        diagnosis = "尚未拉取到样本，建议点击「单号重测」或检查 RSS/WeWe-RSS 通道。";
      } else if (cleanCount === 0 && placeholderCount > 0) {
        status = "noisy";
        statusLabel = "含占位噪音";
        diagnosis = `仅抓到 ${placeholderCount} 条系统占位提示语，暂无有效正文，建议配置 WeWe-RSS 或手动粘贴爆文。`;
      } else if (placeholderCount > 0 || (noiseCount > 0 && noiseCount >= cleanCount)) {
        status = "noisy";
        statusLabel = "含占位噪音";
        diagnosis = `有效 ${cleanCount} 篇，自动折叠噪音 ${noiseCount} 条（占位 ${placeholderCount} / 重复 ${duplicateCount}）。`;
      } else if (recent7dCount === 0 && cleanCount > 0) {
        status = "idle";
        statusLabel = "近7日零更";
        diagnosis = `共有历史样本 ${cleanCount} 篇，但近 7 日无新更新，可点击「单号重测」核查。`;
      }

      const isHighYield = !isMuted && recent7dCount >= 3 && cleanCount >= 3 && placeholderCount === 0;

      return {
        feed,
        isMuted,
        totalRawCount: rawList.length,
        cleanCount,
        recent7dCount,
        noiseCount,
        placeholderCount,
        duplicateCount,
        resonanceClusterCount,
        resonanceRate,
        status,
        statusLabel,
        diagnosis,
        isHighYield,
      };
    })
    .sort((a, b) => {
      const rank = (s: MatrixHealthStatus) =>
        s === "healthy" ? 0 : s === "noisy" ? 1 : s === "idle" ? 2 : 3;
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      return b.recent7dCount - a.recent7dCount;
    });
}

export function buildClusterMarkdownBrief(cluster: BenchmarkCluster): string {
  const titles = cluster.rewriteTitles
    .map((t) => `- [${t.type}] ${t.title}`)
    .join("\n");
  const refs = cluster.sources
    .map(
      (s, idx) =>
        `${idx + 1}. **${s.account}**（${s.domain} · ${s.stance}）— [${s.title}](${s.url || "#"})`
    )
    .join("\n");

  return `# ${cluster.title}

- **评级 / 分值**：${cluster.tier} 级（${cluster.score} 分：共振 ${cluster.scoreBreakdown.resonance} + 跨领域 ${cluster.scoreBreakdown.crossDomain} + 图文 ${cluster.scoreBreakdown.visualFormat} + 时效 ${cluster.scoreBreakdown.recency}）
- **共振规模**：${cluster.resonanceCount} 个对标号 / ${cluster.sources.length} 篇样本
- **领域分布**：${cluster.crossDomains.join(" × ")}
- **适配形式**：${cluster.formats.join(" / ")}

## 合并事实提炼
${cluster.summary}

## 爆点评估
${cluster.whyHot}

## 建议差异化切入角
${cluster.differentiationAngle}

## 爆款钩子公式
${cluster.hookFormula}

## 改写标题候选
${titles}

## 关联原标杆样本对比
${refs}
`;
}
