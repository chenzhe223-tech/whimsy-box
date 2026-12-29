import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Palette,
  Sparkles,
  Target,
  X,
  Zap,
} from "lucide-react";
import type { BenchmarkCluster } from "../utils/benchmarkIntelEngine";
import { buildClusterMarkdownBrief } from "../utils/benchmarkIntelEngine";
import { formatRelativeTime } from "../utils/exportBrief";

interface BenchmarkClusterDrawerProps {
  cluster: BenchmarkCluster | null;
  enriching: boolean;
  enrichError: string | null;
  isPooled: boolean;
  onClose: () => void;
  onEnrichWithAi: (cluster: BenchmarkCluster) => void;
  onTogglePool: (cluster: BenchmarkCluster) => void;
  onSendToEvaluator: (cluster: BenchmarkCluster) => void;
  onSendToPoster: (cluster: BenchmarkCluster) => void;
}

export function BenchmarkClusterDrawer({
  cluster,
  enriching,
  enrichError,
  isPooled,
  onClose,
  onEnrichWithAi,
  onTogglePool,
  onSendToEvaluator,
  onSendToPoster,
}: BenchmarkClusterDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setCopiedKey(null);
  }, [cluster?.id]);

  useEffect(() => {
    if (!cluster) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cluster, onClose]);

  if (!cluster) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Fallback via temporary textarea
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  return (
    <div className="drawer-backdrop bm-drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer bm-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="AI 深度拆解与改题抽屉"
      >
        <div className="drawer-header bm-drawer-header">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="bm-badge-row" style={{ marginBottom: 8 }}>
              <span className={`bm-tier-badge bm-tier-${cluster.tier.toLowerCase()}`}>
                {cluster.tier} 级 · {cluster.score}
              </span>
              <span className="bm-chip bm-chip-blue">
                <Layers size={11.5} />
                {cluster.resonanceCount} 号共振
              </span>
              {cluster.formats.map((f) => (
                <span key={f} className={`bm-chip ${f === "小绿书/贴图" ? "bm-chip-violet" : ""}`}>
                  {f}
                </span>
              ))}
              {cluster.aiEnhanced && (
                <span className="bm-chip bm-chip-emerald">
                  <Sparkles size={11} />
                  AI 已精炼
                </span>
              )}
            </div>
            <h3 className="bm-drawer-title">{cluster.title}</h3>
            <div className="bm-drawer-sub">
              <span>{cluster.crossDomains.join(" × ")}</span>
              <span>·</span>
              <span>合并 {cluster.sources.length} 篇标杆样本</span>
              {cluster.latestIso && (
                <>
                  <span>·</span>
                  <span>{formatRelativeTime(cluster.latestIso)}</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn-icon bm-drawer-close"
            onClick={onClose}
            aria-label="关闭抽屉"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body bm-drawer-body">
          {/* AI 补全 / 刷新入口 */}
          <div className="bm-drawer-ai-bar">
            <div className="bm-drawer-ai-meta">
              {cluster.aiEnhanced ? (
                <>
                  <Sparkles size={14} />
                  <span>
                    已由 <strong>{cluster.aiModelUsed || "AI 引擎"}</strong> 完成深度提炼并本地缓存
                  </span>
                </>
              ) : (
                <>
                  <Zap size={14} />
                  <span>当前为本地启发式零延迟预评估，可按需调用 AI 生成深度拆解与爆款标题</span>
                </>
              )}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={enriching}
              onClick={() => onEnrichWithAi(cluster)}
            >
              {enriching ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
              {enriching ? "AI 拆解中..." : cluster.aiEnhanced ? "重新 AI 提炼" : "AI 深度提炼"}
            </button>
          </div>

          {enrichError && (
            <div className="banner banner-error" style={{ marginBottom: 12 }}>
              <span>{enrichError}</span>
            </div>
          )}

          {/* 顶部 100 分打分卡核心高亮区 */}
          {cluster.scorecard && (
            <div className="bm-scorecard-hero">
              <div className="bm-scorecard-hero-top">
                <span
                  className={`bm-tier-badge bm-tier-${cluster.scorecard.tier.toLowerCase()}`}
                >
                  {cluster.scorecard.tier === "DROP"
                    ? "DROP · 淘汰"
                    : `${cluster.scorecard.tier} 级`}
                </span>
                <div className="bm-scorecard-total">
                  <strong>{cluster.scorecard.total_score}</strong>
                  <span>/100</span>
                </div>
                <span className="bm-chip bm-chip-violet">
                  {cluster.scorecard.format_routing.primary_format}
                </span>
              </div>
              <div className="bm-scorecard-meta-grid">
                <div className="bm-scorecard-meta-item">
                  <span>预测转发带</span>
                  <strong>{cluster.scorecard.predicted_share_band}</strong>
                </div>
                <div className="bm-scorecard-meta-item">
                  <span>明确转给谁</span>
                  <strong>{cluster.scorecard.who_to_share_to}</strong>
                </div>
              </div>
              {cluster.scorecard.format_routing.reason && (
                <div className="bm-scorecard-reason">
                  形态依据：{cluster.scorecard.format_routing.reason}
                </div>
              )}
            </div>
          )}

          {/* risk_flags 非空标红警示 */}
          {cluster.scorecard && cluster.scorecard.risk_flags.length > 0 && (
            <div className="bm-risk-alert" role="alert">
              <div className="bm-risk-alert-head">
                <AlertTriangle size={14} />
                <span>合规与风险提示（{cluster.scorecard.risk_flags.length} 项）</span>
              </div>
              <ul className="bm-risk-list">
                {cluster.scorecard.risk_flags.map((flag, i) => (
                  <li key={`risk-${i}`}>{flag}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 中部 4 条进度条展示 breakdown（转发力/35、点赞力/30、收藏力/25、合规/10） */}
          {cluster.scorecard ? (
            <div className="bm-scorecard-bars">
              {[
                {
                  key: "share",
                  label: "转发力",
                  value: cluster.scorecard.breakdown.shareability,
                  max: 35,
                  cls: "is-share",
                },
                {
                  key: "like",
                  label: "点赞力",
                  value: cluster.scorecard.breakdown.likeability,
                  max: 30,
                  cls: "is-like",
                },
                {
                  key: "save",
                  label: "收藏力",
                  value: cluster.scorecard.breakdown.saveability,
                  max: 25,
                  cls: "is-save",
                },
                {
                  key: "compliance",
                  label: "合规",
                  value: cluster.scorecard.breakdown.compliance,
                  max: 10,
                  cls: "is-compliance",
                },
              ].map((bar) => {
                const pct = Math.max(0, Math.min(100, (bar.value / bar.max) * 100));
                return (
                  <div key={bar.key} className="bm-bar-row">
                    <div className="bm-bar-label">
                      <span>{bar.label}</span>
                      <strong>
                        {bar.value}/{bar.max}
                      </strong>
                    </div>
                    <div className="bm-bar-track">
                      <div
                        className={`bm-bar-fill ${bar.cls}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bm-score-breakdown bm-score-breakdown-5">
              <div className="bm-score-seg">
                <span>共振源</span>
                <strong>{cluster.scoreBreakdown.resonance}/30</strong>
              </div>
              <div className="bm-score-seg">
                <span>数字断点</span>
                <strong>{cluster.scoreBreakdown.numericBreakpoint}/25</strong>
              </div>
              <div className="bm-score-seg">
                <span>关系触发</span>
                <strong>{cluster.scoreBreakdown.relationTrigger}/25</strong>
              </div>
              <div className="bm-score-seg">
                <span>收藏资产</span>
                <strong>{cluster.scoreBreakdown.saveAsset}/20</strong>
              </div>
              <div className="bm-score-seg">
                <span>降噪罚分</span>
                <strong
                  style={
                    cluster.scoreBreakdown.noisePenalty < 0
                      ? { color: "#dc2626" }
                      : undefined
                  }
                >
                  {cluster.scoreBreakdown.noisePenalty}
                </strong>
              </div>
            </div>
          )}

          {/* 若已有打分卡，仍保留一行初筛 0-Token 分值参考 */}
          {cluster.scorecard && (
            <div className="bm-prescreen-strip">
              <span>0-Token 初筛 {cluster.score} 分：</span>
              <span>共振 {cluster.scoreBreakdown.resonance}/30</span>
              <span>·</span>
              <span>数字断点 {cluster.scoreBreakdown.numericBreakpoint}/25</span>
              <span>·</span>
              <span>关系触发 {cluster.scoreBreakdown.relationTrigger}/25</span>
              <span>·</span>
              <span>收藏资产 {cluster.scoreBreakdown.saveAsset}/20</span>
              {cluster.scoreBreakdown.noisePenalty < 0 && (
                <>
                  <span>·</span>
                  <span style={{ color: "#dc2626", fontWeight: 700 }}>
                    降噪 {cluster.scoreBreakdown.noisePenalty}
                  </span>
                </>
              )}
            </div>
          )}

          {/* 核心短板 & 1条可落地提分改法 */}
          {cluster.scorecard &&
            (cluster.scorecard.core_weakness || cluster.scorecard.actionable_fix) && (
              <div className="bm-drawer-section-grid">
                <div className="bm-drawer-box">
                  <div className="bm-section-label">
                    <AlertTriangle size={13.5} />
                    核心短板
                  </div>
                  <p className="bm-drawer-text">
                    {cluster.scorecard.core_weakness || "暂未识别明显短板"}
                  </p>
                </div>
                <div className="bm-drawer-box bm-drawer-box-blue">
                  <div className="bm-section-label bm-label-blue">
                    <Zap size={13.5} />
                    1 条可落地提分改法
                  </div>
                  <p className="bm-drawer-text">
                    {cluster.scorecard.actionable_fix || "按上述评分项补充具体数字与转发对象"}
                  </p>
                </div>
              </div>
            )}

          {/* 爆点评估 & 差异化切入 */}
          <div className="bm-drawer-section">
            <div className="bm-section-label">
              <Zap size={13.5} />
              事实合并提炼
            </div>
            <p className="bm-drawer-text">{cluster.summary}</p>
          </div>

          <div className="bm-drawer-section-grid">
            <div className="bm-drawer-box">
              <div className="bm-section-label">
                <Sparkles size={13.5} />
                爆点评估
              </div>
              <p className="bm-drawer-text">{cluster.whyHot}</p>
            </div>
            <div className="bm-drawer-box bm-drawer-box-blue">
              <div className="bm-section-label bm-label-blue">
                <Target size={13.5} />
                差异化切入策略
              </div>
              <p className="bm-drawer-text">{cluster.differentiationAngle}</p>
            </div>
          </div>

          <div className="bm-hook-banner">
            <span className="bm-hook-tag">爆款钩子公式</span>
            <span className="bm-hook-text">{cluster.hookFormula}</span>
          </div>

          {/* 一键复制 rewrites（有打分卡时展示 6 项完整改写包，否则回退旧 3 项标题） */}
          <div className="bm-drawer-section">
            <div className="bm-section-label">
              <Copy size={13.5} />
              {cluster.scorecard
                ? "改写与传播弹药（点击一键复制）"
                : "改写标题候选（点击一键复制）"}
            </div>
            {cluster.scorecard ? (
              <div className="bm-rewrite-list">
                {[
                  {
                    key: "rw-sticker",
                    label: "贴图标题",
                    badgeCls: "bm-rtype-小绿书",
                    value: cluster.scorecard.rewrites.stickerTitle,
                  },
                  {
                    key: "rw-article",
                    label: "长文标题",
                    badgeCls: "bm-rtype-公众号",
                    value: cluster.scorecard.rewrites.articleTitle,
                  },
                  {
                    key: "rw-ocr",
                    label: "首图 OCR",
                    badgeCls: "bm-rtype-ocr",
                    value: cluster.scorecard.rewrites.ocrKeywords.join(" / "),
                  },
                  {
                    key: "rw-opening",
                    label: "活人感开篇",
                    badgeCls: "bm-rtype-soft",
                    value: cluster.scorecard.rewrites.humanOpening,
                  },
                  {
                    key: "rw-quote",
                    label: "可转述金句",
                    badgeCls: "bm-rtype-quote",
                    value: cluster.scorecard.rewrites.quotableLine,
                  },
                  {
                    key: "rw-comment",
                    label: "评论区提问",
                    badgeCls: "bm-rtype-短视频",
                    value: cluster.scorecard.rewrites.commentQuestion,
                  },
                ]
                  .filter((item) => Boolean(item.value))
                  .map((item) => {
                    const copied = copiedKey === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`bm-rewrite-card ${copied ? "copied" : ""}`}
                        onClick={() => void copyText(item.key, item.value)}
                        title={`点击复制${item.label}`}
                      >
                        <span className={`bm-rewrite-type ${item.badgeCls}`}>
                          {item.label}
                        </span>
                        <span className="bm-rewrite-title">{item.value}</span>
                        <span className="bm-rewrite-action">
                          {copied ? <Check size={13} /> : <Copy size={13} />}
                          {copied ? "已复制" : "复制"}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ) : (
              <div className="bm-rewrite-list">
                {cluster.rewriteTitles.map((cand, idx) => {
                  const key = `title-${idx}`;
                  const copied = copiedKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`bm-rewrite-card ${copied ? "copied" : ""}`}
                      onClick={() => void copyText(key, cand.title)}
                      title="点击复制该标题"
                    >
                      <span className={`bm-rewrite-type bm-rtype-${cand.type}`}>
                        {cand.type}
                      </span>
                      <span className="bm-rewrite-title">{cand.title}</span>
                      <span className="bm-rewrite-action">
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        {copied ? "已复制" : "复制"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 后续延展链路 followup_chain */}
          {cluster.scorecard && cluster.scorecard.followup_chain.length > 0 && (
            <div className="bm-drawer-section">
              <div className="bm-section-label">
                <Layers size={13.5} />
                后续延展选题链（followup_chain）
              </div>
              <ol className="bm-followup-list">
                {cluster.scorecard.followup_chain.map((step, i) => (
                  <li key={`followup-${i}`}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {/* 跨账号原稿视角对比 */}
          <div className="bm-drawer-section">
            <div className="bm-section-label">
              <Layers size={13.5} />
              跨账号原稿视角对比（{cluster.sources.length} 篇）
            </div>
            <div className="bm-compare-list">
              {cluster.sources.map((src, idx) => (
                <div key={`${src.item.raw.item_hash}-${idx}`} className="bm-compare-card">
                  <div className="bm-compare-head">
                    <span className="bm-compare-account">{src.account}</span>
                    <span className="bm-chip">{src.domain}</span>
                    <span className="bm-chip bm-chip-soft">{src.stance}</span>
                    <span className="bm-compare-time">{formatRelativeTime(src.publishedAt)}</span>
                  </div>
                  <div className="bm-compare-title-row">
                    {src.url ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bm-compare-title"
                      >
                        {src.title}
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span className="bm-compare-title">{src.title}</span>
                    )}
                  </div>
                  {src.summary && <p className="bm-compare-summary">{src.summary}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="drawer-footer bm-drawer-footer">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyText("brief", buildClusterMarkdownBrief(cluster))}
          >
            {copiedKey === "brief" ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === "brief" ? "已复制简报" : "复制选题简报"}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isPooled ? "btn-primary" : ""}`}
            onClick={() => onTogglePool(cluster)}
          >
            <Bookmark size={13} />
            {isPooled ? "已在选题池" : "加入选题池"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onSendToEvaluator(cluster)}
          >
            <ClipboardCheck size={13} />
            送入 AI 评价改题
          </button>
          <button
            type="button"
            className="btn btn-sm btn-teal"
            onClick={() => onSendToPoster(cluster)}
          >
            <Palette size={13} />
            一键海报
          </button>
        </div>
      </aside>
    </div>
  );
}
