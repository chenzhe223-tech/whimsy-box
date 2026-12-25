import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CustomFeed } from "../types/api";
import type { MatrixAccountHealth } from "../utils/benchmarkIntelEngine";
import { getPlatformLabel } from "../utils/exportBrief";

type HealthFilter = "all" | "high_yield" | "issue";

interface MatrixHealthViewProps {
  accounts: MatrixAccountHealth[];
  refreshingId: number | "all" | "domain" | null;
  onToggleMute: (feedId: number) => void;
  onRetestSingle: (feed: CustomFeed) => void;
  onDeleteFeed: (feed: CustomFeed) => void;
  onInspectFeed: (feed: CustomFeed) => void;
  onBatchRefreshAll: () => void;
}

export function MatrixHealthView({
  accounts,
  refreshingId,
  onToggleMute,
  onRetestSingle,
  onDeleteFeed,
  onInspectFeed,
  onBatchRefreshAll,
}: MatrixHealthViewProps) {
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [domainFilter, setDomainFilter] = useState<string>("全部领域");

  const stats = useMemo(() => {
    const total = accounts.length;
    const healthy = accounts.filter((a) => a.status === "healthy").length;
    const highYield = accounts.filter((a) => a.isHighYield).length;
    const issue = accounts.filter((a) => a.status === "idle" || a.status === "noisy").length;
    const muted = accounts.filter((a) => a.isMuted).length;
    return { total, healthy, highYield, issue, muted };
  }, [accounts]);

  const domains = useMemo(() => {
    const set = new Set<string>();
    for (const a of accounts) set.add(a.feed.category || "其他订阅");
    return ["全部领域", ...Array.from(set)];
  }, [accounts]);

  const visible = useMemo(() => {
    return accounts.filter((a) => {
      if (domainFilter !== "全部领域" && (a.feed.category || "其他订阅") !== domainFilter) {
        return false;
      }
      if (filter === "high_yield") return a.isHighYield;
      if (filter === "issue") return a.status === "idle" || a.status === "noisy";
      return true;
    });
  }, [accounts, filter, domainFilter]);

  return (
    <div className="bm-health-wrap">
      <div className="bm-health-header">
        <div>
          <h2 className="bm-health-title">
            <Activity size={17} />
            矩阵健康度治理
          </h2>
          <p className="bm-health-sub">
            共监测 <strong>{stats.total}</strong> 个对标号：健康活跃{" "}
            <strong>{stats.healthy}</strong> · 高产标杆 <strong>{stats.highYield}</strong> ·
            0篇/异常 <strong>{stats.issue}</strong> · 已静音 <strong>{stats.muted}</strong>。
            静音账号不会进入主雷达与共振计算，可随时恢复。
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={accounts.length === 0 || refreshingId !== null}
          onClick={onBatchRefreshAll}
        >
          <RefreshCw size={13} className={refreshingId === "all" ? "spin" : ""} />
          全量重测
        </button>
      </div>

      <div className="bm-health-toolbar">
        <div className="bm-seg-group" role="tablist">
          <button
            type="button"
            className={`bm-seg-btn ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            全部展示 ({stats.total})
          </button>
          <button
            type="button"
            className={`bm-seg-btn ${filter === "high_yield" ? "active" : ""}`}
            onClick={() => setFilter("high_yield")}
          >
            高产标杆 ({stats.highYield})
          </button>
          <button
            type="button"
            className={`bm-seg-btn ${filter === "issue" ? "active" : ""}`}
            onClick={() => setFilter("issue")}
          >
            仅看 0 篇/异常 ({stats.issue})
          </button>
        </div>

        <select
          className="select-ctrl bm-select"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
        >
          {domains.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {visible.length === 0 ? (
        <div className="empty-state" style={{ padding: "36px 20px" }}>
          当前筛选条件下暂无对标账号。
        </div>
      ) : (
        <div className="bm-health-grid">
          {visible.map((acc) => {
            const isRetesting = refreshingId === acc.feed.id || refreshingId === "all";
            return (
              <article
                key={acc.feed.id}
                className={`bm-health-card bm-hstatus-${acc.status}`}
              >
                <div className="bm-health-card-top">
                  <div style={{ minWidth: 0 }}>
                    <button
                      type="button"
                      className="bm-health-name"
                      onClick={() => onInspectFeed(acc.feed)}
                      title="查看该账号在主情报流中的样本"
                    >
                      {acc.feed.name}
                    </button>
                    <div className="bm-health-meta">
                      <span className="bm-chip">{acc.feed.category || "其他"}</span>
                      <span className="bm-chip bm-chip-soft">
                        {getPlatformLabel(acc.feed.platform)}
                      </span>
                      {acc.isHighYield && (
                        <span className="bm-chip bm-chip-emerald">高产标杆</span>
                      )}
                    </div>
                  </div>
                  <span className={`bm-status-pill bm-pill-${acc.status}`}>
                    {acc.status === "healthy" ? (
                      <CheckCircle2 size={12} />
                    ) : acc.status === "muted" ? (
                      <VolumeX size={12} />
                    ) : (
                      <AlertTriangle size={12} />
                    )}
                    {acc.statusLabel}
                  </span>
                </div>

                <div className="bm-health-kpis">
                  <div className="bm-hkpi">
                    <span>近 7 日样本</span>
                    <strong>{acc.recent7dCount}</strong>
                  </div>
                  <div className="bm-hkpi">
                    <span>有效 / 总抓</span>
                    <strong>
                      {acc.cleanCount}
                      <small>/{acc.totalRawCount}</small>
                    </strong>
                  </div>
                  <div className="bm-hkpi">
                    <span>共振贡献率</span>
                    <strong>{acc.resonanceRate}%</strong>
                  </div>
                </div>

                <p className="bm-health-diag">{acc.diagnosis}</p>

                <div className="bm-health-actions">
                  <button
                    type="button"
                    className={`btn btn-sm ${acc.isMuted ? "btn-primary" : ""}`}
                    onClick={() => onToggleMute(acc.feed.id)}
                  >
                    {acc.isMuted ? <Volume2 size={12.5} /> : <VolumeX size={12.5} />}
                    {acc.isMuted ? "恢复监测" : "暂时静音"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={refreshingId !== null}
                    onClick={() => onRetestSingle(acc.feed)}
                  >
                    <RefreshCw size={12.5} className={isRetesting ? "spin" : ""} />
                    单号重测
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="移除该对标号"
                    onClick={() => onDeleteFeed(acc.feed)}
                    style={{ marginLeft: "auto" }}
                  >
                    <Trash2 size={13.5} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
