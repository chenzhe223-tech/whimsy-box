import { useState } from "react";
import { Check, Copy, Download, Trash2, X } from "lucide-react";
import type { RawItem } from "../types/api";
import { buildBriefMarkdown, downloadMarkdown, getPlatformLabel } from "../utils/exportBrief";

interface BriefDrawerProps {
  open: boolean;
  items: RawItem[];
  onClose: () => void;
  onRemoveItem: (hash: string) => void;
  onClearAll: () => void;
}

export function BriefDrawer({
  open,
  items,
  onClose,
  onRemoveItem,
  onClearAll,
}: BriefDrawerProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const markdown = buildBriefMarkdown(items, "精选选题简报");
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  const handleCopy = async () => {
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    downloadMarkdown(markdown, `[WhimsyBox]_${today}_选题简报.md`);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h3 style={{ fontSize: 16 }}>选题篮与每日简报导出</h3>
            <p style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              已选 {items.length} 条热点 · 可直接导出为公众号/视频号选题底稿
            </p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {items.length === 0 ? (
            <div className="empty-state">
              <p>选题篮为空。在热点列表点击“加入选题篮”，或直接导出当前看板 Top 热点。</p>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {items.map((item) => (
                  <div
                    key={item.item_hash}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 10px",
                      border: "1px solid var(--border)",
                      borderRadius: 7,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 500,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {getPlatformLabel(item.platform)} · {item.category} · 热度{" "}
                        {item.hot_score.toFixed(1)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => onRemoveItem(item.item_hash)}
                      title="移出"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <div className="panel-title" style={{ marginBottom: 6 }}>
                  Markdown 简报预览
                </div>
                <pre className="md-preview">{markdown}</pre>
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn"
            disabled={items.length === 0}
            onClick={onClearAll}
          >
            <Trash2 size={14} />
            清空
          </button>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn"
              disabled={items.length === 0}
              onClick={handleCopy}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "已复制" : "复制 Markdown"}
            </button>
            <button
              type="button"
              className="btn btn-teal"
              disabled={items.length === 0}
              onClick={handleDownload}
            >
              <Download size={14} />
              下载 .md 简报
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
