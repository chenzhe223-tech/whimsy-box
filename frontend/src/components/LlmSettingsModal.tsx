import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  KeyRound,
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
  getManagedLlmKeyStatus,
  loadMonthlyUsageLedger,
  loadUnifiedLlmConfig,
  refreshManagedLlmStatus,
  resetMonthlyUsageLedger,
  saveUnifiedLlmConfig,
  testLlmConnection,
  type LlmProviderId,
  type ManagedLlmKeyStatus,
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
  const [managedStatus, setManagedStatus] = useState<ManagedLlmKeyStatus>(() =>
    getManagedLlmKeyStatus()
  );
  const [verifyingPwd, setVerifyingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [, setUsageVersion] = useState(0);

  useEffect(() => {
    if (open) {
      const loaded = loadUnifiedLlmConfig();
      setCfg(loaded);
      setTestResult(null);
      setPwdFeedback(null);
      setSavedNotice(false);
      setUsageVersion((v) => v + 1);
      void refreshManagedLlmStatus(loaded.managedAccessPassword).then((st) => setManagedStatus(st));
    }
  }, [open]);

  if (!open) return null;

  const ledger = loadMonthlyUsageLedger();
  const geminiBudget = getGeminiBudgetStatus(cfg);
  const deepseekUsage = ledger.byProvider.deepseek;

  const handleVerifyPassword = async () => {
    setVerifyingPwd(true);
    setPwdFeedback(null);
    try {
      saveUnifiedLlmConfig(cfg);
      const st = await refreshManagedLlmStatus(cfg.managedAccessPassword);
      setManagedStatus(st);
      if (!cfg.managedAccessPassword.trim()) {
        setPwdFeedback({
          ok: false,
          text: "已清除访问密码。您仍可在下方填入自己的本地 API Key 使用 AI 分析功能。",
        });
      } else if (st.passwordVerified && (st.geminiManaged || st.deepseekManaged)) {
        setPwdFeedback({
          ok: true,
          text: `密码验证通过，已解锁平台托管${st.geminiManaged ? " Gemini" : ""}${st.deepseekManaged ? " / DeepSeek" : ""}。`,
        });
      } else if (!st.passwordConfigured) {
        setPwdFeedback({
          ok: false,
          text: "云端尚未设置 LLM_ACCESS_PASSWORD，暂不可用托管额度；请直接填写您自己的本地 API Key。",
        });
      } else {
        setPwdFeedback({
          ok: false,
          text: "访问密码不正确。如无密码，可直接在下方填写您自己的 Gemini / DeepSeek API Key。",
        });
      }
    } finally {
      setVerifyingPwd(false);
    }
  };

  const handleSave = () => {
    saveUnifiedLlmConfig(cfg);
    void refreshManagedLlmStatus(cfg.managedAccessPassword).then((st) => setManagedStatus(st));
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      saveUnifiedLlmConfig(cfg);
      const st = await refreshManagedLlmStatus(cfg.managedAccessPassword);
      setManagedStatus(st);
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
      id: "gemini",
      title: "Gemini 4 Neon（分析首选）",
      badge: `月限 $${cfg.geminiMonthlyBudgetUsd}`,
      desc: "优先采用 gemini-4-neon + Google Search 联网实证检索；本月费用满 $10 自动切换 DeepSeek",
    },
    {
      id: "deepseek",
      title: "DeepSeek 官方 API",
      badge: "自动兜底",
      desc: "直连 api.deepseek.com（deepseek-chat / deepseek-reasoner），Gemini 超额或受限时无缝接管",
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
              <strong>双轨权限机制</strong>：无需调用 API Key 的热点雷达、看板与基础功能所有访客均可直接使用；涉及调用平台托管
              <strong> Gemini / DeepSeek </strong>需输入访问密码解锁；<strong>无密码时</strong>可在下方填入您自己的 API Key（仅存本机浏览器，不消耗平台额度）。
              {(managedStatus.geminiManaged || managedStatus.deepseekManaged) && (
                <div style={{ marginTop: 4, color: "#059669", fontWeight: 600 }}>
                  ✓ 访问密码已验证，已解锁云端托管：
                  {managedStatus.geminiManaged ? " GEMINI_API_KEY" : ""}
                  {managedStatus.deepseekManaged ? " DEEPSEEK_API_KEY" : ""}
                  （下方 Key 留空即可直接调用）
                </div>
              )}
            </div>
          </div>

          {/* Managed Access Password Gate */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <KeyRound size={14} />
                平台访问密码（解锁云端托管 Gemini / DeepSeek）
              </div>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: managedStatus.passwordVerified ? "#059669" : "#b45309",
                }}
              >
                {managedStatus.passwordVerified
                  ? "已解锁托管额度"
                  : managedStatus.passwordRequired
                    ? "未解锁（需密码或填个人 Key）"
                    : "仅本地 Key 模式"}
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="password"
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="输入平台访问密码（无密码可留空，改为下方填写个人 API Key）"
                value={cfg.managedAccessPassword}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, managedAccessPassword: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleVerifyPassword();
                  }
                }}
              />
              <button
                type="button"
                className="btn"
                disabled={verifyingPwd}
                onClick={() => void handleVerifyPassword()}
              >
                {verifyingPwd ? "验证中..." : "验证并解锁"}
              </button>
            </div>
            {pwdFeedback && (
              <div
                style={{
                  fontSize: 11.5,
                  color: pwdFeedback.ok ? "#047857" : "#b45309",
                }}
              >
                {pwdFeedback.text}
              </div>
            )}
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
              <span>
                DeepSeek API Key（sk-...
                {managedStatus.deepseekManaged ? " · 云端已托管，可留空" : ""}）
              </span>
              <input
                type="password"
                className="input"
                placeholder={managedStatus.deepseekManaged ? "留空则使用云端加密托管 Key" : "sk-xxxxxxxxxxxxxxxx"}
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
              <span>
                Gemini API Key（AIza...
                {managedStatus.geminiManaged
                  ? " · 云端已密码解锁，可留空"
                  : " · 无密码时填您自己的 Key 即可本地调用"}）
              </span>
              <input
                type="password"
                className="input"
                placeholder={
                  managedStatus.geminiManaged
                    ? "留空则使用已解锁的云端托管 Key"
                    : "AIzaSy...（填您自己的 Key，仅存本机浏览器）"
                }
                value={cfg.geminiApiKey}
                onChange={(e) => setCfg((p) => ({ ...p, geminiApiKey: e.target.value }))}
              />
            </label>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>主力分析模型（推荐 Neon）</span>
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
                <span>深度推理模型</span>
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

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={cfg.enableGoogleSearchGrounding}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, enableGoogleSearchGrounding: e.target.checked }))
                  }
                />
                <span>开启 Gemini 原生 Google Search 实时查证（每月 5,000 次免费搜索，先挖数据再写分镜）</span>
              </label>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={cfg.autoFallbackToDeepSeek}
                    onChange={(e) => setCfg((p) => ({ ...p, autoFallbackToDeepSeek: e.target.checked }))}
                  />
                  <span>Gemini 月费用达上限或受限时，自动无缝切换至 DeepSeek 官方 API</span>
                </label>
                <button type="button" className="btn btn-sm" onClick={handleResetUsage}>
                  重置本月统计
                </button>
              </div>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              网关：{GEMINI_OPENAI_BASE_URL} + Interactions Grounding API（gemini-4-neon 官方价 $3/$15 per 1M tokens 精准计费）。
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
