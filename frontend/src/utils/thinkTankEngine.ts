import {
  BENCHMARK_DOMAINS,
  findBenchmarkPresetByName,
} from "../data/benchmarkAccounts";
import type { CustomFeed, RawItem } from "../types/api";
import {
  callUnifiedLlmJson,
  isLlmConfigured,
  type LlmProviderId,
} from "./llmClient";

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
  titleCandidates: AdvisorTitleCandidate[];
  factAnchors: string[];
  viralPotential: {
    save: number;
    share: number;
    like: number;
    reach: number;
  };
}

export interface ThinkTankAdvisorReport {
  id: string;
  generatedAt: string;
  domain: string;
  focusNote: string;
  marketPulse: string;
  benchmarkPatterns: string[];
  recommendations: AdvisorTopicIdea[];
  providerUsed: LlmProviderId | "local";
  modelUsed: string;
  estimatedUsd: number;
  fallbackNotice?: string;
}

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

function inferBrandTrackForDomain(domain: string): "A" | "B" {
  const found = BENCHMARK_DOMAINS.find((d) => d.id === domain);
  return found ? found.brandTrack : "B";
}

function clampScore(v: unknown, fallback = 70): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// ==================== 1. AI 指导选题 (Topic Advisor) ====================

export async function generateTopicAdvisorBrief(params: {
  domain: string;
  l2Items: RawItem[];
  l1Items: RawItem[];
  focusNote?: string;
  playbookRules: PlaybookRule[];
  resonance: ResonanceAnalysis;
}): Promise<ThinkTankAdvisorReport> {
  const { domain, l2Items, l1Items, focusNote = "", playbookRules, resonance } = params;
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

  const systemPrompt = `你是 DAVYLAB（母品牌口号：把想法，做成能用的工具）的首席选题总编兼对标智囊团。
你的任务：基于真实抓取的对标公众号文章样本、L1 全网热榜与作者历史复盘规则，输出高含金量、零空话、严格差异化的可执行选题简报。

核心硬规：
1. 严禁编造对标账号没写过的文章或虚构数据；事实与观点严格分开。
2. DAVYLAB 品牌分流：
   - 方案 A（Archival Monograph Lab）：AI 探索、学习、创造、工作流、科技应用、自有工具与海外一手技术。
   - 方案 B（Personal Identity）：财经商业、国际贸易、消费研究、知识科普、社会观察、旅行与公开个人手记。
3. 微信小绿书/封面主标题均不得超过 20 个字符（含标点、数字、字母与空格，优先 12-18 字符），禁止标题党与夸大。
4. 每个推荐选题必须给出：对标大号已用的切口（避免撞车）+ DAVYLAB 的差异化切入点 + 动笔前必须核查的真实数据/事实锚点。
5. 必须严格返回合法 JSON，不要输出任何额外说明。`;

  const userPrompt = `【目标领域】${domain}
【用户特别关注方向】${focusNote.trim() || "无特别指定，请基于近期高势能信号自主研判"}

【已沉淀的个人选题规则库（务必遵守）】
${formatActivePlaybookForPrompt(playbookRules, domain)}

【多号共振信号】
${convergenceText}

【L1 热榜蓝海空窗】
${blueOceanText}

【对标标杆账号近期内容样本（共 ${scopedL2.length} 条，展示前 28 条）】
${formatL2SamplesForPrompt(scopedL2, 28)}

【同期 L1 全网热榜参考】
${formatL1SamplesForPrompt(l1Items, 14)}

请输出严格 JSON，Schema 如下：
{
  "marketPulse": "120字以内，一针见血总结本领域今日对标号的整体风向与注意力焦点",
  "benchmarkPatterns": ["提炼 3 条对标账号近期正在用的高频爆款切口或叙事规律（须基于上述真实样本）"],
  "recommendations": [
    {
      "title": "可执行选题工作标题",
      "domain": "所属领域（如 AI前沿 / 财经商业）",
      "brandTrack": "A 或 B",
      "priority": "S 或 A 或 B",
      "recommendedFormat": "公众号长文 / 公众号小绿书(3:4贴图) / 短视频分镜",
      "whyNow": "为什么现在做？明确引用触发该选题的对标号或热榜依据",
      "benchmarkAnglesUsed": ["对标大号已经写过的角度1", "角度2"],
      "differentiatedAngle": "DAVYLAB 的差异化切口（如何避免同质化，体现工具/数据/实测/结构化价值）",
      "titleCandidates": [
        { "direction": "数据事实向", "headline": "严格<=20字的主标题" },
        { "direction": "实用干货向", "headline": "严格<=20字的主标题" },
        { "direction": "反常识洞察向", "headline": "严格<=20字的主标题" }
      ],
      "factAnchors": ["动笔前必须查证的具体数据/官方文件/实测指标1", "指标2", "指标3"],
      "viralPotential": { "save": 88, "share": 82, "like": 79, "reach": 85 }
    }
  ]
}
请输出 4 个高质量差异化选题（recommendations 长度 3~5）。`;

  const { data, meta } = await callUnifiedLlmJson<{
    marketPulse?: string;
    benchmarkPatterns?: string[];
    recommendations?: Partial<AdvisorTopicIdea>[];
  }>({
    systemPrompt,
    userPrompt,
    tier: "fast",
    temperature: 0.35,
    maxTokens: 3200,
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
        },
      };
    });

  const report: ThinkTankAdvisorReport = {
    id: `adv_${Date.now()}`,
    generatedAt: new Date().toISOString(),
    domain,
    focusNote,
    marketPulse: String(data.marketPulse || "已基于当前对标样本完成风向研判。"),
    benchmarkPatterns: Array.isArray(data.benchmarkPatterns)
      ? data.benchmarkPatterns.map((x) => String(x)).filter(Boolean)
      : [],
    recommendations: recs,
    providerUsed: meta.providerUsed,
    modelUsed: meta.modelUsed,
    estimatedUsd: meta.estimatedUsd,
    fallbackNotice: meta.fallbackNotice,
  };

  saveLatestAdvisorReport(report);
  return report;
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
    tier: "fast",
    temperature: 0.25,
    maxTokens: 2600,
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
    tier: "fast",
    temperature: 0.25,
    maxTokens: 2400,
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
