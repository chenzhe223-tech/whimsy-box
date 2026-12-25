import { getApiBase } from "../api/client";

export type LlmProviderId = "deepseek" | "gemini" | "custom";
export type LlmModelTier = "fast" | "reasoning";

export interface UnifiedLlmConfig {
  activeProvider: LlmProviderId;
  // DeepSeek Official (auto-fallback & secondary workhorse)
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekFastModel: string;
  deepseekReasoningModel: string;
  // Gemini API (primary analysis engine with strict monthly $10 guardrail)
  geminiApiKey: string;
  geminiBaseUrl: string;
  geminiFastModel: string;
  geminiReasoningModel: string;
  geminiMonthlyBudgetUsd: number;
  autoFallbackToDeepSeek: boolean;
  enableGoogleSearchGrounding: boolean;
  // Optional Custom OpenAI-compatible gateway
  customApiKey: string;
  customBaseUrl: string;
  customModel: string;
  // Managed Worker access password (stored locally only)
  managedAccessPassword: string;
  // Transport
  useEdgeProxyFallback: boolean;
}

export interface ManagedLlmKeyStatus {
  checked: boolean;
  deepseekManaged: boolean;
  geminiManaged: boolean;
  passwordRequired: boolean;
  passwordConfigured: boolean;
  passwordVerified: boolean;
}

export interface GeminiGroundedResult {
  content: string;
  modelUsed: string;
  citations: Array<{ title: string; url: string }>;
  searchQueries: string[];
  promptTokens: number;
  completionTokens: number;
  estimatedUsd: number;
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
  thinkingLevel?: "low" | "medium" | "high";
  enableSearchGrounding?: boolean;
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
  citations?: Array<{ title: string; url: string }>;
  searchQueries?: string[];
}

const LLM_CONFIG_STORAGE_KEY = "meridian_llm_config_v2";
const LEGACY_V1_CONFIG_STORAGE_KEY = "meridian_llm_config_v1";
const LLM_USAGE_STORAGE_KEY = "meridian_llm_usage_v1";
const LEGACY_DEEPSEEK_STORAGE_KEY = "meridian_deepseek_review_cfg_v1";
export const LLM_CONFIG_CHANGED_EVENT = "meridian:llm-config-changed";

export const DEEPSEEK_OFFICIAL_BASE_URL = "https://api.deepseek.com/v1";
export const GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
export const GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

export const DEEPSEEK_MODEL_OPTIONS = [
  { id: "deepseek-chat", label: "deepseek-chat（DeepSeek V3 官方标准 · 自动兜底主力）" },
  { id: "deepseek-reasoner", label: "deepseek-reasoner（DeepSeek R1 深度推理）" },
] as const;

export const GEMINI_MODEL_OPTIONS = [
  { id: "gemini-4-neon", label: "gemini-4-neon（最新旗舰 · 联网分析首选 · $3/$15 per 1M）" },
  { id: "gemini-4-hydrogen", label: "gemini-4-hydrogen（高速均衡 · 省预算联网备选）" },
  { id: "gemini-2.5-flash", label: "gemini-2.5-flash（轻量兼容 · $0.30/$2.50 per 1M）" },
  { id: "gemini-2.5-flash-lite", label: "gemini-2.5-flash-lite（极省预算 · $0.10/$0.40 per 1M）" },
] as const;

/** Official/conservative upper-bound USD per 1M tokens so spend tracking never under-reports budget usage */
const MODEL_PRICE_PER_1M: Record<string, { input: number; output: number }> = {
  "gemini-4-neon": { input: 3.0, output: 15.0 },
  "gemini-4-carbon": { input: 3.0, output: 15.0 },
  "gemini-4-hydrogen": { input: 0.5, output: 3.0 },
  "deepseek-chat": { input: 0.28, output: 0.42 },
  "deepseek-reasoner": { input: 0.55, output: 2.19 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
};

let managedStatusCache: ManagedLlmKeyStatus = {
  checked: false,
  deepseekManaged: false,
  geminiManaged: false,
  passwordRequired: false,
  passwordConfigured: false,
  passwordVerified: false,
};

export function getManagedLlmKeyStatus(): ManagedLlmKeyStatus {
  return { ...managedStatusCache };
}

export async function refreshManagedLlmStatus(
  passwordOverride?: string
): Promise<ManagedLlmKeyStatus> {
  const apiBase = getApiBase();
  if (!apiBase) return { ...managedStatusCache };
  try {
    const pwd =
      typeof passwordOverride === "string"
        ? passwordOverride.trim()
        : loadUnifiedLlmConfig().managedAccessPassword.trim();
    const headers: Record<string, string> = {};
    if (pwd) {
      headers["X-Access-Password"] = pwd;
    }
    const resp = await fetch(`${apiBase}/api/llm/status`, {
      cache: "no-store",
      headers,
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        deepseek_managed?: boolean;
        gemini_managed?: boolean;
        password_required?: boolean;
        password_configured?: boolean;
        password_verified?: boolean;
      };
      managedStatusCache = {
        checked: true,
        deepseekManaged: Boolean(data.deepseek_managed),
        geminiManaged: Boolean(data.gemini_managed),
        passwordRequired: Boolean(data.password_required),
        passwordConfigured: Boolean(data.password_configured),
        passwordVerified: Boolean(data.password_verified),
      };
      emitConfigChanged();
    }
  } catch {
    // ignore offline/static mode
  }
  return { ...managedStatusCache };
}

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
    activeProvider: "gemini",
    deepseekApiKey: "",
    deepseekBaseUrl: DEEPSEEK_OFFICIAL_BASE_URL,
    deepseekFastModel: "deepseek-chat",
    deepseekReasoningModel: "deepseek-reasoner",
    geminiApiKey: "",
    geminiBaseUrl: GEMINI_OPENAI_BASE_URL,
    geminiFastModel: "gemini-4-neon",
    geminiReasoningModel: "gemini-4-neon",
    geminiMonthlyBudgetUsd: 10,
    autoFallbackToDeepSeek: true,
    enableGoogleSearchGrounding: true,
    customApiKey: "",
    customBaseUrl: "",
    customModel: "deepseek-chat",
    managedAccessPassword: "",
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
          parsed.activeProvider === "deepseek" || parsed.activeProvider === "custom"
            ? parsed.activeProvider
            : "gemini",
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
        enableGoogleSearchGrounding:
          typeof parsed.enableGoogleSearchGrounding === "boolean"
            ? parsed.enableGoogleSearchGrounding
            : true,
        customApiKey: typeof parsed.customApiKey === "string" ? parsed.customApiKey.trim() : "",
        customBaseUrl: (parsed.customBaseUrl || "").trim().replace(/\/+$/, ""),
        customModel: (parsed.customModel || defaults.customModel).trim(),
        managedAccessPassword:
          typeof parsed.managedAccessPassword === "string"
            ? parsed.managedAccessPassword.trim()
            : "",
        useEdgeProxyFallback:
          typeof parsed.useEdgeProxyFallback === "boolean" ? parsed.useEdgeProxyFallback : true,
      };
    }

    // One-time migration from v1 config: preserve user API keys while activating Gemini 4 Neon primary + $10 DeepSeek fallback
    const v1Raw = localStorage.getItem(LEGACY_V1_CONFIG_STORAGE_KEY);
    if (v1Raw) {
      const parsed = JSON.parse(v1Raw) as Partial<UnifiedLlmConfig>;
      const deepseekBaseUrl = (parsed.deepseekBaseUrl || defaults.deepseekBaseUrl)
        .trim()
        .replace(/\/+$/, "");
      const migrated: UnifiedLlmConfig = {
        ...defaults,
        activeProvider: "gemini",
        deepseekApiKey: typeof parsed.deepseekApiKey === "string" ? parsed.deepseekApiKey.trim() : "",
        deepseekBaseUrl,
        deepseekFastModel: sanitizeDeepSeekModel(
          parsed.deepseekFastModel || "deepseek-chat",
          deepseekBaseUrl
        ),
        deepseekReasoningModel: sanitizeDeepSeekModel(
          parsed.deepseekReasoningModel || "deepseek-reasoner",
          deepseekBaseUrl
        ),
        geminiApiKey: typeof parsed.geminiApiKey === "string" ? parsed.geminiApiKey.trim() : "",
        geminiBaseUrl: (parsed.geminiBaseUrl || defaults.geminiBaseUrl).trim().replace(/\/+$/, ""),
        geminiFastModel: "gemini-4-neon",
        geminiReasoningModel: "gemini-4-neon",
        geminiMonthlyBudgetUsd:
          typeof parsed.geminiMonthlyBudgetUsd === "number" && parsed.geminiMonthlyBudgetUsd > 0
            ? parsed.geminiMonthlyBudgetUsd
            : 10,
        autoFallbackToDeepSeek: true,
        enableGoogleSearchGrounding: true,
        customApiKey: typeof parsed.customApiKey === "string" ? parsed.customApiKey.trim() : "",
        customBaseUrl: (parsed.customBaseUrl || "").trim().replace(/\/+$/, ""),
        customModel: (parsed.customModel || "deepseek-chat").trim(),
        useEdgeProxyFallback:
          typeof parsed.useEdgeProxyFallback === "boolean" ? parsed.useEdgeProxyFallback : true,
      };
      saveUnifiedLlmConfig(migrated);
      return migrated;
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
      geminiFastModel: (cfg.geminiFastModel || "gemini-4-neon").trim(),
      geminiReasoningModel: (cfg.geminiReasoningModel || "gemini-4-neon").trim(),
      geminiMonthlyBudgetUsd: Math.min(
        500,
        Math.max(0.5, Number((cfg.geminiMonthlyBudgetUsd || 10).toFixed(2)))
      ),
      enableGoogleSearchGrounding:
        typeof cfg.enableGoogleSearchGrounding === "boolean"
          ? cfg.enableGoogleSearchGrounding
          : true,
      customApiKey: cfg.customApiKey.trim(),
      customBaseUrl: cfg.customBaseUrl.trim().replace(/\/+$/, ""),
      customModel: (cfg.customModel || "deepseek-chat").trim(),
      managedAccessPassword: (cfg.managedAccessPassword || "").trim(),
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

function hasDeepSeekAvailable(cfg: UnifiedLlmConfig): boolean {
  return Boolean(cfg.deepseekApiKey.trim() || managedStatusCache.deepseekManaged);
}

function hasGeminiAvailable(cfg: UnifiedLlmConfig): boolean {
  return Boolean(cfg.geminiApiKey.trim() || managedStatusCache.geminiManaged);
}

export function isLlmConfigured(cfg = loadUnifiedLlmConfig()): boolean {
  if (cfg.activeProvider === "deepseek") return hasDeepSeekAvailable(cfg);
  if (cfg.activeProvider === "gemini") {
    return hasGeminiAvailable(cfg) || Boolean(cfg.autoFallbackToDeepSeek && hasDeepSeekAvailable(cfg));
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
    const ok = hasDeepSeekAvailable(cfg);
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
    const geminiOk = hasGeminiAvailable(cfg);
    const deepseekOk = hasDeepSeekAvailable(cfg);
    if (budget.level === "exceeded" && cfg.autoFallbackToDeepSeek && deepseekOk) {
      return {
        configured: true,
        provider: "deepseek",
        badgeText: `已切 DeepSeek (Gemini $${budget.spentUsd.toFixed(1)}/$${budget.budgetUsd.toFixed(0)})`,
        modelName: cfg.deepseekFastModel,
        budgetWarn: true,
      };
    }
    return {
      configured: geminiOk || Boolean(cfg.autoFallbackToDeepSeek && deepseekOk),
      provider: geminiOk ? "gemini" : "deepseek",
      badgeText: geminiOk
        ? `Neon $${budget.spentUsd.toFixed(2)}/$${budget.budgetUsd.toFixed(0)}`
        : deepseekOk
          ? "DeepSeek 兜底"
          : "配置 AI 引擎",
      modelName: geminiOk ? cfg.geminiFastModel : cfg.deepseekFastModel,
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
  useManagedProxyOnly: boolean;
  model: string;
  fallbackNotice?: string;
} {
  let provider = providerOverride || cfg.activeProvider;
  let fallbackNotice: string | undefined;

  if (provider === "gemini") {
    const budget = getGeminiBudgetStatus(cfg);
    if (budget.level === "exceeded") {
      if (cfg.autoFallbackToDeepSeek && hasDeepSeekAvailable(cfg)) {
        provider = "deepseek";
        fallbackNotice = `Gemini 本月估算支出已达 $${budget.spentUsd.toFixed(2)} / $${budget.budgetUsd.toFixed(2)} 上限，已自动切换至 DeepSeek 官方 API 继续执行。`;
      } else {
        throw new Error(
          `Gemini API 本月估算支出已达 $${budget.spentUsd.toFixed(2)} / $${budget.budgetUsd.toFixed(2)} 预算上限，已自动熔断。请配置 DeepSeek 官方 API Key 实现自动切换。`
        );
      }
    } else if (!hasGeminiAvailable(cfg) && cfg.autoFallbackToDeepSeek && hasDeepSeekAvailable(cfg)) {
      provider = "deepseek";
      fallbackNotice = "尚未配置 Gemini API Key，已自动切换至 DeepSeek 官方 API。";
    }
  }

  if (provider === "deepseek") {
    const apiKey = cfg.deepseekApiKey.trim();
    const useManagedProxyOnly = !apiKey && managedStatusCache.deepseekManaged;
    if (!apiKey && !useManagedProxyOnly) {
      throw new Error(
        managedStatusCache.passwordRequired && !managedStatusCache.passwordVerified
          ? "使用平台托管 API 需要输入访问密码，或在顶部「AI 引擎」填写您自己的本地 API Key。"
          : "尚未配置 DeepSeek 官方 API Key，请点击顶部「AI 引擎」输入访问密码或填写您自己的本地 API Key。"
      );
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
      useManagedProxyOnly,
      model: sanitizeDeepSeekModel(rawModel, base),
      fallbackNotice,
    };
  }

  if (provider === "gemini") {
    const apiKey = cfg.geminiApiKey.trim();
    const useManagedProxyOnly = !apiKey && managedStatusCache.geminiManaged;
    if (!apiKey && !useManagedProxyOnly) {
      throw new Error(
        managedStatusCache.passwordRequired && !managedStatusCache.passwordVerified
          ? "调用平台托管 Gemini API 需要先输入访问密码，或在顶部「AI 引擎」填写您自己的本地 API Key（无需 API Key 的基础功能均可正常使用）。"
          : "尚未配置 Gemini API Key，请点击顶部「AI 引擎」输入访问密码或填写您自己的本地 API Key。"
      );
    }
    const base = cfg.geminiBaseUrl || GEMINI_OPENAI_BASE_URL;
    const model =
      modelOverride ||
      (tier === "reasoning" ? cfg.geminiReasoningModel : cfg.geminiFastModel) ||
      "gemini-4-neon";
    return {
      provider: "gemini",
      endpoint: resolveChatEndpoint(base),
      apiKey,
      useManagedProxyOnly,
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
    useManagedProxyOnly: false,
    model: modelOverride || cfg.customModel || "deepseek-chat",
    fallbackNotice,
  };
}

async function postOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  accessPassword?: string;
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
  const isGeminiThinkingModel = /gemini-(4|2\.5)/i.test(params.model);
  // Gemini 思考模型在 OpenAI 兼容端点会将 thought_tokens 计入 max_tokens，传入较小上限易导致空响应或 JSON 截断
  if (params.maxTokens && params.maxTokens > 0 && !isGeminiThinkingModel) {
    payload.max_tokens = params.maxTokens;
  }
  if (params.jsonMode && !/reasoner|r1/i.test(params.model)) {
    payload.response_format = { type: "json_object" };
  }

  const body = params.bodyWrapper ? params.bodyWrapper(payload) : payload;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.apiKey) {
    headers.Authorization = `Bearer ${params.apiKey}`;
  } else if (params.accessPassword) {
    headers["X-Access-Password"] = params.accessPassword;
  }
  const resp = await fetch(params.endpoint, {
    method: "POST",
    headers,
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

function isQuotaOrBillingError(msg: string): boolean {
  return /HTTP\s*(402|403|429)|quota|billing|resource_exhausted|rate\s*limit|free\s*tier|credit|exceeded/i.test(
    msg
  );
}

async function executeTargetChat(
  target: ReturnType<typeof resolveExecutionTarget>,
  cfg: UnifiedLlmConfig,
  options: {
    systemPrompt: string;
    userPrompt: string;
    temperature: number;
    jsonMode: boolean;
    maxTokens?: number;
  }
): Promise<{ content: string; promptTokens: number; completionTokens: number }> {
  const apiBase = getApiBase();
  if (target.useManagedProxyOnly) {
    if (!apiBase) {
      throw new Error("未配置本地 API Key，且当前未连接 Edge 代理服务。");
    }
    return postOpenAiCompatible({
      endpoint: `${apiBase}/api/llm/chat`,
      apiKey: "",
      accessPassword: cfg.managedAccessPassword.trim(),
      model: target.model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature: options.temperature,
      jsonMode: options.jsonMode,
      maxTokens: options.maxTokens,
      bodyWrapper: (payload) => ({
        ...payload,
        upstream_url: target.endpoint,
      }),
    });
  }

  try {
    return await postOpenAiCompatible({
      endpoint: target.endpoint,
      apiKey: target.apiKey,
      model: target.model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature: options.temperature,
      jsonMode: options.jsonMode,
      maxTokens: options.maxTokens,
    });
  } catch (directErr) {
    const msg = directErr instanceof Error ? directErr.message : String(directErr);
    const isNetworkError =
      /failed to fetch|networkerror|load failed|cors/i.test(msg) && cfg.useEdgeProxyFallback;
    if (!isNetworkError || !apiBase) {
      throw directErr;
    }
    return postOpenAiCompatible({
      endpoint: `${apiBase}/api/llm/chat`,
      apiKey: target.apiKey,
      model: target.model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      temperature: options.temperature,
      jsonMode: options.jsonMode,
      maxTokens: options.maxTokens,
      bodyWrapper: (payload) => ({
        ...payload,
        upstream_url: target.endpoint,
      }),
    });
  }
}

export async function callUnifiedLlmChat(options: LlmCallOptions): Promise<LlmCallResult> {
  const baseCfg = loadUnifiedLlmConfig();
  const cfg: UnifiedLlmConfig = options.configOverride
    ? { ...baseCfg, ...options.configOverride }
    : baseCfg;
  const tier: LlmModelTier = options.tier || "fast";
  const temperature = options.temperature ?? 0.4;
  const jsonMode = Boolean(options.jsonMode);

  let target = resolveExecutionTarget(
    cfg,
    tier,
    options.providerOverride,
    options.modelOverride
  );

  // 若调用方显式要求 Gemini 4 Neon 深思（thinkingLevel）且主供应商为 Gemini，优先走官方 Interactions 深思通路
  if (
    target.provider === "gemini" &&
    options.thinkingLevel &&
    /gemini-4/i.test(target.model)
  ) {
    try {
      const interactionSystem = jsonMode
        ? `${options.systemPrompt}\n\n【严格输出格式】请仅返回一个合法、完整的纯 JSON 对象，不要输出任何额外解释、开场白或 Markdown 标题。`
        : options.systemPrompt;
      const grounded = await callGeminiGroundedInteraction({
        systemInstruction: interactionSystem,
        input: options.userPrompt,
        model: target.model,
        thinkingLevel: options.thinkingLevel,
        enableSearch: Boolean(options.enableSearchGrounding),
      });
      if (grounded && grounded.content.trim()) {
        return {
          content: grounded.content,
          providerUsed: "gemini",
          modelUsed: grounded.modelUsed,
          promptTokens: grounded.promptTokens,
          completionTokens: grounded.completionTokens,
          estimatedUsd: grounded.estimatedUsd,
          fallbackNotice: target.fallbackNotice,
          citations: grounded.citations,
          searchQueries: grounded.searchQueries,
        };
      }
    } catch {
      // 自动回退到 OpenAI 兼容通路或 DeepSeek
    }
  }

  let rawResult: { content: string; promptTokens: number; completionTokens: number };
  try {
    try {
      rawResult = await executeTargetChat(target, cfg, {
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        temperature,
        jsonMode,
        maxTokens: options.maxTokens,
      });
    } catch (firstErr) {
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      // Gemini 思考模型或部分网关对 response_format=json_object / 空响应兼容性波动时，降级去掉 jsonMode 重试一次
      if (
        jsonMode &&
        target.provider === "gemini" &&
        /HTTP\s*400|response_format|json_object|内容为空/i.test(firstMsg)
      ) {
        rawResult = await executeTargetChat(target, cfg, {
          systemPrompt: `${options.systemPrompt}\n\n请仅输出严格合法的 JSON 对象，不要附加任何多余文字。`,
          userPrompt: options.userPrompt,
          temperature,
          jsonMode: false,
          maxTokens: options.maxTokens,
        });
      } else {
        throw firstErr;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Automatic runtime failover from Gemini -> DeepSeek on quota / billing / free-tier / network / empty-response errors
    if (
      target.provider === "gemini" &&
      !options.providerOverride &&
      cfg.autoFallbackToDeepSeek &&
      hasDeepSeekAvailable(cfg) &&
      (isQuotaOrBillingError(msg) ||
        /failed to fetch|networkerror|HTTP\s*(400|404|5\d\d)|内容为空/i.test(msg))
    ) {
      const dsTarget = resolveExecutionTarget(cfg, tier, "deepseek");
      rawResult = await executeTargetChat(dsTarget, cfg, {
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        temperature,
        jsonMode,
        maxTokens: options.maxTokens,
      });
      target = {
        ...dsTarget,
        fallbackNotice: `Gemini 调用受限（${msg.slice(0, 80)}），已自动无缝切换至 DeepSeek 官方 API。`,
      };
    } else {
      throw err;
    }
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

/**
 * Call Gemini official Interactions API (v1beta/interactions) with native Google Search Grounding.
 * Strictly respects the $10/month Gemini budget cap and records exact token spend.
 */
export async function callGeminiGroundedInteraction(params: {
  systemInstruction: string;
  input: string;
  model?: string;
  thinkingLevel?: "low" | "medium" | "high";
  enableSearch?: boolean;
}): Promise<GeminiGroundedResult | null> {
  const cfg = loadUnifiedLlmConfig();
  if (!cfg.enableGoogleSearchGrounding && params.enableSearch !== true && !params.thinkingLevel) return null;
  if (!hasGeminiAvailable(cfg)) return null;

  const budget = getGeminiBudgetStatus(cfg);
  if (budget.level === "exceeded") return null;

  const model = (params.model || cfg.geminiFastModel || "gemini-4-neon").trim();
  const payload: Record<string, unknown> = {
    model,
    system_instruction: params.systemInstruction,
    input: params.input,
  };
  if (params.enableSearch !== false) {
    payload.tools = [{ type: "google_search" }];
  }
  if (/gemini-4/i.test(model)) {
    payload.generation_config = {
      thinking_level: params.thinkingLevel || "low",
    };
  }

  const localKey = cfg.geminiApiKey.trim();
  const apiBase = getApiBase();

  const sendVia = async (
    url: string,
    keyHeader: string,
    accessPassword = ""
  ): Promise<any> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Api-Revision": "2026-05-20",
    };
    if (keyHeader) {
      headers["x-goog-api-key"] = keyHeader;
    } else if (accessPassword) {
      headers["X-Access-Password"] = accessPassword;
    }
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${text.slice(0, 220)}`);
    }
    return JSON.parse(text);
  };

  let data: any;
  if (localKey) {
    try {
      data = await sendVia(GEMINI_INTERACTIONS_URL, localKey);
    } catch (directErr) {
      const msg = directErr instanceof Error ? directErr.message : String(directErr);
      if (
        cfg.useEdgeProxyFallback &&
        apiBase &&
        /failed to fetch|networkerror|load failed|cors/i.test(msg)
      ) {
        data = await sendVia(`${apiBase}/api/llm/gemini-interactions`, localKey);
      } else {
        throw directErr;
      }
    }
  } else if (managedStatusCache.geminiManaged && apiBase) {
    data = await sendVia(
      `${apiBase}/api/llm/gemini-interactions`,
      "",
      cfg.managedAccessPassword.trim()
    );
  } else {
    return null;
  }

  const textParts: string[] = [];
  const citations: Array<{ title: string; url: string }> = [];
  const searchQueries: string[] = [];
  const seenUrls = new Set<string>();

  const collectContentBlock = (blk: any) => {
    if (!blk || typeof blk !== "object") return;
    if (typeof blk.text === "string" && blk.text.trim()) {
      textParts.push(blk.text);
    }
    if (Array.isArray(blk.annotations)) {
      for (const ann of blk.annotations) {
        const u = String(ann?.url || ann?.uri || "").trim();
        if (u && !seenUrls.has(u)) {
          seenUrls.add(u);
          citations.push({
            title: String(ann?.title || u).trim(),
            url: u,
          });
        }
      }
    }
  };

  const steps = Array.isArray(data?.steps) ? data.steps : [];
  for (const step of steps) {
    if (step?.type === "google_search_call" && Array.isArray(step?.arguments?.queries)) {
      for (const q of step.arguments.queries) {
        if (typeof q === "string" && q.trim()) searchQueries.push(q.trim());
      }
    }
    if (step?.type === "model_output" && Array.isArray(step?.content)) {
      for (const blk of step.content) collectContentBlock(blk);
    }
  }

  // Also support legacy/flat outputs array if returned
  if (textParts.length === 0 && Array.isArray(data?.outputs)) {
    for (const out of data.outputs) {
      if (out?.type === "text") collectContentBlock(out);
    }
  }

  const content = textParts.join("\n").trim();
  if (!content) return null;

  const usage = data?.usage || {};
  const promptTokens =
    Number(usage.total_input_tokens || usage.input_tokens || 0) ||
    estimateTokenCountFallback(`${params.systemInstruction}\n${params.input}`);
  const outputOnly = Number(usage.total_output_tokens || usage.output_tokens || 0);
  const thoughtTokens = Number(usage.total_thought_tokens || usage.thought_tokens || 0);
  const completionTokens =
    outputOnly + thoughtTokens > 0
      ? outputOnly + thoughtTokens
      : estimateTokenCountFallback(content);

  const estimatedUsd = estimateCallCostUsd(model, promptTokens, completionTokens);
  recordMonthlyUsage("gemini", promptTokens, completionTokens, estimatedUsd);

  return {
    content,
    modelUsed: model,
    citations,
    searchQueries,
    promptTokens,
    completionTokens,
    estimatedUsd,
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
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  // 清理模型偶尔输出的尾随逗号
  cleaned = cleaned.replace(/,\s*([}\]])/g, "$1");
  return cleaned;
}

export async function callUnifiedLlmJson<T = Record<string, unknown>>(
  options: LlmCallOptions
): Promise<{ data: T; meta: LlmCallResult }> {
  const tryParse = (text: string): T => JSON.parse(extractJsonFromLlmText(text)) as T;

  const meta = await callUnifiedLlmChat({ ...options, jsonMode: true });
  try {
    return { data: tryParse(meta.content), meta };
  } catch (firstErr) {
    // 若首次返回 JSON 语法轻微异常（如 Interactions 模式附带多余文本/截断），自动换用兼容接口再试一次
    if (options.thinkingLevel && meta.providerUsed === "gemini") {
      const retryMeta = await callUnifiedLlmChat({
        ...options,
        thinkingLevel: undefined,
        enableSearchGrounding: false,
        jsonMode: true,
      });
      try {
        return { data: tryParse(retryMeta.content), meta: retryMeta };
      } catch {
        // fall through to throw descriptive error
      }
    }
    throw new Error(
      `模型返回的 JSON 格式无法解析（${firstErr instanceof Error ? firstErr.message : String(firstErr)}）`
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
