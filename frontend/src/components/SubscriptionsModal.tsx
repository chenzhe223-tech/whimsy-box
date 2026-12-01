import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Rss, Trash2, X } from "lucide-react";
import {
  addCustomFeed,
  collectCustomFeeds,
  deleteCustomFeed,
  fetchCustomFeeds,
} from "../api/client";
import type { CustomFeed } from "../types/api";
import { getPlatformLabel } from "../utils/exportBrief";

interface SubscriptionsModalProps {
  open: boolean;
  onClose: () => void;
  onCollected: (summary: string) => void;
}

export function SubscriptionsModal({
  open,
  onClose,
  onCollected,
}: SubscriptionsModalProps) {
  const [feeds, setFeeds] = useState<CustomFeed[]>([]);
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("wechat_mp");
  const [category, setCategory] = useState("公众号标杆");
  const [feedUrl, setFeedUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [error, setError] = useState("");

  const loadFeeds = useCallback(async () => {
    try {
      const list = await fetchCustomFeeds();
      setFeeds(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadFeeds();
    }
  }, [open, loadFeeds]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !feedUrl.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      await addCustomFeed({
        name: name.trim(),
        platform,
        category: category.trim() || "公众号标杆",
        feed_url: feedUrl.trim(),
      });
      setName("");
      setFeedUrl("");
      await loadFeeds();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteCustomFeed(id);
    await loadFeeds();
  };

  const handleCollect = async () => {
    setCollecting(true);
    setError("");
    try {
      const results = await collectCustomFeeds();
      const ok = results.filter((r) => r.status === "ok").length;
      const inserted = results.reduce((sum, r) => sum + r.inserted_count, 0);
      onCollected(`L2 订阅源采集完成：${ok}/${results.length} 成功，新增 ${inserted} 条内容。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCollecting(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 6 }}>
              <Rss size={16} /> L2 封闭生态订阅源管理
            </h3>
            <p style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              接入 WeWe-RSS / We-MP-RSS / RSSHub 桥接的公众号标杆号、视频号与小红书源
            </p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <form onSubmit={handleAdd} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10 }}
                placeholder="标杆号/源名称（如：晚点LatePost）"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <select
                className="select-ctrl"
                style={{ height: 38 }}
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
              >
                <option value="wechat_mp">微信公众号 (wechat_mp)</option>
                <option value="wechat_video">微信视频号 (wechat_video)</option>
                <option value="xiaohongshu">小红书 (xiaohongshu)</option>
                <option value="custom_rss">自定义垂类 RSS</option>
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 8 }}>
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10 }}
                placeholder="赛道分类"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10 }}
                placeholder="RSS / Atom 订阅地址 (http://...)"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={14} />
              {submitting ? "添加中..." : "添加 L2 订阅源"}
            </button>
          </form>

          {error && <div className="banner banner-error">{error}</div>}

          <div className="panel-title">已配置订阅源 ({feeds.length})</div>
          {feeds.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              尚未添加 L2 标杆订阅源。填入 WeWe-RSS 或 RSSHub 地址即可开始追踪同赛道头部号。
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {feeds.map((f) => (
                <div
                  key={f.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 10px",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {f.name}{" "}
                      <span className="pill pill-platform">{getPlatformLabel(f.platform)}</span>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--ink-muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {f.category} · {f.feed_url}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    title="删除订阅源"
                    onClick={() => void handleDelete(f.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            采集后将自动合并至趋势雷达聚类
          </span>
          <button
            type="button"
            className="btn btn-teal"
            disabled={feeds.length === 0 || collecting}
            onClick={handleCollect}
          >
            <RefreshCw size={14} className={collecting ? "spin" : ""} />
            {collecting ? "采集中..." : "立即采集 L2 订阅源"}
          </button>
        </div>
      </div>
    </div>
  );
}
