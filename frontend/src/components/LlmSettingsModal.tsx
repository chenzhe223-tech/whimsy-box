import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEEPSEEK_MODEL_OPTIONS,
  DEEPSEEK_OFFICIAL_BASE_URL,
  GEMINI_MODEL_OPTIONS,
  GEMINI_OPENAI_BASE_URL,
  getGeminiBudgetStatus,
  loadMonthlyUsageLedger,
  loadUnifiedLlmConfig,
  resetMonthlyUsageLedger,
  saveUnifiedLlmConfig,
  testLlmConnection,
  type LlmProviderId,
  type UnifiedLlmConfig,
} from "../utils/llmClient";

interface LlmSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function LlmSettingsModal({ open, onClose }: LlmSettingsModalProps) {
  const [cfg, setCfg] = useState<UnifiedLlmConfig>(() => loadUnifiedLlmConfig());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [, setUsageVersion] = useState(0);

  useEffect(() => {
    if (open) {
      setCfg(loadUnifiedLlmConfig());
      setTestResult(null);
      setSavedNotice(false);
      setUsageVersion((v) => v + 1);
    }
  }, [open]);

  if (!open) return null;

  const ledger = loadMonthlyUsageLedger();
  const geminiBudget = getGeminiBudgetStatus(cfg);
  const deepseekUsage = ledger.byProvider.deepseek;

  const handleSave = () => {
    saveUnifiedLlmConfig(cfg);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      saveUnifiedLlmConfig(cfg);
      const res = await testLlmConnection(cfg, cfg.activeProvider);
      setTestResult({ ok: true, text: res.message });
      setUsageVersion((v) => v + 1);
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleResetUsage = () => {
    resetMonthlyUsageLedger();
    setUsageVersion((v) => v + 1);
  };

  const providerCards: Array<{
    id: LlmProviderId;
    title: string;
    badge: string;
    desc: string;
  }> = [
    {
      id: "deepseek",
      title: "DeepSeek 官方 API",
      badge: "主力推荐",
      desc: "直连 api.deepseek.com（deepseek-chat / deepseek-reasoner），中文口播与深度分析性价比最高",
    },
    {
      id: "gemini",
      title: "Google Gemini API",
      badge: `月限 $${cfg.geminiMonthlyBudgetUsd}`,
      desc: "OpenAI 兼容接口（gemini-2.5-flash-lite / flash），内置每月 $10 赠金硬上限与自动回退",
    },
    {
      id: "custom",
      title: "自定义兼容网关",
      badge: "高级",
      desc: "支持任意 OpenAI 兼容接口或本地中转",
    },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer"
        style={{ width: "min(660px, 95vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Bot size={17} />
            <strong>RADAR 统一 AI 引擎中心</strong>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            className="panel"
            style={{
              fontSize: 12,
              lineHeight: 1.55,
              color: "var(--text-secondary)",
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2, color: "var(--accent)" }} />
            <div>
              所有 API Key 仅保存在本机浏览器 <code>localStorage</code>，一份配置同时驱动
              <strong>「选题复筛 → 剧本直出 → 分镜精修」</strong>全链路；Edge 代理已启用严格域名白名单防护。
            </div>
          </div>

          {/* Provider selector */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="panel-title">当前激活主力引擎</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 8 }}>
              {providerCards.map((p) => {
                const active = cfg.activeProvider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setCfg((prev) => ({ ...prev, activeProvider: p.id }))}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: active ? "1.5px solid var(--accent)" : "1px solid var(--border)",
                      background: active ? "var(--accent-soft)" : "var(--surface-subtle)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <strong style={{ fontSize: 13, color: "var(--text-primary)" }}>{p.title}</strong>
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: active ? "var(--accent)" : "var(--surface)",
                          color: active ? "#fff" : "var(--text-muted)",
                        }}
                      >
                        {p.badge}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.4 }}>
                      {p.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DeepSeek Official Config */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="panel-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>DeepSeek 官方 API 配置（主力 & 自动兜底）</span>
              <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 400 }}>
                本月调用 {deepseekUsage.calls} 次 · 估算 ${deepseekUsage.estimatedUsd.toFixed(3)}
              </span>
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>DeepSeek API Key（sk-...）</span>
              <input
                type="password"
                className="input"
                placeholder="sk-xxxxxxxxxxxxxxxx"
                value={cfg.deepseekApiKey}
                onChange={(e) => setCfg((p) => ({ ...p, deepseekApiKey: e.target.value }))}
              />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>快速模型（筛选/生成/审查）</span>
                <select
                  className="input"
                  value={cfg.deepseekFastModel}
                  onChange={(e) => setCfg((p) => ({ ...p, deepseekFastModel: e.target.value }))}
                >
                  {DEEPSEEK_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>深度推理模型（长文/深度推演）</span>
                <select
                  className="input"
                  value={cfg.deepseekReasoningModel}
                  onChange={(e) => setCfg((p) => ({ ...p, deepseekReasoningModel: e.target.value }))}
                >
                  {DEEPSEEK_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>官方 Base URL</span>
              <input
                type="text"
                className="input"
                value={cfg.deepseekBaseUrl}
                placeholder={DEEPSEEK_OFFICIAL_BASE_URL}
                onChange={(e) => setCfg((p) => ({ ...p, deepseekBaseUrl: e.target.value }))}
              />
            </label>
          </div>

          {/* Gemini API + $10 Monthly Budget Guardrail */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="panel-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Gemini API 与每月赠金预算护栏（{ledger.month}）</span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color:
                    geminiBudget.level === "exceeded"
                      ? "#dc2626"
                      : geminiBudget.level === "warn"
                        ? "#d97706"
                        : "#059669",
                }}
              >
                已估算 ${geminiBudget.spentUsd.toFixed(3)} / ${geminiBudget.budgetUsd.toFixed(2)}（{geminiBudget.usedPct}%）
              </span>
            </div>

            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: "var(--surface-subtle)",
                overflow: "hidden",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  width: `${geminiBudget.usedPct}%`,
                  height: "100%",
                  background:
                    geminiBudget.level === "exceeded"
                      ? "#dc2626"
                      : geminiBudget.level === "warn"
                        ? "#f59e0b"
                        : "#10b981",
                  transition: "width 0.25s ease",
                }}
              />
            </div>

            {geminiBudget.level !== "ok" && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11.5,
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: geminiBudget.level === "exceeded" ? "rgba(220,38,38,0.1)" : "rgba(245,158,11,0.12)",
                  color: geminiBudget.level === "exceeded" ? "#dc2626" : "#b45309",
                }}
              >
                <AlertTriangle size={14} />
                {geminiBudget.level === "exceeded"
                  ? "本月 Gemini 估算支出已达预算上限，后续请求将自动熔断或回退至 DeepSeek 官方 API。"
                  : "本月 Gemini 估算支出已超过 80% 预警线，建议以 DeepSeek 官方 API 为主力。"}
              </div>
            )}

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>Gemini API Key（AIza...，可选）</span>
              <input
                type="password"
                className="input"
                placeholder="AIzaSy..."
                value={cfg.geminiApiKey}
                onChange={(e) => setCfg((p) => ({ ...p, geminiApiKey: e.target.value }))}
              />
            </label>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>轻量模型（推荐默认）</span>
                <select
                  className="input"
                  value={cfg.geminiFastModel}
                  onChange={(e) => setCfg((p) => ({ ...p, geminiFastModel: e.target.value }))}
                >
                  {GEMINI_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>标准模型</span>
                <select
                  className="input"
                  value={cfg.geminiReasoningModel}
                  onChange={(e) => setCfg((p) => ({ ...p, geminiReasoningModel: e.target.value }))}
                >
                  {GEMINI_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>月上限 (USD)</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  className="input"
                  value={cfg.geminiMonthlyBudgetUsd}
                  onChange={(e) =>
                    setCfg((p) => ({
                      ...p,
                      geminiMonthlyBudgetUsd: Math.max(1, Number(e.target.value) || 10),
                    }))
                  }
                />
              </label>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={cfg.autoFallbackToDeepSeek}
                  onChange={(e) => setCfg((p) => ({ ...p, autoFallbackToDeepSeek: e.target.checked }))}
                />
                <span>Gemini 超出每月限额时自动回退至 DeepSeek 官方 API</span>
              </label>
              <button type="button" className="btn btn-sm" onClick={handleResetUsage}>
                重置本月统计
              </button>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              默认网关：{GEMINI_OPENAI_BASE_URL}（按官方阶梯价保守上界估算，仅作本机预算护栏）。
            </div>
          </div>

          {/* Custom Gateway */}
          {cfg.activeProvider === "custom" && (
            <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="panel-title">自定义 OpenAI 兼容接口</div>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>Base URL</span>
                <input
                  type="text"
                  className="input"
                  placeholder="https://openrouter.ai/api/v1"
                  value={cfg.customBaseUrl}
                  onChange={(e) => setCfg((p) => ({ ...p, customBaseUrl: e.target.value }))}
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span>API Key</span>
                  <input
                    type="password"
                    className="input"
                    value={cfg.customApiKey}
                    onChange={(e) => setCfg((p) => ({ ...p, customApiKey: e.target.value }))}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span>模型名</span>
                  <input
                    type="text"
                    className="input"
                    value={cfg.customModel}
                    onChange={(e) => setCfg((p) => ({ ...p, customModel: e.target.value }))}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Edge Proxy option */}
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", padding: "0 4px" }}>
            <input
              type="checkbox"
              checked={cfg.useEdgeProxyFallback}
              onChange={(e) => setCfg((p) => ({ ...p, useEdgeProxyFallback: e.target.checked }))}
            />
            <span>浏览器直连遇 CORS/网络受阻时，自动回退通过安全白名单 Edge Worker 代理</span>
          </label>

          {testResult && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 8,
                fontSize: 12,
                background: testResult.ok ? "rgba(16,185,129,0.1)" : "rgba(220,38,38,0.1)",
                color: testResult.ok ? "#047857" : "#b91c1c",
                border: `1px solid ${testResult.ok ? "rgba(16,185,129,0.3)" : "rgba(220,38,38,0.3)"}`,
              }}
            >
              {testResult.text}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 4 }}>
            <button
              type="button"
              className="btn"
              disabled={testing}
              onClick={() => void handleTest()}
            >
              <RefreshCw size={13.5} className={testing ? "spin" : ""} />
              {testing ? "测试中..." : "一键测试连通性"}
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                关闭
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSave}>
                {savedNotice ? <Check size={13.5} /> : <Sparkles size={13.5} />}
                {savedNotice ? "已保存" : "保存配置"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
