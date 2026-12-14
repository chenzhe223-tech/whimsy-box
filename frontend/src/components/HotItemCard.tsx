import { useMemo, useState } from "react";
import {
  BookmarkCheck,
  BookmarkPlus,
  ExternalLink,
  FileSearch,
  Flame,
  Sparkles,
} from "lucide-react";
import { fetchDeepNote } from "../api/client";
import type { DeepNote, RawItem } from "../types/api";
import {
  formatHeatMetric,
  formatRelativeTime,
  getPlatformLabel,
  getPlatformTheme,
} from "../utils/exportBrief";
import { VIRAL_GOAL_META, evaluateItemViralProfile } from "../utils/viralEngine";

interface HotItemCardProps {
  item: RawItem;
  index: number;
  pinned: boolean;
  viewMode: "grid" | "list";
  onTogglePin: (item: RawItem) => void;
  onSendItemToStudio: (item: RawItem) => void;
}

export function HotItemCard({
  item,
  index,
  pinned,
  viewMode,
  onTogglePin,
  onSendItemToStudio,
}: HotItemCardProps) {
  const [deepNote, setDeepNote] = useState<DeepNote | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);

  const displayRank = item.rank ?? index + 1;
  const rankClass =
    displayRank === 1
      ? "rank-1"
      : displayRank === 2
      ? "rank-2"
      : displayRank === 3
      ? "rank-3"
      : "";

  const platTheme = getPlatformTheme(item.platform);
  const heatText = formatHeatMetric(item.summary, item.metrics);
  const isHot = item.hot_score >= 85;
  const viralProfile = useMemo(() => evaluateItemViralProfile(item), [item]);
  const p1Meta = VIRAL_GOAL_META[viralProfile.primaryGoal];
  const p2Meta = VIRAL_GOAL_META[viralProfile.secondaryGoal];

  const handleDeepFetch = async () => {
    setDeepLoading(true);
    try {
      const note = await fetchDeepNote({
        item_hash: item.item_hash,
        url: item.url,
        platform: item.platform,
        title: item.title,
      });
      setDeepNote(note);
    } finally {
      setDeepLoading(false);
    }
  };

  if (viewMode === "list") {
    return (
      <article className={`intel-card list-mode ${pinned ? "pinned" : ""}`}>
        <span className={`rank-num ${rankClass}`}>{displayRank}</span>

        <span
          className="plat-badge"
          style={{ background: platTheme.bg, color: platTheme.text, flexShrink: 0 }}
        >
          <span className="plat-dot" style={{ background: platTheme.dot }} />
          {getPlatformLabel(item.platform)}
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          {item.url ? (
            <a
              className="item-title"
              style={{ WebkitLineClamp: 1, fontSize: 14 }}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {item.title}
            </a>
          ) : (
            <div className="item-title" style={{ WebkitLineClamp: 1, fontSize: 14 }}>
              {item.title}
            </div>
          )}
          {deepNote && (
            <div className="deep-preview-box">
              <strong>L3 深挖（{deepNote.provider}）</strong>：{deepNote.note || deepNote.full_text.slice(0, 180)}
            </div>
          )}
        </div>

        <span
          style={{
            flexShrink: 0,
            fontSize: 11,
            fontWeight: 700,
            padding: "2px 7px",
            borderRadius: 99,
            background: p1Meta.bgTint,
            color: p1Meta.color,
            border: `1px solid ${p1Meta.borderTint}`,
          }}
          title={`智能爆款优先级：P1 ${p1Meta.label}(${viralProfile.scores[viralProfile.primaryGoal]}) → P2 ${p2Meta.label}(${viralProfile.scores[viralProfile.secondaryGoal]})`}
        >
          {p1Meta.badgeText} {viralProfile.scores[viralProfile.primaryGoal]}
        </span>

        <span className="foot-info" style={{ flexShrink: 0, maxWidth: 160 }}>
          {heatText}
        </span>

        <span className={`heat-chip ${isHot ? "hot" : ""}`} style={{ flexShrink: 0, width: 52, justifyContent: "flex-end" }}>
          {isHot && <Flame size={12} />}
          {item.hot_score.toFixed(1)}
        </span>

        <div className="micro-actions">
          <button
            type="button"
            className="micro-btn"
            disabled={deepLoading}
            onClick={() => void handleDeepFetch()}
            title="按需深挖正文/评论"
          >
            <FileSearch size={13} />
          </button>
          <button
            type="button"
            className="micro-btn think"
            onClick={() => onSendItemToStudio(item)}
            title="送入四角色深思工坊"
          >
            <Sparkles size={13} />
          </button>
          <button
            type="button"
            className={`micro-btn ${pinned ? "active" : ""}`}
            onClick={() => onTogglePin(item)}
            title={pinned ? "移出选题篮" : "加入选题篮"}
          >
            {pinned ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className={`intel-card ${pinned ? "pinned" : ""}`}>
      <div>
        <div className="card-head">
          <div className="card-meta-left">
            <span className={`rank-num ${rankClass}`}>{displayRank}</span>
            <span
              className="plat-badge"
              style={{ background: platTheme.bg, color: platTheme.text }}
            >
              <span className="plat-dot" style={{ background: platTheme.dot }} />
              {getPlatformLabel(item.platform)}
            </span>
            <span className="pill pill-category">{item.category}</span>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: 99,
                background: p1Meta.bgTint,
                color: p1Meta.color,
                border: `1px solid ${p1Meta.borderTint}`,
              }}
              title={`爆款基因：${viralProfile.archetype}｜P1 ${p1Meta.label}(${viralProfile.scores[viralProfile.primaryGoal]}) → P2 ${p2Meta.label}(${viralProfile.scores[viralProfile.secondaryGoal]})`}
            >
              {p1Meta.badgeText} {viralProfile.scores[viralProfile.primaryGoal]}
            </span>
          </div>

          <span className={`heat-chip ${isHot ? "hot" : ""}`} title="综合初始热度">
            {isHot && <Flame size={13} />}
            {item.hot_score.toFixed(1)}
          </span>
        </div>

        <div style={{ marginTop: 10 }}>
          {item.url ? (
            <a
              className="item-title"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {item.title}
              <ExternalLink
                size={12}
                style={{ display: "inline", marginLeft: 5, opacity: 0.45, verticalAlign: "middle" }}
              />
            </a>
          ) : (
            <div className="item-title">{item.title}</div>
          )}

          {heatText && <p className="item-summary">{heatText}</p>}
        </div>

        {deepNote && (
          <div className="deep-preview-box">
            <div style={{ fontWeight: 600, marginBottom: 3, color: "var(--ink)" }}>
              L3 深挖 · {deepNote.provider}（{deepNote.status}）
            </div>
            {deepNote.note && (
              <div style={{ color: "var(--ink-muted)", marginBottom: 4 }}>{deepNote.note}</div>
            )}
            <div style={{ whiteSpace: "pre-wrap", maxHeight: 110, overflowY: "auto" }}>
              {deepNote.full_text.slice(0, 420)}
            </div>
          </div>
        )}
      </div>

      <div className="card-foot">
        <div className="foot-info">
          <span
            title={
              item.published_at
                ? `发布于 ${formatRelativeTime(item.published_at)} · 采集于 ${formatRelativeTime(item.fetched_at)}`
                : `采集于 ${formatRelativeTime(item.fetched_at)}`
            }
          >
            {formatRelativeTime(item.published_at || item.fetched_at)}
          </span>
          {item.author && <span>· {item.author}</span>}
        </div>

        <div className="micro-actions">
          <button
            type="button"
            className="micro-btn"
            disabled={deepLoading}
            onClick={() => void handleDeepFetch()}
            title="按需深挖正文与评论"
          >
            <FileSearch size={12.5} />
            <span>{deepLoading ? "深挖中" : "深挖"}</span>
          </button>
          <button
            type="button"
            className="micro-btn think"
            onClick={() => onSendItemToStudio(item)}
            title="送入多智能体深思工坊生成双端脚本"
          >
            <Sparkles size={12.5} />
            <span>深思</span>
          </button>
          <button
            type="button"
            className={`micro-btn ${pinned ? "active" : ""}`}
            onClick={() => onTogglePin(item)}
          >
            {pinned ? <BookmarkCheck size={12.5} /> : <BookmarkPlus size={12.5} />}
            <span>{pinned ? "已入篮" : "入篮"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
