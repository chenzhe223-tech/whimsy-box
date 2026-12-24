import {
  BENCHMARK_DOMAINS,
  findBenchmarkPresetByName,
} from "../data/benchmarkAccounts";
import type { CustomFeed, RawItem, TopicCluster } from "../types/api";
import {
  callUnifiedLlmJson,
  isLlmConfigured,
  type LlmProviderId,
} from "./llmClient";
import { formatClustersForThinkTankPrompt } from "./trendGrowthEngine";
import { rankItemsByViralGoal, VIRAL_GOAL_ORDER_DEFAULT } from "./viralEngine";

// ==================== Types ====================

export interface PlaybookRule {
  id: string;
  type: "do" | "dont";
  domain: string;
  rule: string;
  evidence: string;
  enabled: boolean;
  createdAt: string;
}

export interface ResonanceCluster {
  keyword: string;
  accounts: string[];
  domains: string[];
  articleCount: number;
  samples: Array<{ title: string; author: string; url: string; publishedAt: string | null }>;
  l1Matched: boolean;
}

export interface BlueOceanSignal {
  title: string;
  platform: string;
  category: string;
  hotScore: number;
  url: string;
  itemHash: string;
  reason: string;
}

export interface ResonanceAnalysis {
  scannedL2Count: number;
  scannedAccounts: number;
  convergences: ResonanceCluster[];
  blueOceans: BlueOceanSignal[];
  domainCounts: Record<string, number>;
}

export interface AdvisorTitleCandidate {
  direction: string;
  headline: string;
}

export interface AdvisorTopicIdea {
  title: string;
  domain: string;
  brandTrack: "A" | "B";
  priority: "S" | "A" | "B";
  recommendedFormat: string;
  whyNow: string;
  benchmarkAnglesUsed: string[];
  differentiatedAngle: string;
  growthStrategy?: string;
  titleCandidates: AdvisorTitleCandidate[];
  factAnchors: string[];
  viralPotential: {
    save: number;
    share: number;
    like: number;
    reach: number;
    empathy: number;
  };
}

export interface ThinkTankAdvisorReport {
  id: string;
  generatedAt: string;
  domain: string;
  focusNote: string;
  executiveVerdict?: string;
  marketPulse: string;
  crossSignalInsights?: string[];
  benchmarkPatterns: string[];
  recommendations: AdvisorTopicIdea[];
  dataSourcesUsed?: {
    l1Count: number;
    viralCount: number;
    trendClusterCount: number;
    l2Count: number;
    activeRuleCount: number;
    deepThinking: boolean;
    searchGrounded: boolean;
  };
  citations?: Array<{ title: string; url: string }>;
  providerUsed: LlmProviderId | "local";
  modelUsed: string;
  estimatedUsd: number;
  fallbackNotice?: string;
}

export type ExternalAiToolId = "gemini" | "chatgpt" | "antigravity" | "davylab_studio";
export type ProductionFormatId = "wechat_article" | "wechat_sticker" | "short_video";

export interface EvalDimensionScore {
  key: string;
  label: string;
  score: number;
  comment: string;
}

export interface EvalRewriteProposal {
  direction: string;
  headline: string;
  angle: string;
}

export interface TopicEvaluationRecord {
  id: string;
  createdAt: string;
  candidateTitle: string;
  candidateAngle: string;
  domain: string;
  targetFormat: string;
  overallScore: number;
  verdict: "go" | "pivot" | "drop";
  verdictSummary: string;
  brandTrack: "A" | "B";
  dimensions: EvalDimensionScore[];
  benchmarkComparison: string;
  risks: string[];
  rewriteProposals: EvalRewriteProposal[];
  mustVerifyFacts: string[];
  appliedPlaybookNotes: string[];
  providerUsed: LlmProviderId | "local";
  modelUsed: string;
  estimatedUsd: number;
  fallbackNotice?: string;
}

export interface PublishedTopicMetricsInput {
  title: string;
  domain: string;
  format: string;
  publishedDate: string;
  url?: string;
  reads: number;
  shares: number;
  saves: number;
  likes: number;
  newFollowers: number;
  selfNotes?: string;
}

export interface RetrospectiveRecord {
  id: string;
  createdAt: string;
  input: PublishedTopicMetricsInput;
  performanceTier: "hit" | "solid" | "underperformed";
  ratios: {
    shareRatePct: number;
    saveRatePct: number;
    likeRatePct: number;
    followerRatePct: number;
  };
  diagnosisSummary: string;
  whatWorked: string[];
  whatMissed: string[];
  benchmarkGapAnalysis: string;
  nextTimeActions: string[];
  extractedRules: Array<{
    type: "do" | "dont";
    domain: string;
    rule: string;
    evidence: string;
  }>;
  providerUsed: LlmProviderId | "local";
  modelUsed: string;
  estimatedUsd: number;
  fallbackNotice?: string;
}

// ==================== Storage Keys & Persistence ====================

const PLAYBOOK_KEY = "meridian_think_tank_playbook_v1";
const ADVISOR_KEY = "meridian_think_tank_advisor_v1";
const EVALS_KEY = "meridian_think_tank_evals_v1";
const RETROS_KEY = "meridian_think_tank_retros_v1";

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function loadPlaybookRules(): PlaybookRule[] {
  return safeReadJson<PlaybookRule[]>(PLAYBOOK_KEY, []);
}

export function savePlaybookRules(rules: PlaybookRule[]): void {
  safeWriteJson(PLAYBOOK_KEY, rules.slice(0, 80));
}

export function addPlaybookRules(
  incoming: Array<{ type: "do" | "dont"; domain: string; rule: string; evidence: string }>
): PlaybookRule[] {
  const existing = loadPlaybookRules();
  const seen = new Set(existing.map((r) => `${r.type}|${r.rule.trim().toLowerCase()}`));
  const nowIso = new Date().toISOString();
  const created: PlaybookRule[] = [];
  for (const item of incoming) {
    const ruleText = item.rule.trim();
    if (!ruleText) continue;
    const key = `${item.type}|${ruleText.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    created.push({
      id: `pb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: item.type,
      domain: item.domain || "全领域",
      rule: ruleText,
      evidence: item.evidence.trim(),
      enabled: true,
      createdAt: nowIso,
    });
  }
  const merged = [...created, ...existing].slice(0, 80);
  savePlaybookRules(merged);
  return merged;
}

export function loadLatestAdvisorReport(): ThinkTankAdvisorReport | null {
  return safeReadJson<ThinkTankAdvisorReport | null>(ADVISOR_KEY, null);
}

export function saveLatestAdvisorReport(report: ThinkTankAdvisorReport): void {
  safeWriteJson(ADVISOR_KEY, report);
}

export function loadEvaluationHistory(): TopicEvaluationRecord[] {
  return safeReadJson<TopicEvaluationRecord[]>(EVALS_KEY, []);
}

export function saveEvaluationRecord(record: TopicEvaluationRecord): TopicEvaluationRecord[] {
  const next = [record, ...loadEvaluationHistory().filter((r) => r.id !== record.id)].slice(0, 30);
  safeWriteJson(EVALS_KEY, next);
  return next;
}

export function deleteEvaluationRecord(id: string): TopicEvaluationRecord[] {
  const next = loadEvaluationHistory().filter((r) => r.id !== id);
  safeWriteJson(EVALS_KEY, next);
  return next;
}

export function loadRetrospectiveHistory(): RetrospectiveRecord[] {
  return safeReadJson<RetrospectiveRecord[]>(RETROS_KEY, []);
}

export function saveRetrospectiveRecord(record: RetrospectiveRecord): RetrospectiveRecord[] {
  const next = [record, ...loadRetrospectiveHistory().filter((r) => r.id !== record.id)].slice(0, 30);
  safeWriteJson(RETROS_KEY, next);
  return next;
}

export function deleteRetrospectiveRecord(id: string): RetrospectiveRecord[] {
  const next = loadRetrospectiveHistory().filter((r) => r.id !== id);
  safeWriteJson(RETROS_KEY, next);
  return next;
}

// ==================== Resonance & Blue-Ocean Scanner (Zero Cost) ====================

const STOP_WORDS = new Set([
  "微信", "公众", "公众号", "文章", "今天", "最新", "重磅", "如何", "为什么", "什么",
  "中国", "我们", "一个", "这个", "那个", "开始", "发布", "曝光", "回应", "正式",
  "终于", "真的", "到底", "可以", "不是", "没有", "已经", "全面", "深度", "报告",
  "评测", "推荐", "榜单", "研究", "观察", "分析", "解读", "故事", "视频", "图文",
  "the", "and", "for", "with", "from", "that", "this", "into", "about", "your",
]);

function extractTopicTokens(text: string): string[] {
  const tokens = new Set<string>();
  const clean = (text || "").replace(/[《》「」【】“”"'()（）\[\]：:，,。！？!?/\\|·\-—]/g, " ");

  // English / model / brand tokens (e.g. DeepSeek, Gemini, OpenAI, GPT, Claude, Agent, Apple, EV)
  const latinMatches = clean.match(/[A-Za-z][A-Za-z0-9.+-]{2,18}/g) || [];
  for (const m of latinMatches) {
    const low = m.toLowerCase();
    if (!STOP_WORDS.has(low) && !/^\d+$/.test(low)) {
      tokens.add(m.length <= 5 ? m.toUpperCase() : m);
    }
  }

  // Chinese high-signal 2~4 char phrases split by whitespace/punctuation
  const zhChunks = clean.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const chunk of zhChunks) {
    if (chunk.length <= 4) {
      if (!STOP_WORDS.has(chunk)) tokens.add(chunk);
    } else {
      for (let i = 0; i <= chunk.length - 2; i += 2) {
        const bi = chunk.slice(i, i + 2);
        if (bi.length === 2 && !STOP_WORDS.has(bi)) tokens.add(bi);
      }
      if (chunk.length >= 3) {
        const tri = chunk.slice(0, 3);
        if (!STOP_WORDS.has(tri)) tokens.add(tri);
      }
    }
  }
  return Array.from(tokens);
}

export function analyzeBenchmarkResonance(
  feeds: CustomFeed[],
  l2Items: RawItem[],
  l1Items: RawItem[],
  domainFilter: string = "全部领域"
): ResonanceAnalysis {
  const scopedL2 =
    domainFilter === "全部领域"
      ? l2Items
      : l2Items.filter((i) => (i.category || i.sub_sector) === domainFilter);

  const domainCounts: Record<string, number> = {};
  const accountSet = new Set<string>();
  for (const item of l2Items) {
    const dom = item.category || "未分类";
    domainCounts[dom] = (domainCounts[dom] || 0) + 1;
    if (item.author) accountSet.add(item.author);
  }

  const l1AllText = l1Items.map((i) => i.title.toLowerCase()).join(" ");

  // Build inverted index: keyword -> Map<accountName, sample>
  const tokenMap = new Map<
    string,
    {
      accounts: Set<string>;
      domains: Set<string>;
      samples: Array<{ title: string; author: string; url: string; publishedAt: string | null }>;
    }
  >();

  for (const item of scopedL2) {
    const author = (item.author || "未知账号").trim();
    const tokens = extractTopicTokens(item.title);
    for (const tok of tokens) {
      if (tok.length < 2) continue;
      let entry = tokenMap.get(tok);
      if (!entry) {
        entry = { accounts: new Set(), domains: new Set(), samples: [] };
        tokenMap.set(tok, entry);
      }
      entry.accounts.add(author);
      if (item.category) entry.domains.add(item.category);
      if (entry.samples.length < 5 && !entry.samples.some((s) => s.title === item.title)) {
        entry.samples.push({
          title: item.title,
          author,
          url: item.url,
          publishedAt: item.published_at || item.fetched_at,
        });
      }
    }
  }

  const convergences: ResonanceCluster[] = [];
  for (const [keyword, entry] of tokenMap.entries()) {
    if (entry.accounts.size < 2) continue;
    convergences.push({
      keyword,
      accounts: Array.from(entry.accounts),
      domains: Array.from(entry.domains),
      articleCount: entry.samples.length,
      samples: entry.samples,
      l1Matched: l1AllText.includes(keyword.toLowerCase()),
    });
  }

  convergences.sort(
    (a, b) =>
      b.accounts.length - a.accounts.length ||
      Number(b.l1Matched) - Number(a.l1Matched) ||
      b.articleCount - a.articleCount
  );

  // Deduplicate overlapping keywords pointing to the exact same articles
  const dedupedConvergences: ResonanceCluster[] = [];
  const seenSampleSig = new Set<string>();
  for (const c of convergences) {
    const sig = c.samples
      .map((s) => s.title.slice(0, 12))
      .sort()
      .join("|");
    if (seenSampleSig.has(sig)) continue;
    seenSampleSig.add(sig);
    dedupedConvergences.push(c);
    if (dedupedConvergences.length >= 10) break;
  }

  // Blue-ocean scan: high-heat L1 items NOT yet covered by L2 benchmark accounts
  const l2Haystack = scopedL2.map((i) => `${i.title} ${i.summary}`).join(" ").toLowerCase();
  const blueOceans: BlueOceanSignal[] = [];
  const topL1 = [...l1Items]
    .filter((i) => i.hot_score >= 76 && i.title.length >= 6)
    .sort((a, b) => b.hot_score - a.hot_score)
    .slice(0, 40);

  for (const item of topL1) {
    const toks = extractTopicTokens(item.title).filter((t) => t.length >= 2);
    if (toks.length === 0) continue;
    const hitCount = toks.filter((t) => l2Haystack.includes(t.toLowerCase())).length;
    if (hitCount === 0) {
      blueOceans.push({
        title: item.title,
        platform: item.platform,
        category: item.category,
        hotScore: item.hot_score,
        url: item.url,
        itemHash: item.item_hash,
        reason:
          scopedL2.length > 0
            ? `L1 热度 ${item.hot_score.toFixed(0)}，当前对标号样本中尚未出现同题深挖`
            : `L1 热度 ${item.hot_score.toFixed(0)}（建议先刷新对标账号以交叉验证空窗）`,
      });
      if (blueOceans.length >= 6) break;
    }
  }

  return {
    scannedL2Count: scopedL2.length,
    scannedAccounts: Math.max(accountSet.size, feeds.length),
    convergences: dedupedConvergences,
    blueOceans,
    domainCounts,
  };
}

// ==================== Shared Prompt Helpers ====================

function formatActivePlaybookForPrompt(rules: PlaybookRule[], domain: string): string {
  const active = rules.filter(
    (r) => r.enabled && (domain === "全部领域" || r.domain === "全领域" || r.domain === domain)
  );
  if (active.length === 0) {
    return "（暂无历史复盘沉淀规则，请按 DAVYLAB 证据优先与高收藏/高转发标准执行）";
  }
  return active
    .slice(0, 14)
    .map(
      (r, i) =>
        `${i + 1}. [${r.type === "do" ? "✅ 有效经验" : "❌ 避坑红线"}][${r.domain}] ${r.rule}${r.evidence ? `（依据：${r.evidence}）` : ""}`
    )
    .join("\n");
}

function formatL2SamplesForPrompt(items: RawItem[], limit = 28): string {
  if (items.length === 0) return "（当前未抓取到对标账号近期样本）";
  return items
    .slice(0, limit)
    .map((it, idx) => {
      const preset = findBenchmarkPresetByName(it.author || "");
      const tag = preset ? `|基因:${preset.signatureAngles.join("/")}` : "";
      const excerpt = (it.summary || "").replace(/\s+/g, " ").slice(0, 140);
      return `${idx + 1}. [${it.category}][${it.author}${tag}] 《${it.title}》 — ${excerpt}`;
    })
    .join("\n");
}

function formatL1SamplesForPrompt(items: RawItem[], limit = 16): string {
  if (items.length === 0) return "（暂无 L1 全网热榜样本）";
  return [...items]
    .sort((a, b) => b.hot_score - a.hot_score)
    .slice(0, limit)
    .map((it, idx) => `${idx + 1}. [${it.platform}/${it.category}|热度${it.hot_score.toFixed(0)}] ${it.title}`)
    .join("\n");
}

function formatViralPicksForPrompt(items: RawItem[], limit = 10): string {
  if (items.length === 0) return "（暂无爆款引擎候选数据）";
  const ranked = rankItemsByViralGoal(items, "composite", VIRAL_GOAL_ORDER_DEFAULT).slice(0, limit);
  return ranked
    .map((entry, idx) => {
      const s = entry.profile.scores;
      return (
        `${idx + 1}. [${entry.item.platform}/${entry.item.category}|爆款综合${entry.profile.compositeScore.toFixed(0)}|主攻:${entry.profile.primaryGoal}] ${entry.item.title}\n` +
        `   传播分: 流量${s.reach}/转发${s.share}/收藏${s.save}/点赞${s.like} | 原型:${entry.profile.archetype}`
      );
    })
    .join("\n");
}

function inferBrandTrackForDomain(domain: string): "A" | "B" {
  const found = BENCHMARK_DOMAINS.find((d) => d.id === domain);
  return found ? found.brandTrack : "B";
}

function clampScore(v: unknown, fallback = 70): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// ==================== 1. AI 指导选题 (Topic Advisor · 四源情报 + Gemini Neon 深思) ====================

export async function generateTopicAdvisorBrief(params: {
  domain: string;
  l2Items: RawItem[];
  l1Items: RawItem[];
  trendClusters?: TopicCluster[];
  focusNote?: string;
  playbookRules: PlaybookRule[];
  resonance: ResonanceAnalysis;
  useDeepThinking?: boolean;
  enableSearchGrounding?: boolean;
}): Promise<ThinkTankAdvisorReport> {
  const {
    domain,
    l2Items,
    l1Items,
    trendClusters = [],
    focusNote = "",
    playbookRules,
    resonance,
    useDeepThinking = true,
    enableSearchGrounding = false,
  } = params;
  const scopedL2 =
    domain === "全部领域"
      ? l2Items
      : l2Items.filter((i) => (i.category || i.sub_sector) === domain);

  if (!isLlmConfigured()) {
    throw new Error("尚未配置 AI 引擎（Gemini 4 Neon 或 DeepSeek），请先点击顶部「AI 引擎」完成配置。");
  }

  const convergenceText =
    resonance.convergences.length > 0
      ? resonance.convergences
          .slice(0, 6)
          .map(
            (c) =>
              `- 「${c.keyword}」：${c.accounts.join("、")}（共 ${c.accounts.length} 个号共振${c.l1Matched ? "，且 L1 热榜同步爆发" : ""}）`
          )
          .join("\n")
      : "（当前未检测到多号同词共振）";

  const blueOceanText =
    resonance.blueOceans.length > 0
      ? resonance.blueOceans
          .slice(0, 5)
          .map((b) => `- [${b.platform}|热度${b.hotScore.toFixed(0)}] ${b.title}`)
          .join("\n")
      : "（暂无明显蓝海空窗）";

  const viralRanked = rankItemsByViralGoal(l1Items, "composite", VIRAL_GOAL_ORDER_DEFAULT).slice(0, 10);
  const activeRuleCount = playbookRules.filter(
    (r) => r.enabled && (domain === "全部领域" || r.domain === "全领域" || r.domain === domain)
  ).length;

  const systemPrompt = `你是 DAVYLAB（母品牌口号：把想法，做成能用的工具）的首席总编兼选题智囊团深思大脑。
你的任务：综合分析情报雷达抓取的【实时热点】【爆款高潜候选】【五维趋势 2.0（态势五维 × 五高传播潜能）】与【对标公众号矩阵样本及作者历史复盘规则】，经深度推理后输出可直接指导生产的研判结论、S/A 级选题建议与五高传播打法。

核心硬规：
1. 事实严谨红线：严禁编造对标账号没写过的文章或虚构数据；事实与观点严格分开，缺数据时必须写入 factAnchors 提醒动笔前核查。
2. DAVYLAB 品牌 A/B 分流：
   - 方案 A（Archival Monograph Lab）：AI 探索、学习、创造、工作流、科技应用、自有工具与海外一手技术。
   - 方案 B（Personal Identity）：财经商业、国际贸易、消费研究、知识科普、社会观察、旅行与公开个人手记。
3. 标题红线：微信小绿书发布标题及封面主标题均不得超过 20 个字符（含标点、数字、字母与空格，优先 12-18 字符），禁止标题党与夸大。
4. 五高爆款闭环：每个推荐选题必须兼顾并拆解【高收藏（清单/数据表/SOP）、高点赞（反差/干货认同）、高流量（黄金窗口/大众搜索词）、高转发（社交货币/利他提醒）、高共鸣（普通人切身利益体感）】。
5. 必须严格返回合法、完整的纯 JSON 对象，不要输出任何额外说明或多余文本。`;

  const userPrompt = `【研判范围】${domain}
【用户特别关注方向】${focusNote.trim() || "无特别指定，请基于四源情报交叉研判出今日最高势能选题"}

【1. 五维趋势 2.0 雷达（态势五维 × 五高传播潜能 · 共 ${trendClusters.length} 簇，展示前 10）】
${formatClustersForThinkTankPrompt(trendClusters, 10)}

【2. 情报雷达 · 爆款高潜榜（Top ${viralRanked.length}）】
${formatViralPicksForPrompt(l1Items, 10)}

【3. 情报雷达 · 实时热点全网热榜（共 ${l1Items.length} 条，展示前 16）】
${formatL1SamplesForPrompt(l1Items, 16)}

【4. 对标公众号矩阵与共振信号（扫描 ${scopedL2.length} 篇标杆样本）】
- 多号共振：
${convergenceText}
- L1 热榜蓝海空窗：
${blueOceanText}
- 对标样本节选（前 22 条）：
${formatL2SamplesForPrompt(scopedL2, 22)}

【5. 作者历史复盘沉淀规则库（已启用 ${activeRuleCount} 条）】
${formatActivePlaybookForPrompt(playbookRules, domain)}

请经深度思考后，输出严格 JSON，Schema 如下：
{
  "executiveVerdict": "140字以内，总编核心研判结论：明确指出今天最值得重仓的 1~2 条主线、为什么现在出手以及应主动避开的红海陷阱",
  "marketPulse": "100字以内，概括实时热点、五维趋势与对标号风向的整体脉搏",
  "crossSignalInsights": [
    "3~4条跨源交叉验证发现（例如：哪个五维黄金窗口话题正在热榜起势但对标号尚未深挖；或哪类高收藏/高共鸣打法正在起量）"
  ],
  "benchmarkPatterns": ["提炼 3 条对标账号近期正在用的高频爆款切口或叙事规律（须基于上述真实样本）"],
  "recommendations": [
    {
      "title": "可执行选题工作标题",
      "domain": "所属领域（如 AI前沿 / 财经商业）",
      "brandTrack": "A 或 B",
      "priority": "S 或 A 或 B",
      "recommendedFormat": "公众号长文 / 公众号小绿书(3:4贴图) / 短视频分镜",
      "whyNow": "为什么现在做？明确引用触发该选题的五维趋势窗口、热榜、爆款信号或对标号依据",
      "benchmarkAnglesUsed": ["对标大号已经写过的角度1", "角度2"],
      "differentiatedAngle": "DAVYLAB 的差异化切口（如何避免同质化，体现工具/数据/实测/结构化价值）",
      "growthStrategy": "100字以内，具体说明本篇如何拿下高收藏（什么清单/表）、高转发（给谁看/什么社交货币）、高共鸣（切中普通人哪个真实痛点）与高流量",
      "titleCandidates": [
        { "direction": "数据事实向", "headline": "严格<=20字的主标题" },
        { "direction": "实用收藏向", "headline": "严格<=20字的主标题" },
        { "direction": "情绪共鸣向", "headline": "严格<=20字的主标题" }
      ],
      "factAnchors": ["动笔前必须查证的具体数据/官方文件/实测指标1", "指标2", "指标3"],
      "viralPotential": { "save": 88, "like": 82, "reach": 86, "share": 84, "empathy": 85 }
    }
  ]
}
请输出 4 个高质量差异化选题（recommendations 长度 3~5）。`;

  const { data, meta } = await callUnifiedLlmJson<{
    executiveVerdict?: string;
    marketPulse?: string;
    crossSignalInsights?: string[];
    benchmarkPatterns?: string[];
    recommendations?: Partial<AdvisorTopicIdea>[];
  }>({
    systemPrompt,
    userPrompt,
    tier: useDeepThinking ? "reasoning" : "fast",
    thinkingLevel: useDeepThinking ? "high" : "medium",
    enableSearchGrounding,
    temperature: 0.35,
  });

  const recs: AdvisorTopicIdea[] = (Array.isArray(data.recommendations) ? data.recommendations : [])
    .filter((r) => Boolean(r && r.title))
    .slice(0, 5)
    .map((r) => {
      const dom = String(r.domain || (domain === "全部领域" ? "AI前沿" : domain));
      return {
        title: String(r.title || "").trim(),
        domain: dom,
        brandTrack: r.brandTrack === "A" || r.brandTrack === "B" ? r.brandTrack : inferBrandTrackForDomain(dom),
        priority: r.priority === "S" || r.priority === "A" || r.priority === "B" ? r.priority : "A",
        recommendedFormat: String(r.recommendedFormat || "公众号长文"),
        whyNow: String(r.whyNow || "").trim(),
        benchmarkAnglesUsed: Array.isArray(r.benchmarkAnglesUsed)
          ? r.benchmarkAnglesUsed.map((x) => String(x)).filter(Boolean)
          : [],
        differentiatedAngle: String(r.differentiatedAngle || "").trim(),
        growthStrategy: String(r.growthStrategy || "").trim(),
        titleCandidates: Array.isArray(r.titleCandidates)
          ? r.titleCandidates
              .filter((c) => c && c.headline)
              .slice(0, 3)
              .map((c) => ({
                direction: String(c.direction || "备选方向"),
                headline: String(c.headline || "").trim(),
              }))
          : [],
        factAnchors: Array.isArray(r.factAnchors)
          ? r.factAnchors.map((x) => String(x)).filter(Boolean)
          : [],
        viralPotential: {
          save: clampScore(r.viralPotential?.save, 80),
          share: clampScore(r.viralPotential?.share, 78),
          like: clampScore(r.viralPotential?.like, 76),
          reach: clampScore(r.viralPotential?.reach, 80),
          empathy: clampScore(r.viralPotential?.empathy, 79),
        },
      };
    });

  const report: ThinkTankAdvisorReport = {
    id: `adv_${Date.now()}`,
    generatedAt: new Date().toISOString(),
    domain,
    focusNote,
    executiveVerdict: String(data.executiveVerdict || data.marketPulse || "已完成四源情报综合深思研判。"),
    marketPulse: String(data.marketPulse || "已基于当前情报雷达与对标样本完成风向研判。"),
    crossSignalInsights: Array.isArray(data.crossSignalInsights)
      ? data.crossSignalInsights.map((x) => String(x)).filter(Boolean)
      : [],
    benchmarkPatterns: Array.isArray(data.benchmarkPatterns)
      ? data.benchmarkPatterns.map((x) => String(x)).filter(Boolean)
      : [],
    recommendations: recs,
    dataSourcesUsed: {
      l1Count: l1Items.length,
      viralCount: viralRanked.length,
      trendClusterCount: trendClusters.length,
      l2Count: scopedL2.length,
      activeRuleCount,
      deepThinking: useDeepThinking,
      searchGrounded: Boolean(enableSearchGrounding && (meta.citations?.length || 0) > 0),
    },
    citations: meta.citations,
    providerUsed: meta.providerUsed,
    modelUsed: meta.modelUsed,
    estimatedUsd: meta.estimatedUsd,
    fallbackNotice: meta.fallbackNotice,
  };

  saveLatestAdvisorReport(report);
  return report;
}

// ==================== 1.5 研判简报 Markdown & 外部 AI 生产指令生成 ====================

export function buildAdvisorReportMarkdown(report: ThinkTankAdvisorReport): string {
  const lines: string[] = [
    `# MERIDIAN 智囊团深思研判简报 · ${report.domain}`,
    "",
    `- **生成时间**：${new Date(report.generatedAt).toLocaleString()}`,
    `- **研判引擎**：${report.modelUsed}（${report.providerUsed}）`,
    report.dataSourcesUsed
      ? `- **情报来源**：实时热点 ${report.dataSourcesUsed.l1Count} 条 ｜ 爆款候选 ${report.dataSourcesUsed.viralCount} 条 ｜ 五维趋势 ${report.dataSourcesUsed.trendClusterCount} 簇 ｜ 对标样本 ${report.dataSourcesUsed.l2Count} 篇 ｜ 规则库 ${report.dataSourcesUsed.activeRuleCount} 条`
      : "",
    report.focusNote ? `- **特别关注**：${report.focusNote}` : "",
    "",
    "## 一、总编深思研判结论",
    report.executiveVerdict || report.marketPulse,
    "",
    "### 大盘脉搏",
    report.marketPulse,
    "",
  ];

  if (report.crossSignalInsights && report.crossSignalInsights.length > 0) {
    lines.push("## 二、四源交叉验证发现");
    report.crossSignalInsights.forEach((item, i) => lines.push(`${i + 1}. ${item}`));
    lines.push("");
  }

  if (report.benchmarkPatterns.length > 0) {
    lines.push("## 三、对标公众号近期高频打法");
    report.benchmarkPatterns.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
    lines.push("");
  }

  lines.push("## 四、可执行选题建议（按优先级）");
  report.recommendations.forEach((idea, idx) => {
    const vp = idea.viralPotential;
    lines.push(
      `### ${idx + 1}. [${idea.priority}级 · DAVYLAB 方案${idea.brandTrack} · ${idea.recommendedFormat}] ${idea.title}`,
      `- **所属领域**：${idea.domain}`,
      `- **为何现在做**：${idea.whyNow}`,
      `- **避撞清单（对标已用）**：${idea.benchmarkAnglesUsed.join("；") || "无"}`,
      `- **DAVYLAB 差异化切口**：${idea.differentiatedAngle}`,
      idea.growthStrategy ? `- **五高爆款打法**：${idea.growthStrategy}` : "",
      `- **五高传播潜能**：收藏 ${vp.save} ｜ 点赞 ${vp.like} ｜ 流量 ${vp.reach} ｜ 转发 ${vp.share} ｜ 共鸣 ${vp.empathy ?? 78}`,
      `- **候选主标题（≤20字校核）**：`,
      ...idea.titleCandidates.map((tc) => `  - [${tc.direction}] ${tc.headline}`),
      `- **动笔前必查事实锚点**：`,
      ...idea.factAnchors.map((f) => `  - ${f}`),
      ""
    );
  });

  if (report.citations && report.citations.length > 0) {
    lines.push("## 五、联网实证参考链接");
    report.citations.forEach((c, i) => lines.push(`${i + 1}. [${c.title}](${c.url})`));
    lines.push("");
  }

  return lines.filter((l) => l !== "").join("\n");
}

export function buildExternalAiProductionPrompt(params: {
  report: ThinkTankAdvisorReport;
  idea?: AdvisorTopicIdea;
  targetTool: ExternalAiToolId;
  format: ProductionFormatId;
}): string {
  const { report, idea, targetTool, format } = params;
  const targetIdea = idea || report.recommendations[0];
  const track = targetIdea?.brandTrack || "B";
  const trackDesc =
    track === "A"
      ? "方案 A（Archival Monograph Lab V3.0 · 科技/AI/工作流/工具实测，深蓝+象牙白+克制暖金点缀）"
      : "方案 B（Personal Identity V4.1 · 财经/国际贸易/商业/科普/社会观察，温暖编辑部人文质感）";

  const toolHeaderMap: Record<ExternalAiToolId, string> = {
    gemini:
      "【交付目标：Google Gemini（请一次完成事实核查、正文/配图脚本或成品打包，不要停在提纲）】",
    chatgpt:
      "【交付目标：ChatGPT（请严格按 Markdown / 结构化素材规范输出，可直接导入 DAVYLAB Studio v3.0 0-Token 排版推送）】",
    antigravity:
      "【交付目标：Antigravity 本地 Agent（请核验事实、生成合规成品包并保存到 D:\\DAVYLAB_Sync\\Inbox，严禁自动群发）】",
    davylab_studio:
      "【交付目标：DAVYLAB Studio v3.0 0-Token 发文工作台（请输出标准 Markdown 成稿或 INKORA-note 贴图 JSON + 3:4 配图规范，仅保存草稿箱）】",
  };

  const formatSpecMap: Record<ProductionFormatId, string> = {
    wechat_article: [
      "1. 输出完整微信公众号深度长文（Markdown 格式），包含：主推标题（优先 12–18 字）+ 3 个备选标题 + 摘要（≤54字）+ 正文（小标题清晰、短段落、至少 1 张结构化数据对比表或 3 步实操清单）+ 结尾互动与 By DAVYLAB 署名。",
      "2. 给出 3~4 处正文配图位与英文生图/图表说明（2.35:1 封面 + 16:9/4:3 内页图），禁止在图内添加“AI示意图”等不必要水印。",
      "3. 开头直入事实与数据，禁止空泛寒暄与“底层逻辑/赋能/闭环”等 AI 套话。",
    ].join("\n"),
    wechat_sticker: [
      "1. 按「微信小绿书（贴图）」规范交付：默认 3:4 竖版（1080×1440），共 6 页独立画面（封面 + 4 页高密度正文图卡 + 尾页引导）。",
      "2. 发布主标题与封面主标题均严格 ≤ 20 个字符（含标点/数字/空格，优先 12–18 字符），另给 3 个备选方向标题。",
      "3. 尾页必须保留五项要素：收藏、转发、关注 DAVYLAB 公众号、官方二维码预留位（严禁 AI 伪造二维码）、By DAVYLAB。",
      "4. 同步输出 150–260 字贴图配文 + 3~5 个精准话题标签（可直接打包为 INKORA-note-*.zip）。",
    ].join("\n"),
    short_video: [
      "1. 按 45–60 秒高完播口播短视频规格输出 6 镜分镜表：每镜含时长、景别/画面描述、12–22 字自然口语台词、6–16 字屏幕数据花字卡、本镜依据的事实锚点。",
      "2. 前 3 秒直接用最硬核数据或反差事实开场，先摆事实再给观点，禁止虚构“两派网友互喷”。",
      "3. 末尾附自然利他转发语与 1 条务实置顶互动提问。",
    ].join("\n"),
  };

  const vp = targetIdea?.viralPotential;
  const parts: string[] = [
    toolHeaderMap[targetTool],
    "",
    "你现在担任 DAVYLAB（口号：把想法，做成能用的工具）的主笔与内容制作人。",
    `请严格执行 DAVYLAB 品牌分流：${trackDesc}，同一作品绝不混用 A/B 标识与色系；事实与观点严格分开，严禁编造数据或来源。`,
    "",
    "=== 一、MERIDIAN 智囊团深思研判背景 ===",
    `总编结论：${report.executiveVerdict || report.marketPulse}`,
    `大盘脉搏：${report.marketPulse}`,
    ...(report.crossSignalInsights && report.crossSignalInsights.length > 0
      ? ["交叉信号：", ...report.crossSignalInsights.map((x, i) => `${i + 1}. ${x}`)]
      : []),
    "",
  ];

  if (targetIdea) {
    parts.push(
      "=== 二、本次指定生产选题 ===",
      `- 选题方向：${targetIdea.title}`,
      `- 所属领域：${targetIdea.domain} ｜ 优先级：${targetIdea.priority} 级`,
      `- 为什么现在做：${targetIdea.whyNow}`,
      `- 必须避开的同质化旧角度（对标号已写）：${targetIdea.benchmarkAnglesUsed.join("；") || "常规通稿复述"}`,
      `- DAVYLAB 差异化切口（核心主线）：${targetIdea.differentiatedAngle}`,
      `- 候选主标题参考：${targetIdea.titleCandidates.map((t) => `[${t.direction}] ${t.headline}`).join(" ｜ ") || targetIdea.title}`,
      "",
      "=== 三、五高爆款指标与必须落地的传播机制 ===",
      vp
        ? `目标五高画像：高收藏(${vp.save}) · 高点赞(${vp.like}) · 高流量(${vp.reach}) · 高转发(${vp.share}) · 高共鸣(${vp.empathy ?? 80})`
        : "目标五高画像：兼顾高收藏、高点赞、高流量、高转发、高共鸣",
      targetIdea.growthStrategy
        ? `本篇专属五高打法：${targetIdea.growthStrategy}`
        : "",
      "- 高收藏：提供可保存复用的数据对比表 / 3步检查清单 / 实操模板。",
      "- 高点赞：前 3 秒/首段抛硬核反差事实，正文穿插 2~3 句克制锋利的金句。",
      "- 高流量：把专业门槛降维翻译成大众关心的核心关键词，标题强信息增量、零标题党。",
      "- 高转发：明确点出受影响人群，设计利他提醒场景（让读者转发即可帮亲友/同行避坑或显眼光）。",
      "- 高共鸣：紧扣普通人钱包、时间、效率与真实体感，评论区留 1 个自然务实的开放问题。",
      "",
      "=== 四、动笔前必须优先联网核查的事实锚点 ===",
      ...(targetIdea.factAnchors.length > 0
        ? targetIdea.factAnchors.map((f, i) => `${i + 1}. ${f}`)
        : ["1. 核对最新官方公告、权威财报或一手统计口径及发布时间（如未查到则明确标明口径，绝不编造）。"]),
      ""
    );
  }

  parts.push(
    "=== 五、成品交付格式与红线 ===",
    formatSpecMap[format],
    "注意：仅生成成品素材与草稿内容，不要执行任何自动发布或群发动作。"
  );

  return parts.filter((line) => line !== undefined).join("\n");
}

// ==================== 2. AI 评价选题 (Topic Evaluator) ====================

export async function evaluateCandidateTopic(params: {
  candidateTitle: string;
  candidateAngle: string;
  domain: string;
  targetFormat: string;
  l2Items: RawItem[];
  l1Items: RawItem[];
  playbookRules: PlaybookRule[];
}): Promise<TopicEvaluationRecord> {
  const { candidateTitle, candidateAngle, domain, targetFormat, l2Items, l1Items, playbookRules } = params;
  if (!candidateTitle.trim()) {
    throw new Error("请先输入你的备选选题标题或想法。");
  }
  if (!isLlmConfigured()) {
    throw new Error("尚未配置 AI 引擎（Gemini 4 Neon 或 DeepSeek），请先点击顶部「AI 引擎」完成配置。");
  }

  // Pick domain-matched + keyword-matched L2 samples for concrete benchmark comparison
  const tokens = extractTopicTokens(`${candidateTitle} ${candidateAngle}`).map((t) => t.toLowerCase());
  const rankedL2 = [...l2Items]
    .map((it) => {
      const hay = `${it.title} ${it.summary}`.toLowerCase();
      const kwHits = tokens.filter((t) => hay.includes(t)).length;
      const domHit = domain !== "全部领域" && it.category === domain ? 2 : 0;
      return { it, score: kwHits * 3 + domHit };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 18)
    .map((x) => x.it);

  const systemPrompt = `你是 DAVYLAB 选题评审委员会（严格、犀利、重事实、反空话）。
你要像一线内容主编一样，对照同赛道标杆号近期样本和作者历史复盘规则，对用户的备选选题做出客观量化评审。

评审原则：
1. 不说客套话；如果选题过于泛化、缺事实数据、或与标杆号严重同质化，直接判「pivot(换切口)」或「drop(放弃)」。
2. 严禁虚构不存在的标杆文章或数据。
3. 给出的改题方案中，主标题必须严格 ≤ 20 字符（含标点与空格），兼顾高收藏、高转发与真实信息增量。
4. 必须严格输出合法 JSON。`;

  const userPrompt = `【待评审选题】
- 备选标题/想法：${candidateTitle.trim()}
- 计划切口/思路：${candidateAngle.trim() || "（尚未明确切口，请帮忙诊断并补全）"}
- 所属领域：${domain}
- 目标形态：${targetFormat}

【作者历史复盘沉淀的个人规则库（必须对照检查）】
${formatActivePlaybookForPrompt(playbookRules, domain)}

【同赛道标杆账号近期真实样本】
${formatL2SamplesForPrompt(rankedL2, 18)}

【当前 L1 全网热榜参考】
${formatL1SamplesForPrompt(l1Items, 10)}

请返回严格 JSON：
{
  "overallScore": 78,
  "verdict": "go 或 pivot 或 drop",
  "verdictSummary": "80字以内，一句话总编结论（为什么做/为什么要改/为什么不做）",
  "brandTrack": "A 或 B",
  "dimensions": [
    { "key": "timeliness", "label": "时效与热度窗口", "score": 80, "comment": "简明依据" },
    { "key": "factDensity", "label": "事实密度与信息增量", "score": 72, "comment": "简明依据" },
    { "key": "differentiation", "label": "与标杆号差异化", "score": 68, "comment": "简明依据" },
    { "key": "viralPotential", "label": "藏/转/赞传播潜能", "score": 82, "comment": "简明依据" },
    { "key": "brandFit", "label": "DAVYLAB 定位匹配度", "score": 85, "comment": "简明依据" },
    { "key": "effortRoi", "label": "制作性价比与可落地性", "score": 76, "comment": "简明依据" }
  ],
  "benchmarkComparison": "120字以内，具体对比上述同赛道标杆号已写内容，指出撞车点与错位机会",
  "risks": ["具体风险/踩坑点1", "风险2", "风险3"],
  "rewriteProposals": [
    { "direction": "切口升级方案1（如：数据实证向）", "headline": "严格<=20字改写主标题", "angle": "具体展开逻辑" },
    { "direction": "切口升级方案2（如：实用避坑向）", "headline": "严格<=20字改写主标题", "angle": "具体展开逻辑" },
    { "direction": "切口升级方案3（如：深度洞察向）", "headline": "严格<=20字改写主标题", "angle": "具体展开逻辑" }
  ],
  "mustVerifyFacts": ["动笔前必须补查的核心数据/事实1", "事实2", "事实3"],
  "appliedPlaybookNotes": ["说明命中了哪条历史规则，若无则留空数组"]
}`;

  const { data, meta } = await callUnifiedLlmJson<Partial<TopicEvaluationRecord>>({
    systemPrompt,
    userPrompt,
    tier: "reasoning",
    thinkingLevel: "medium",
    temperature: 0.25,
  });

  const dims: EvalDimensionScore[] = (Array.isArray(data.dimensions) ? data.dimensions : [])
    .slice(0, 6)
    .map((d, idx) => ({
      key: String(d?.key || `dim_${idx}`),
      label: String(d?.label || `维度 ${idx + 1}`),
      score: clampScore(d?.score, 70),
      comment: String(d?.comment || "").trim(),
    }));

  const record: TopicEvaluationRecord = {
    id: `eval_${Date.now()}`,
    createdAt: new Date().toISOString(),
    candidateTitle: candidateTitle.trim(),
    candidateAngle: candidateAngle.trim(),
    domain,
    targetFormat,
    overallScore: clampScore(data.overallScore, 72),
    verdict: data.verdict === "go" || data.verdict === "pivot" || data.verdict === "drop" ? data.verdict : "pivot",
    verdictSummary: String(data.verdictSummary || "评审完成，请查看各维度诊断与改题建议。"),
    brandTrack: data.brandTrack === "A" || data.brandTrack === "B" ? data.brandTrack : inferBrandTrackForDomain(domain),
    dimensions: dims,
    benchmarkComparison: String(data.benchmarkComparison || "").trim(),
    risks: Array.isArray(data.risks) ? data.risks.map((x) => String(x)).filter(Boolean) : [],
    rewriteProposals: Array.isArray(data.rewriteProposals)
      ? data.rewriteProposals
          .filter((p) => p && p.headline)
          .slice(0, 3)
          .map((p) => ({
            direction: String(p.direction || "优化方向"),
            headline: String(p.headline || "").trim(),
            angle: String(p.angle || "").trim(),
          }))
      : [],
    mustVerifyFacts: Array.isArray(data.mustVerifyFacts)
      ? data.mustVerifyFacts.map((x) => String(x)).filter(Boolean)
      : [],
    appliedPlaybookNotes: Array.isArray(data.appliedPlaybookNotes)
      ? data.appliedPlaybookNotes.map((x) => String(x)).filter(Boolean)
      : [],
    providerUsed: meta.providerUsed,
    modelUsed: meta.modelUsed,
    estimatedUsd: meta.estimatedUsd,
    fallbackNotice: meta.fallbackNotice,
  };

  saveEvaluationRecord(record);
  return record;
}

// ==================== 3. AI 复盘选题 (Topic Retrospective) ====================

export async function runTopicRetrospective(params: {
  input: PublishedTopicMetricsInput;
  l2Items: RawItem[];
  playbookRules: PlaybookRule[];
}): Promise<RetrospectiveRecord> {
  const { input, l2Items, playbookRules } = params;
  if (!input.title.trim()) {
    throw new Error("请填写要复盘的已发布选题标题。");
  }
  if (!isLlmConfigured()) {
    throw new Error("尚未配置 AI 引擎（Gemini 4 Neon 或 DeepSeek），请先点击顶部「AI 引擎」完成配置。");
  }

  const reads = Math.max(0, Number(input.reads) || 0);
  const pct = (n: number) => (reads > 0 ? Number(((Math.max(0, n) / reads) * 100).toFixed(2)) : 0);
  const ratios = {
    shareRatePct: pct(input.shares),
    saveRatePct: pct(input.saves),
    likeRatePct: pct(input.likes),
    followerRatePct: pct(input.newFollowers),
  };

  const domainSamples = l2Items
    .filter((i) => input.domain === "全领域" || i.category === input.domain)
    .slice(0, 14);

  const systemPrompt = `你是 DAVYLAB 数据驱动型内容复盘顾问。
你需要结合已发布作品的真实数据指标（阅读、分享率、收藏率、点赞率、涨粉转化）与同赛道标杆号的近期表现，进行冷静、可落地的对照复盘，并提炼出可直接沉淀进「个人选题规则库」的可复用经验或避坑红线。
禁止空泛鸡汤（如“继续加油”“提高内容质量”），每条结论和规则必须指向具体的选题维度、标题结构、事实密度或表达形态。严格返回合法 JSON。`;

  const userPrompt = `【已发布作品复盘数据】
- 标题：${input.title.trim()}
- 领域：${input.domain} ｜ 形态：${input.format} ｜ 发布日期：${input.publishedDate || "近期"}
- 数据表现：阅读 ${reads} ｜ 转发 ${input.shares}（分享率 ${ratios.shareRatePct}%）｜ 收藏 ${input.saves}（收藏率 ${ratios.saveRatePct}%）｜ 点赞 ${input.likes}（点赞率 ${ratios.likeRatePct}%）｜ 新增关注 ${input.newFollowers}（涨粉率 ${ratios.followerRatePct}%）
- 作者自述/补充背景：${input.selfNotes?.trim() || "无"}

【同赛道标杆账号近期参考样本】
${formatL2SamplesForPrompt(domainSamples, 14)}

【已有个人规则库（避免重复提炼相同规则）】
${formatActivePlaybookForPrompt(playbookRules, input.domain)}

请输出严格 JSON：
{
  "performanceTier": "hit(爆款/超预期) 或 solid(稳健达标) 或 underperformed(低于预期)",
  "diagnosisSummary": "100字以内，基于上述具体转化率指标与标题切口给出核心归因判断",
  "whatWorked": ["可复用的成功要素1（结合数据指标说明）", "要素2"],
  "whatMissed": ["拖累表现的核心短板1（指出标题/时机/事实密度/传播钩子哪一环掉了）", "短板2"],
  "benchmarkGapAnalysis": "120字以内，对照同赛道标杆号的常见打法，指出我们赢在哪或输在哪",
  "nextTimeActions": ["下一次做同领域选题时的具体执行动作1", "动作2", "动作3"],
  "extractedRules": [
    {
      "type": "do 或 dont",
      "domain": "${input.domain}",
      "rule": "一条精炼、可执行、可反哺未来选题评分的硬规则（25~45字）",
      "evidence": "本次数据依据（如：收藏率 6.2% 但分享率 0.4%）"
    }
  ]
}
extractedRules 请提炼 2~3 条最高价值的新规则。`;

  const { data, meta } = await callUnifiedLlmJson<Partial<RetrospectiveRecord>>({
    systemPrompt,
    userPrompt,
    tier: "reasoning",
    thinkingLevel: "medium",
    temperature: 0.25,
  });

  const record: RetrospectiveRecord = {
    id: `retro_${Date.now()}`,
    createdAt: new Date().toISOString(),
    input,
    performanceTier:
      data.performanceTier === "hit" ||
      data.performanceTier === "solid" ||
      data.performanceTier === "underperformed"
        ? data.performanceTier
        : reads >= 5000 || ratios.shareRatePct >= 3 || ratios.saveRatePct >= 4
          ? "hit"
          : reads >= 800
            ? "solid"
            : "underperformed",
    ratios,
    diagnosisSummary: String(data.diagnosisSummary || "复盘完成。"),
    whatWorked: Array.isArray(data.whatWorked) ? data.whatWorked.map((x) => String(x)).filter(Boolean) : [],
    whatMissed: Array.isArray(data.whatMissed) ? data.whatMissed.map((x) => String(x)).filter(Boolean) : [],
    benchmarkGapAnalysis: String(data.benchmarkGapAnalysis || "").trim(),
    nextTimeActions: Array.isArray(data.nextTimeActions)
      ? data.nextTimeActions.map((x) => String(x)).filter(Boolean)
      : [],
    extractedRules: Array.isArray(data.extractedRules)
      ? data.extractedRules
          .filter((r) => r && r.rule)
          .slice(0, 4)
          .map((r) => ({
            type: r.type === "dont" ? "dont" : "do",
            domain: String(r.domain || input.domain),
            rule: String(r.rule || "").trim(),
            evidence: String(r.evidence || "").trim(),
          }))
      : [],
    providerUsed: meta.providerUsed,
    modelUsed: meta.modelUsed,
    estimatedUsd: meta.estimatedUsd,
    fallbackNotice: meta.fallbackNotice,
  };

  saveRetrospectiveRecord(record);
  return record;
}
