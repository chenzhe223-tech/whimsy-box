import { getApiBase } from "../api/client";
import type { RawItem } from "../types/api";
import {
  callGeminiGroundedInteraction,
  extractJsonFromLlmText,
  getGeminiBudgetStatus,
  loadUnifiedLlmConfig,
} from "./llmClient";

export interface FactMetricItem {
  label: string;
  value: string;
  context: string;
  source?: string;
}

export interface FactSourceEntry {
  title: string;
  source: string;
  url: string;
  snippet: string;
}

export interface FactDossier {
  query: string;
  researchProvider:
    | "gemini_google_search"
    | "edge_news_rss"
    | "user_provided"
    | "hybrid"
    | "headline_only";
  sufficiency: "rich" | "partial" | "headline_only";
  summaryOverview: string;
  keyMetrics: FactMetricItem[];
  coreHighlights: string[];
  realWorldImpacts: string[];
  realDebatesOrRisks: string[];
  sources: FactSourceEntry[];
  rawNotesText: string;
  modelUsed?: string;
  estimatedUsd?: number;
  notice?: string;
}

interface EdgeResearchResponse {
  query: string;
  fetched_at: string;
  articles?: Array<{
    title: string;
    source: string;
    published_at: string;
    url: string;
    snippet: string;
    excerpt: string;
  }>;
  sources_checked?: string[];
}

function isSubstantiveSummary(title: string, summary?: string): boolean {
  const s = (summary || "").trim();
  if (!s || s === title.trim()) return false;
  if (s.length < 22) return false;
  // Filter out pure hot-board metadata shells like "微博热搜 · 热度 12345" or "今日头条热榜 · 热度 ..."
  if (/^(微博热搜|今日头条热榜|抖音热度值|抖音爆款视频|抖音起量|Apify|Hacker News)/.test(s)) {
    return false;
  }
  return true;
}

function extractInlineMetrics(text: string): FactMetricItem[] {
  const metrics: FactMetricItem[] = [];
  const sentences = text
    .split(/[。！？；\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12 && s.length <= 160);
  const seen = new Set<string>();
  for (const s of sentences) {
    const numMatch = s.match(/(\d+(?:\.\d+)?\s*(?:%|个百分点|万亿|亿元|万元|亿|万|家|项|倍|条|种|人次|吨|亿美元|美元|元))/);
    if (!numMatch) continue;
    const val = numMatch[1].replace(/\s+/g, "");
    if (seen.has(val)) continue;
    seen.add(val);
    metrics.push({
      label: s.slice(0, 18),
      value: val,
      context: s,
    });
    if (metrics.length >= 5) break;
  }
  return metrics;
}

function buildDossierPromptText(dossier: Omit<FactDossier, "rawNotesText">): string {
  const lines: string[] = [];
  if (dossier.summaryOverview) {
    lines.push(`【事件/报告事实概览】\n${dossier.summaryOverview}`);
  }
  if (dossier.keyMetrics.length > 0) {
    lines.push(
      "\n【核心数据与硬指标】\n" +
        dossier.keyMetrics
          .map(
            (m, i) =>
              `${i + 1}. ${m.label}：${m.value}${m.context ? `（${m.context}）` : ""}${m.source ? ` [${m.source}]` : ""}`
          )
          .join("\n")
    );
  }
  if (dossier.coreHighlights.length > 0) {
    lines.push(
      "\n【具体内容与关键举措】\n" +
        dossier.coreHighlights.map((h, i) => `${i + 1}. ${h}`).join("\n")
    );
  }
  if (dossier.realWorldImpacts.length > 0) {
    lines.push(
      "\n【对企业/普通人的实际影响】\n" +
        dossier.realWorldImpacts.map((h, i) => `${i + 1}. ${h}`).join("\n")
    );
  }
  if (dossier.realDebatesOrRisks.length > 0) {
    lines.push(
      "\n【报道中提及的客观挑战/关注点】\n" +
        dossier.realDebatesOrRisks.map((h, i) => `${i + 1}. ${h}`).join("\n")
    );
  }
  if (dossier.sources.length > 0) {
    lines.push(
      "\n【参考信源与报道摘录】\n" +
        dossier.sources
          .slice(0, 6)
          .map(
            (s, i) =>
              `${i + 1}. [${s.source}] ${s.title}${s.snippet ? `\n   摘录：${s.snippet.slice(0, 260)}` : ""}${s.url ? `\n   链接：${s.url}` : ""}`
          )
          .join("\n")
    );
  }
  return lines.join("\n").trim();
}

export function buildFallbackHeadlineDossier(
  topicTitle: string,
  matchedItems: RawItem[],
  userSourceNotes = ""
): FactDossier {
  const userText = userSourceNotes.trim();
  const itemNotes = matchedItems
    .filter((i) => isSubstantiveSummary(i.title, i.summary))
    .map((i) => ({
      title: i.title,
      source: i.platform,
      url: i.url || "",
      snippet: i.summary.trim(),
    }));

  const combinedText = [userText, ...itemNotes.map((n) => `${n.title}：${n.snippet}`)]
    .filter(Boolean)
    .join("\n");
  const inlineMetrics = extractInlineMetrics(combinedText);

  const hasUserRich = userText.replace(/https?:\/\/\S+/g,"").trim().length >= 22;
  for(const url of userText.match(/https?:\/\/[^\s，。]+/g)||[]){
    if(!itemNotes.some(s=>s.url===url))itemNotes.push({title:topicTitle,source:"补充材料 · 待核对",url,snippet:""});
  }
  const hasSubstantiveItems = itemNotes.some(s=>!!s.snippet);
  const sufficiency: FactDossier["sufficiency"] =
    hasUserRich && inlineMetrics.length >= 2
      ? "rich"
      : hasUserRich || hasSubstantiveItems
        ? "partial"
        : "headline_only";

  const base: Omit<FactDossier, "rawNotesText"> = {
    query: topicTitle,
    researchProvider: userText ? "user_provided" : "headline_only",
    sufficiency,
    summaryOverview: userText
      ? userText.slice(0, 260)
      : itemNotes[0]?.snippet || "",
    keyMetrics: inlineMetrics,
    coreHighlights: userText
      ? userText
          .split(/\n+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 12)
          .slice(0, 5)
      : itemNotes.map((n) => n.snippet).slice(0, 4),
    realWorldImpacts: [],
    realDebatesOrRisks: [],
    sources: itemNotes,
    notice:
      sufficiency === "headline_only"
        ? "当前仅获取到热榜标题，缺少具体报道内容与数据。建议启用联网查证或粘贴原文/通稿后再生成分镜。"
        : undefined,
  };

  return {
    ...base,
    rawNotesText: buildDossierPromptText(base) || userText,
  };
}

/**
 * Evidence-first Stage 1 Research:
 * 1) Prefer Gemini 4 Neon + native Google Search Grounding (within $10/month budget) to retrieve authoritative facts & metrics.
 * 2) Fall back to (or supplement with) free Edge Worker public news RSS & excerpt extraction (/api/research/facts).
 * 3) Merge any user-provided source notes/press releases.
 */
export async function researchTopicFacts(params: {
  topicTitle: string;
  matchedItems?: RawItem[];
  userSourceNotes?: string;
}): Promise<FactDossier> {
  const topicTitle = params.topicTitle.trim();
  const matchedItems = params.matchedItems || [];
  const userNotes = (params.userSourceNotes || "").trim();
  if (!topicTitle) {
    return buildFallbackHeadlineDossier("热点选题", matchedItems, userNotes);
  }

  const cfg = loadUnifiedLlmConfig();
  const geminiBudget = getGeminiBudgetStatus(cfg);
  const canTryGeminiSearch =
    cfg.enableGoogleSearchGrounding &&
    geminiBudget.level !== "exceeded";

  // 1. Primary path: Gemini 4 Neon + native Google Search Grounding
  if (canTryGeminiSearch) {
    try {
      const systemInstruction = [
        "你是一位严谨的财经与时政新闻调查研究员。你的唯一任务是通过 Google Search 联网查证最新权威报道、官方通稿与具体数据，为后续短视频/长文创作提供【实证事实台账】。",
        "严格要求：",
        "1. 必须优先挖掘：到底发布了什么具体内容？核心数字/指标/同比变化是什么？落地政策或关键措施有哪些？对企业与普通人的实际影响是什么？",
        "2. 绝不编造数字或引用来源；确实查不到的指标不要胡编。",
        "3. 不要强行虚构“两派网友互喷”！只有当公开报道中确实存在明确挑战、待解难题或不同专业观点时，才写入 real_debates_or_risks，否则留空数组。",
        "4. 只输出合法 JSON 对象，不要输出任何额外解释文本。",
      ].join("\n");

      const inputPrompt = [
        `请针对以下热点选题进行实时联网查证并整理事实与数据台账：「${topicTitle}」`,
        userNotes ? `\n【用户已补充的原文/数据参考】\n${userNotes.slice(0, 2400)}` : "",
        "",
        "请严格返回如下 JSON 结构：",
        JSON.stringify(
          {
            summary_overview: "100~160字客观概述：谁在什么时候发布了什么、核心结论是什么",
            key_metrics: [
              {
                label: "指标名称（如：零关税商品范围/进出口总额/新增企业数）",
                value: "具体数值或比例（必须来自权威报道）",
                context: "一句话说明同比变化或实际含义",
                source: "权威媒体或发布部门名称",
              },
            ],
            core_highlights: ["3~5条具体发布的核心内容、政策条款或关键事实（讲干货，不讲空话）"],
            real_world_impacts: ["2~3条对普通消费者、企业或行业的具体影响"],
            real_debates_or_risks: ["0~2条报道中真实存在的挑战、瓶颈或后续关注点（没有就返回空数组）"],
          },
          null,
          2
        ),
      ]
        .filter(Boolean)
        .join("\n");

      const grounded = await callGeminiGroundedInteraction({
        systemInstruction,
        input: inputPrompt,
        model: cfg.geminiFastModel || "gemini-4-neon",
        thinkingLevel: "low",
        enableSearch: true,
      });

      if (grounded && grounded.content) {
        let parsed: Record<string, any> = {};
        try {
          parsed = JSON.parse(extractJsonFromLlmText(grounded.content));
        } catch {
          // Fallback to plain text summary if model didn't strictly format JSON
          parsed = {
            summary_overview: grounded.content.slice(0, 420),
            key_metrics: extractInlineMetrics(grounded.content),
            core_highlights: grounded.content
              .split(/\n+/)
              .map((s) => s.replace(/^[-*•\d.]+\s*/, "").trim())
              .filter((s) => s.length >= 12)
              .slice(0, 5),
          };
        }

        const keyMetrics: FactMetricItem[] = Array.isArray(parsed.key_metrics)
          ? parsed.key_metrics
              .map((m: any) => ({
                label: String(m?.label || "").trim(),
                value: String(m?.value || "").trim(),
                context: String(m?.context || "").trim(),
                source: String(m?.source || "").trim() || undefined,
              }))
              .filter((m: FactMetricItem) => Boolean(m.label && m.value))
              .slice(0, 8)
          : [];

        const coreHighlights: string[] = Array.isArray(parsed.core_highlights)
          ? parsed.core_highlights
              .map((x: unknown) => String(x || "").trim())
              .filter(Boolean)
              .slice(0, 6)
          : [];

        const realWorldImpacts: string[] = Array.isArray(parsed.real_world_impacts)
          ? parsed.real_world_impacts
              .map((x: unknown) => String(x || "").trim())
              .filter(Boolean)
              .slice(0, 4)
          : [];

        const realDebatesOrRisks: string[] = Array.isArray(parsed.real_debates_or_risks)
          ? parsed.real_debates_or_risks
              .map((x: unknown) => String(x || "").trim())
              .filter(Boolean)
              .slice(0, 3)
          : [];

        const summaryOverview = String(parsed.summary_overview || "").trim();
        const sources: FactSourceEntry[] = grounded.citations.slice(0, 8).map((c) => ({
          title: c.title,
          source: (() => {
            try {
              return new URL(c.url).hostname.replace(/^www\./, "");
            } catch {
              return "Google Search";
            }
          })(),
          url: c.url,
          snippet: "",
        }));

        const sufficiency: FactDossier["sufficiency"] =
          keyMetrics.length >= 2 || (coreHighlights.length >= 3 && summaryOverview.length >= 50)
            ? "rich"
            : summaryOverview.length >= 30 || coreHighlights.length >= 1
              ? "partial"
              : "headline_only";

        if (sufficiency !== "headline_only") {
          const base: Omit<FactDossier, "rawNotesText"> = {
            query: topicTitle,
            researchProvider: userNotes ? "hybrid" : "gemini_google_search",
            sufficiency,
            summaryOverview,
            keyMetrics,
            coreHighlights,
            realWorldImpacts,
            realDebatesOrRisks,
            sources,
            modelUsed: grounded.modelUsed,
            estimatedUsd: grounded.estimatedUsd,
            notice: `已通过 ${grounded.modelUsed} + Google Search 实时查证（命中 ${keyMetrics.length} 项数据指标、${sources.length} 条信源）`,
          };
          const rawNotesText = [
            buildDossierPromptText(base),
            userNotes ? `\n【用户补充原文】\n${userNotes}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          return { ...base, rawNotesText };
        }
      }
    } catch {
      // Silently fall through to Edge free public news search
    }
  }

  // 2. Free Edge Worker public news RSS & article excerpt fallback
  const apiBase = getApiBase();
  if (apiBase) {
    try {
      const extraUrls = matchedItems
        .map((i) => i.url)
        .filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)))
        .slice(0, 3);

      const resp = await fetch(`${apiBase}/api/research/facts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: topicTitle, urls: extraUrls }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as EdgeResearchResponse;
        const articles = Array.isArray(data.articles) ? data.articles : [];
        if (articles.length > 0) {
          const sources: FactSourceEntry[] = articles.map((a) => ({
            title: a.title,
            source: a.source,
            url: a.url,
            snippet: (a.excerpt || a.snippet || "").trim(),
          }));

          const corpus = [
            userNotes,
            ...articles.map((a) => `${a.title}\n${a.excerpt || a.snippet}`),
          ]
            .filter(Boolean)
            .join("\n");

          const keyMetrics = extractInlineMetrics(corpus);
          const coreHighlights = articles
            .map((a) => {
              const body = (a.excerpt || a.snippet || "").split("\n")[0]?.trim() || "";
              return body.length >= 20 ? `[${a.source}] ${body.slice(0, 140)}` : `[${a.source}] ${a.title}`;
            })
            .slice(0, 5);

          const summaryOverview =
            articles.find((a) => a.excerpt)?.excerpt.split("\n")[0]?.slice(0, 180) ||
            articles[0]?.snippet.slice(0, 180) ||
            articles[0]?.title ||
            "";

          const hasExcerpts = articles.some((a) => a.excerpt && a.excerpt.length >= 60);
          const sufficiency: FactDossier["sufficiency"] =
            hasExcerpts || keyMetrics.length >= 2 || userNotes.length >= 80
              ? "rich"
              : articles.length >= 2
                ? "partial"
                : "headline_only";

          const base: Omit<FactDossier, "rawNotesText"> = {
            query: topicTitle,
            researchProvider: userNotes ? "hybrid" : "edge_news_rss",
            sufficiency,
            summaryOverview,
            keyMetrics,
            coreHighlights,
            realWorldImpacts: [],
            realDebatesOrRisks: [],
            sources,
            notice: `已通过公开新闻源检索到 ${articles.length} 条相关报道（提取 ${keyMetrics.length} 项数据线索）`,
          };
          const rawNotesText = [
            buildDossierPromptText(base),
            userNotes ? `\n【用户补充原文】\n${userNotes}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          return { ...base, rawNotesText };
        }
      }
    } catch {
      // Fall through to headline/user-notes fallback
    }
  }

  return buildFallbackHeadlineDossier(topicTitle, matchedItems, userNotes);
}
