import { getApiBase } from "../api/client";

export type LlmProviderId = "deepseek" | "gemini" | "custom";
export type LlmModelTier = "fast" | "reasoning";

export interface UnifiedLlmConfig {
  activeProvider: LlmProviderId;
  // DeepSeek Official (primary default)
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekFastModel: string;
  deepseekReasoningModel: string;
  // Gemini API (secondary with strict monthly $10 credit guardrail)
  geminiApiKey: string;
  geminiBaseUrl: string;
  geminiFastModel: string;
  geminiReasoningModel: string;
  geminiMonthlyBudgetUsd: number;
  autoFallbackToDeepSeek: boolean;
  // Optional Custom OpenAI-compatible gateway
  customApiKey: string;
  customBaseUrl: string;
  customModel: string;
  // Transport
  useEdgeProxyFallback: boolean;
}

export interface MonthlyProviderUsage {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  estimatedUsd: number;
}

export interface MonthlyUsageLedger {
  month: string; // YYYY-MM
  byProvider: Record<LlmProviderId, MonthlyProviderUsage>;
}

export interface LlmCallOptions {
  systemPrompt: string;
  userPrompt: string;
  tier?: LlmModelTier;
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  providerOverride?: LlmProviderId;
  modelOverride?: string;
  configOverride?: Partial<UnifiedLlmConfig>;
}

export interface LlmCallResult {
  content: string;
  providerUsed: LlmProviderId;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
  estimatedUsd: number;
  fallbackNotice?: string;
}

const LLM_CONFIG_STORAGE_KEY = "meridian_llm_config_v1";
const LLM_USAGE_STORAGE_KEY = "meridian_llm_usage_v1";
const LEGACY_DEEPSEEK_STORAGE_KEY = "meridian_deepseek_review_cfg_v1";
export const LLM_CONFIG_CHANGED_EVENT = "meridian:llm-config-changed";

export const DEEPSEEK_OFFICIAL_BASE_URL = "https://api.deepseek.com/v1";
export const GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";

export const DEEPSEEK_MODEL_OPTIONS = [
  { id: "deepseek-chat", label: "deepseek-chat（DeepSeek V3 官方标准 · 推荐主力）" },
  { id: "deepseek-reasoner", label: "deepseek-reasoner（DeepSeek R1 深度推理）" },
] as const;

export const GEMINI_MODEL_OPTIONS = [
  { id: "gemini-2.5-flash", label: "gemini-2.5-flash（均衡高性价比 · 约 $0.30/$2.50 per 1M）" },
  { id: "gemini-2.5-flash-lite", label: "gemini-2.5-flash-lite（极致省预算 · 约 $0.10/$0.40 per 1M）" },
] as const;

/** Conservative upper-bound USD per 1M tokens so spend tracking never under-reports budget usage */
const MODEL_PRICE_PER_1M: Record<string, { input: number; output: number }> = {
  "deepseek-chat": { input: 0.28, output: 0.42 },
  "deepseek-reasoner": { input: 0.55, output: 2.19 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
};

function currentMonthKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function emptyUsage(): MonthlyProviderUsage {
  return { calls: 0, promptTokens: 0, completionTokens: 0, estimatedUsd: 0 };
}

function createEmptyLedger(month = currentMonthKey()): MonthlyUsageLedger {
  return {
    month,
    byProvider: {
      deepseek: emptyUsage(),
      gemini: emptyUsage(),
      custom: emptyUsage(),
    },
  };
}

function emitConfigChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LLM_CONFIG_CHANGED_EVENT));
  }
}

export function getDefaultLlmConfig(): UnifiedLlmConfig {
  return {
    activeProvider: "deepseek",
    deepseekApiKey: "",
    deepseekBaseUrl: DEEPSEEK_OFFICIAL_BASE_URL,
    deepseekFastModel: "deepseek-chat",
    deepseekReasoningModel: "deepseek-reasoner",
    geminiApiKey: "",
    geminiBaseUrl: GEMINI_OPENAI_BASE_URL,
    geminiFastModel: "gemini-2.5-flash-lite",
    geminiReasoningModel: "gemini-2.5-flash",
    geminiMonthlyBudgetUsd: 10,
    autoFallbackToDeepSeek: true,
    customApiKey: "",
    customBaseUrl: "",
    customModel: "deepseek-chat",
    useEdgeProxyFallback: true,
  };
}

/** Auto-correct invalid legacy "deepseek-flash" when targeting official api.deepseek.com */
export function sanitizeDeepSeekModel(model: string, baseUrl: string): string {
  const m = (model || "").trim();
  const isOfficial = /api\.deepseek\.com/i.test(baseUrl || DEEPSEEK_OFFICIAL_BASE_URL);
  if (!m) return "deepseek-chat";
  if (isOfficial && /^deepseek-flash$/i.test(m)) return "deepseek-chat";
  return m;
}

export function loadUnifiedLlmConfig(): UnifiedLlmConfig {
  const defaults = getDefaultLlmConfig();
  if (typeof window === "undefined") return defaults;

  try {
    const raw = localStorage.getItem(LLM_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UnifiedLlmConfig>;
      const deepseekBaseUrl = (parsed.deepseekBaseUrl || defaults.deepseekBaseUrl)
        .trim()
        .replace(/\/+$/, "");
      return {
        activeProvider:
          parsed.activeProvider === "gemini" || parsed.activeProvider === "custom"
            ? parsed.activeProvider
            : "deepseek",
        deepseekApiKey: typeof parsed.deepseekApiKey === "string" ? parsed.deepseekApiKey.trim() : "",
        deepseekBaseUrl,
        deepseekFastModel: sanitizeDeepSeekModel(
          parsed.deepseekFastModel || defaults.deepseekFastModel,
          deepseekBaseUrl
        ),
        deepseekReasoningModel: sanitizeDeepSeekModel(
          parsed.deepseekReasoningModel || defaults.deepseekReasoningModel,
          deepseekBaseUrl
        ),
        geminiApiKey: typeof parsed.geminiApiKey === "string" ? parsed.geminiApiKey.trim() : "",
        geminiBaseUrl: (parsed.geminiBaseUrl || defaults.geminiBaseUrl).trim().replace(/\/+$/, ""),
        geminiFastModel: (parsed.geminiFastModel || defaults.geminiFastModel).trim(),
        geminiReasoningModel: (parsed.geminiReasoningModel || defaults.geminiReasoningModel).trim(),
        geminiMonthlyBudgetUsd:
          typeof parsed.geminiMonthlyBudgetUsd === "number" &&
          Number.isFinite(parsed.geminiMonthlyBudgetUsd) &&
          parsed.geminiMonthlyBudgetUsd > 0
            ? Math.min(500, Math.max(0.5, Number(parsed.geminiMonthlyBudgetUsd.toFixed(2))))
            : 10,
        autoFallbackToDeepSeek:
          typeof parsed.autoFallbackToDeepSeek === "boolean" ? parsed.autoFallbackToDeepSeek : true,
        customApiKey: typeof parsed.customApiKey === "string" ? parsed.customApiKey.trim() : "",
        customBaseUrl: (parsed.customBaseUrl || "").trim().replace(/\/+$/, ""),
        customModel: (parsed.customModel || defaults.customModel).trim(),
        useEdgeProxyFallback:
          typeof parsed.useEdgeProxyFallback === "boolean" ? parsed.useEdgeProxyFallback : true,
      };
    }

    // One-time seamless migration from legacy Storyboard DeepSeek config
    const legacyRaw = localStorage.getItem(LEGACY_DEEPSEEK_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        apiKey?: string;
        model?: string;
        baseUrl?: string;
        useEdgeProxyFallback?: boolean;
      };
      const base = (legacy.baseUrl || DEEPSEEK_OFFICIAL_BASE_URL).trim().replace(/\/+$/, "");
      const isOfficial = /api\.deepseek\.com/i.test(base);
      const migrated: UnifiedLlmConfig = {
        ...defaults,
        activeProvider: isOfficial ? "deepseek" : "custom",
        deepseekApiKey: isOfficial ? (legacy.apiKey || "").trim() : "",
        deepseekBaseUrl: isOfficial ? base : DEEPSEEK_OFFICIAL_BASE_URL,
        deepseekFastModel: isOfficial
          ? sanitizeDeepSeekModel(legacy.model || "deepseek-chat", base)
          : "deepseek-chat",
        customApiKey: isOfficial ? "" : (legacy.apiKey || "").trim(),
        customBaseUrl: isOfficial ? "" : base,
        customModel: isOfficial ? "deepseek-chat" : (legacy.model || "deepseek-chat").trim(),
        useEdgeProxyFallback:
          typeof legacy.useEdgeProxyFallback === "boolean" ? legacy.useEdgeProxyFallback : true,
      };
      saveUnifiedLlmConfig(migrated);
      return migrated;
    }
  } catch {
    // ignore corrupted storage
  }
  return defaults;
}

export function saveUnifiedLlmConfig(cfg: UnifiedLlmConfig): void {
  if (typeof window === "undefined") return;
  try {
    const deepseekBaseUrl = (cfg.deepseekBaseUrl || DEEPSEEK_OFFICIAL_BASE_URL)
      .trim()
      .replace(/\/+$/, "");
    const normalized: UnifiedLlmConfig = {
      ...cfg,
      deepseekApiKey: cfg.deepseekApiKey.trim(),
      deepseekBaseUrl,
      deepseekFastModel: sanitizeDeepSeekModel(cfg.deepseekFastModel, deepseekBaseUrl),
      deepseekReasoningModel: sanitizeDeepSeekModel(cfg.deepseekReasoningModel, deepseekBaseUrl),
      geminiApiKey: cfg.geminiApiKey.trim(),
      geminiBaseUrl: (cfg.geminiBaseUrl || GEMINI_OPENAI_BASE_URL).trim().replace(/\/+$/, ""),
      geminiFastModel: (cfg.geminiFastModel || "gemini-2.5-flash-lite").trim(),
      geminiReasoningModel: (cfg.geminiReasoningModel || "gemini-2.5-flash").trim(),
      geminiMonthlyBudgetUsd: Math.min(
        500,
        Math.max(0.5, Number((cfg.geminiMonthlyBudgetUsd || 10).toFixed(2)))
      ),
      customApiKey: cfg.customApiKey.trim(),
      customBaseUrl: cfg.customBaseUrl.trim().replace(/\/+$/, ""),
      customModel: (cfg.customModel || "deepseek-chat").trim(),
    };
    localStorage.setItem(LLM_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    emitConfigChanged();
  } catch {
    // ignore storage quota errors
  }
}

export function loadMonthlyUsageLedger(): MonthlyUsageLedger {
  const month = currentMonthKey();
  if (typeof window === "undefined") return createEmptyLedger(month);
  try {
    const raw = localStorage.getItem(LLM_USAGE_STORAGE_KEY);
    if (!raw) return createEmptyLedger(month);
    const parsed = JSON.parse(raw) as Partial<MonthlyUsageLedger>;
    if (parsed.month !== month || !parsed.byProvider) {
      return createEmptyLedger(month);
    }
    return {
      month,
      byProvider: {
        deepseek: { ...emptyUsage(), ...(parsed.byProvider.deepseek || {}) },
        gemini: { ...emptyUsage(), ...(parsed.byProvider.gemini || {}) },
        custom: { ...emptyUsage(), ...(parsed.byProvider.custom || {}) },
      },
    };
  } catch {
    return createEmptyLedger(month);
  }
}

export function resetMonthlyUsageLedger(): MonthlyUsageLedger {
  const fresh = createEmptyLedger();
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LLM_USAGE_STORAGE_KEY, JSON.stringify(fresh));
      emitConfigChanged();
    } catch {
      // ignore
    }
  }
  return fresh;
}

export function estimateTokenCountFallback(text: string): number {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const nonCjk = Math.max(0, text.length - cjk);
  return Math.max(1, Math.ceil(cjk * 1.45 + nonCjk / 3.8));
}

export function estimateCallCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const key = Object.keys(MODEL_PRICE_PER_1M).find((k) =>
    model.toLowerCase().includes(k.toLowerCase())
  );
  const price = key ? MODEL_PRICE_PER_1M[key] : { input: 0.35, output: 1.5 };
  const usd = (promptTokens / 1_000_000) * price.input + (completionTokens / 1_000_000) * price.output;
  return Number(usd.toFixed(6));
}

function recordMonthlyUsage(
  provider: LlmProviderId,
  promptTokens: number,
  completionTokens: number,
  estimatedUsd: number
): void {
  if (typeof window === "undefined") return;
  try {
    const ledger = loadMonthlyUsageLedger();
    const bucket = ledger.byProvider[provider] || emptyUsage();
    bucket.calls += 1;
    bucket.promptTokens += Math.max(0, Math.round(promptTokens));
    bucket.completionTokens += Math.max(0, Math.round(completionTokens));
    bucket.estimatedUsd = Number((bucket.estimatedUsd + estimatedUsd).toFixed(5));
    ledger.byProvider[provider] = bucket;
    localStorage.setItem(LLM_USAGE_STORAGE_KEY, JSON.stringify(ledger));
    emitConfigChanged();
  } catch {
    // ignore
  }
}

export function getGeminiBudgetStatus(cfg = loadUnifiedLlmConfig()): {
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  usedPct: number;
  level: "ok" | "warn" | "exceeded";
} {
  const ledger = loadMonthlyUsageLedger();
  const spentUsd = Number((ledger.byProvider.gemini?.estimatedUsd || 0).toFixed(4));
  const budgetUsd = Math.max(0.5, cfg.geminiMonthlyBudgetUsd || 10);
  const remainingUsd = Math.max(0, Number((budgetUsd - spentUsd).toFixed(4)));
  const usedPct = Math.min(100, Math.round((spentUsd / budgetUsd) * 100));
  const level = spentUsd >= budgetUsd ? "exceeded" : usedPct >= 80 ? "warn" : "ok";
  return { spentUsd, budgetUsd, remainingUsd, usedPct, level };
}

export function isLlmConfigured(cfg = loadUnifiedLlmConfig()): boolean {
  if (cfg.activeProvider === "deepseek") return Boolean(cfg.deepseekApiKey.trim());
  if (cfg.activeProvider === "gemini") {
    return Boolean(cfg.geminiApiKey.trim() || (cfg.autoFallbackToDeepSeek && cfg.deepseekApiKey.trim()));
  }
  return Boolean(cfg.customApiKey.trim() && cfg.customBaseUrl.trim());
}

export function getLlmStatusSummary(cfg = loadUnifiedLlmConfig()): {
  configured: boolean;
  provider: LlmProviderId;
  badgeText: string;
  modelName: string;
  budgetWarn: boolean;
} {
  if (cfg.activeProvider === "deepseek") {
    const ok = Boolean(cfg.deepseekApiKey.trim());
    return {
      configured: ok,
      provider: "deepseek",
      badgeText: ok ? "DeepSeek 官方" : "配置 AI 引擎",
      modelName: cfg.deepseekFastModel,
      budgetWarn: false,
    };
  }
  if (cfg.activeProvider === "gemini") {
    const budget = getGeminiBudgetStatus(cfg);
    const ok = Boolean(cfg.geminiApiKey.trim());
    return {
      configured: ok || Boolean(cfg.autoFallbackToDeepSeek && cfg.deepseekApiKey.trim()),
      provider: "gemini",
      badgeText: ok
        ? `Gemini $${budget.spentUsd.toFixed(2)}/$${budget.budgetUsd.toFixed(0)}`
        : "配置 AI 引擎",
      modelName: cfg.geminiReasoningModel,
      budgetWarn: budget.level !== "ok",
    };
  }
  const ok = Boolean(cfg.customApiKey.trim() && cfg.customBaseUrl.trim());
  return {
    configured: ok,
    provider: "custom",
    badgeText: ok ? `自定义 AI` : "配置 AI 引擎",
    modelName: cfg.customModel,
    budgetWarn: false,
  };
}

function resolveChatEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  return clean.endsWith("/chat/completions") ? clean : `${clean}/chat/completions`;
}

function resolveExecutionTarget(
  cfg: UnifiedLlmConfig,
  tier: LlmModelTier,
  providerOverride?: LlmProviderId,
  modelOverride?: string
): {
  provider: LlmProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
  fallbackNotice?: string;
} {
  let provider = providerOverride || cfg.activeProvider;
  let fallbackNotice: string | undefined;

  if (provider === "gemini") {
    const budget = getGeminiBudgetStatus(cfg);
    if (budget.level === "exceeded") {
      if (cfg.autoFallbackToDeepSeek && cfg.deepseekApiKey.trim()) {
        provider = "deepseek";
        fallbackNotice = `Gemini 本月估算支出已达 $${budget.spentUsd.toFixed(2)} / $${budget.budgetUsd.toFixed(2)} 赠金上限，已自动切换至 DeepSeek 官方 API 继续执行。`;
      } else {
        throw new Error(
          `Gemini API 本月估算支出已达 $${budget.spentUsd.toFixed(2)} / $${budget.budgetUsd.toFixed(2)} 预算上限，已自动熔断。请切换到 DeepSeek 官方 API，或在「AI 引擎设置」中确认预算。`
        );
      }
    } else if (!cfg.geminiApiKey.trim() && cfg.autoFallbackToDeepSeek && cfg.deepseekApiKey.trim()) {
      provider = "deepseek";
      fallbackNotice = "未配置 Gemini API Key，已自动回退至 DeepSeek 官方 API。";
    }
  }

  if (provider === "deepseek") {
    const apiKey = cfg.deepseekApiKey.trim();
    if (!apiKey) {
      throw new Error("尚未配置 DeepSeek 官方 API Key，请点击顶部「AI 引擎」按钮填写（仅存本机浏览器）。");
    }
    const base = cfg.deepseekBaseUrl || DEEPSEEK_OFFICIAL_BASE_URL;
    const rawModel =
      modelOverride ||
      (tier === "reasoning" ? cfg.deepseekReasoningModel : cfg.deepseekFastModel) ||
      "deepseek-chat";
    return {
      provider: "deepseek",
      endpoint: resolveChatEndpoint(base),
      apiKey,
      model: sanitizeDeepSeekModel(rawModel, base),
      fallbackNotice,
    };
  }

  if (provider === "gemini") {
    const apiKey = cfg.geminiApiKey.trim();
    if (!apiKey) {
      throw new Error("尚未配置 Gemini API Key，请点击顶部「AI 引擎」按钮填写。");
    }
    const base = cfg.geminiBaseUrl || GEMINI_OPENAI_BASE_URL;
    const model =
      modelOverride ||
      (tier === "reasoning" ? cfg.geminiReasoningModel : cfg.geminiFastModel) ||
      "gemini-2.5-flash";
    return {
      provider: "gemini",
      endpoint: resolveChatEndpoint(base),
      apiKey,
      model,
      fallbackNotice,
    };
  }

  const apiKey = cfg.customApiKey.trim();
  const base = cfg.customBaseUrl.trim();
  if (!apiKey || !base) {
    throw new Error("尚未配置自定义 AI 接口的 Base URL 或 API Key。");
  }
  return {
    provider: "custom",
    endpoint: resolveChatEndpoint(base),
    apiKey,
    model: modelOverride || cfg.customModel || "deepseek-chat",
    fallbackNotice,
  };
}

async function postOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  jsonMode: boolean;
  maxTokens?: number;
  bodyWrapper?: (payload: Record<string, unknown>) => Record<string, unknown>;
}): Promise<{ content: string; promptTokens: number; completionTokens: number }> {
  const payload: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  };
  if (params.maxTokens && params.maxTokens > 0) {
    payload.max_tokens = params.maxTokens;
  }
  if (params.jsonMode && !/reasoner|r1/i.test(params.model)) {
    payload.response_format = { type: "json_object" };
  }

  const body = params.bodyWrapper ? params.bodyWrapper(payload) : payload;
  const resp = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  const text = await resp.text();
  if (!resp.ok) {
    let errDetail = text.slice(0, 260);
    try {
      const parsed = JSON.parse(text);
      errDetail = parsed?.error?.message || parsed?.error || errDetail;
    } catch {
      // keep raw text
    }
    if (/model.*not\s*exist|invalid.*model|unknown.*model/i.test(errDetail)) {
      throw new Error(
        `上游接口暂不支持模型「${params.model}」（${errDetail}）。DeepSeek 官方请使用 deepseek-chat 或 deepseek-reasoner。`
      );
    }
    throw new Error(`HTTP ${resp.status}：${errDetail}`);
  }

  const data = JSON.parse(text);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("模型返回内容为空，请重试。");
  }
  const usage = data?.usage || {};
  const promptTokens =
    typeof usage.prompt_tokens === "number" && usage.prompt_tokens > 0
      ? usage.prompt_tokens
      : estimateTokenCountFallback(`${params.systemPrompt}\n${params.userPrompt}`);
  const completionTokens =
    typeof usage.completion_tokens === "number" && usage.completion_tokens > 0
      ? usage.completion_tokens
      : estimateTokenCountFallback(content);

  return { content, promptTokens, completionTokens };
}

export async function callUnifiedLlmChat(options: LlmCallOptions): Promise<LlmCallResult> {
  const baseCfg = loadUnifiedLlmConfig();
  const cfg: UnifiedLlmConfig = options.configOverride
    ? { ...baseCfg, ...options.configOverride }
    : baseCfg;
  const tier: LlmModelTier = options.tier || "fast";
  const temperature = options.temperature ?? 0.4;
  const jsonMode = Boolean(options.jsonMode);

  const target = resolveExecutionTarget(
    cfg,
    tier,
    options.providerOverride,
    options.modelOverride
  );

  let rawResult: { content: string; promptTokens: number; completionTokens: number };
  try {
    rawResult = await postOpenAiCompatible({
      endpoint: target.endpoint,
      apiKey: target.apiKey,
      model: target.model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature,
      jsonMode,
      maxTokens: options.maxTokens,
    });
  } catch (directErr) {
    const msg = directErr instanceof Error ? directErr.message : String(directErr);
    const isNetworkError =
      /failed to fetch|networkerror|load failed|cors/i.test(msg) && cfg.useEdgeProxyFallback;
    const apiBase = getApiBase();
    if (!isNetworkError || !apiBase) {
      throw directErr;
    }
    rawResult = await postOpenAiCompatible({
      endpoint: `${apiBase}/api/llm/chat`,
      apiKey: target.apiKey,
      model: target.model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature,
      jsonMode,
      maxTokens: options.maxTokens,
      bodyWrapper: (payload) => ({
        ...payload,
        upstream_url: target.endpoint,
      }),
    });
  }

  const estimatedUsd = estimateCallCostUsd(
    target.model,
    rawResult.promptTokens,
    rawResult.completionTokens
  );
  recordMonthlyUsage(target.provider, rawResult.promptTokens, rawResult.completionTokens, estimatedUsd);

  return {
    content: rawResult.content,
    providerUsed: target.provider,
    modelUsed: target.model,
    promptTokens: rawResult.promptTokens,
    completionTokens: rawResult.completionTokens,
    estimatedUsd,
    fallbackNotice: target.fallbackNotice,
  };
}

export function extractJsonFromLlmText(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    cleaned = fence[1].trim();
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

export async function callUnifiedLlmJson<T = Record<string, unknown>>(
  options: LlmCallOptions
): Promise<{ data: T; meta: LlmCallResult }> {
  const meta = await callUnifiedLlmChat({ ...options, jsonMode: true });
  const jsonText = extractJsonFromLlmText(meta.content);
  try {
    const data = JSON.parse(jsonText) as T;
    return { data, meta };
  } catch (err) {
    throw new Error(
      `模型返回的 JSON 格式无法解析（${err instanceof Error ? err.message : String(err)}）`
    );
  }
}

export async function testLlmConnection(
  cfgOverride?: Partial<UnifiedLlmConfig>,
  providerOverride?: LlmProviderId
): Promise<{ ok: boolean; latencyMs: number; modelUsed: string; providerUsed: LlmProviderId; message: string }> {
  const started = Date.now();
  const res = await callUnifiedLlmChat({
    systemPrompt: "你是连通性测试助手。仅回复 OK。",
    userPrompt: "ping",
    tier: "fast",
    temperature: 0,
    maxTokens: 12,
    providerOverride,
    configOverride: cfgOverride,
  });
  return {
    ok: true,
    latencyMs: Date.now() - started,
    modelUsed: res.modelUsed,
    providerUsed: res.providerUsed,
    message: res.fallbackNotice || `连通成功（${res.providerUsed} · ${res.modelUsed} · ${Date.now() - started}ms）`,
  };
}
