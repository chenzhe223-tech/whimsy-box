import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  ExternalLink,
  Palette,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  addCustomFeed,
  collectCustomFeeds,
  collectSingleCustomFeed,
  deleteCustomFeed,
  fetchCustomFeedItems,
  fetchCustomFeeds,
  getWeWeRssBase,
  isWechatAccountPseudoUrl,
  isWechatSingleArticleUrl,
  setWeWeRssBase,
} from "../api/client";
import type { CustomFeed, RawItem } from "../types/api";
import { formatRelativeTime, getPlatformLabel } from "../utils/exportBrief";

interface L2SubscriptionsViewProps {
  pinnedHashes: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onSendItemToStudio: (item: RawItem) => void;
  onSendToPublish: (title: string, subtitle: string, items: RawItem[]) => void;
}

export function L2SubscriptionsView({
  pinnedHashes,
  onTogglePin,
  onSendItemToStudio,
  onSendToPublish,
}: L2SubscriptionsViewProps) {
  const [feeds, setFeeds] = useState<CustomFeed[]>([]);
  const [selectedFeedId, setSelectedFeedId] = useState<number | "all">("all");
  const [itemsByFeed, setItemsByFeed] = useState<Record<number, RawItem[]>>({});
  const [searchKeyword, setSearchKeyword] = useState("");
  const [contentFilter, setContentFilter] = useState<"all" | "sticker_post">("all");
  const [weweBase, setWeweBase] = useState(() => getWeWeRssBase());
  const [weweExpanded, setWeweExpanded] = useState(false);

  // Add form state
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("wechat_mp");
  const [category, setCategory] = useState("公众号标杆");
  const [feedUrl, setFeedUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [refreshingId, setRefreshingId] = useState<number | "all" | null>(null);
  const [notice, setNotice] = useState<{ type: "info" | "error"; text: string } | null>(null);

  const loadAllFeedsAndItems = useCallback(async () => {
    try {
      const list = await fetchCustomFeeds();
      setFeeds(list);
      const entries = await Promise.all(
        list.map(async (f) => {
          const items = await fetchCustomFeedItems(f.id);
          return [f.id, items] as const;
        })
      );
      const nextMap: Record<number, RawItem[]> = {};
      for (const [id, listItems] of entries) {
        nextMap[id] = listItems;
      }
      setItemsByFeed(nextMap);
      setSelectedFeedId((prev) => {
        if (prev !== "all" && list.some((f) => f.id === prev)) return prev;
        return list.length > 0 ? list[0].id : "all";
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  useEffect(() => {
    void loadAllFeedsAndItems();
  }, [loadAllFeedsAndItems]);

  const activeFeed = useMemo(
    () => (selectedFeedId === "all" ? null : feeds.find((f) => f.id === selectedFeedId) || null),
    [feeds, selectedFeedId]
  );

  const visibleItems = useMemo(() => {
    const raw =
      selectedFeedId === "all"
        ? feeds.flatMap((f) => itemsByFeed[f.id] || [])
        : itemsByFeed[selectedFeedId] || [];
    const sorted = [...raw].sort((a, b) =>
      (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
    );
    const kw = searchKeyword.trim().toLowerCase();
    return sorted.filter((i) => {
      if (contentFilter === "sticker_post" && i.metrics?.content_type !== "sticker_post") {
        return false;
      }
      if (!kw) return true;
      return `${i.title} ${i.summary} ${i.author || ""}`.toLowerCase().includes(kw);
    });
  }, [feeds, itemsByFeed, selectedFeedId, searchKeyword, contentFilter]);

  const totalL2Count = useMemo(
    () => feeds.reduce((sum, f) => sum + (itemsByFeed[f.id]?.length || 0), 0),
    [feeds, itemsByFeed]
  );

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const resolvedFeedUrl =
      feedUrl.trim() ||
      (platform === "wechat_mp" ? `wechat://account/${encodeURIComponent(name.trim())}` : "");
    if (!resolvedFeedUrl) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await addCustomFeed({
        name: name.trim(),
        platform,
        category: category.trim() || "公众号标杆",
        feed_url: resolvedFeedUrl,
      });
      setName("");
      setFeedUrl("");
      setFeeds((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setSelectedFeedId(created.id);

      // 自动根据订阅链接拉取该公众号全部内容
      setRefreshingId(created.id);
      const { result, items } = await collectSingleCustomFeed(created);
      setItemsByFeed((prev) => ({ ...prev, [created.id]: items }));
      if (result.status === "ok") {
        setNotice({
          type: "info",
          text: `已订阅「${created.name}」并自动拉取 ${items.length} 篇文章（新增 ${result.inserted_count} 篇）。`,
        });
      } else {
        setNotice({
          type: "error",
          text: `已保存订阅「${created.name}」，但拉取失败：${result.error_message || "请检查订阅链接是否为有效的 RSS / Atom / WeWe-RSS 地址"}`,
        });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
      setRefreshingId(null);
    }
  };

  const handleRefreshSingle = async (feed: CustomFeed) => {
    setRefreshingId(feed.id);
    setNotice(null);
    try {
      const { result, items } = await collectSingleCustomFeed(feed);
      setItemsByFeed((prev) => ({ ...prev, [feed.id]: items }));
      if (result.status === "ok") {
        setNotice({
          type: "info",
          text: `「${feed.name}」刷新完成：共 ${items.length} 篇文章（本次新增 ${result.inserted_count} 篇）。`,
        });
      } else {
        setNotice({
          type: "error",
          text: `「${feed.name}」拉取失败：${result.error_message || "订阅源暂不可达"}`,
        });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefreshAll = async () => {
    if (feeds.length === 0) return;
    setRefreshingId("all");
    setNotice(null);
    try {
      const results = await collectCustomFeeds();
      const entries = await Promise.all(
        feeds.map(async (f) => {
          const items = await fetchCustomFeedItems(f.id);
          return [f.id, items] as const;
        })
      );
      const nextMap: Record<number, RawItem[]> = {};
      for (const [id, listItems] of entries) {
        nextMap[id] = listItems;
      }
      setItemsByFeed(nextMap);
      const ok = results.filter((r) => r.status === "ok").length;
      const inserted = results.reduce((sum, r) => sum + r.inserted_count, 0);
      setNotice({
        type: "info",
        text: `全部 L2 订阅刷新完成：${ok}/${results.length} 个订阅源成功，新增 ${inserted} 篇文章。`,
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRefreshingId(null);
    }
  };

  const handleDelete = async (feed: CustomFeed) => {
    await deleteCustomFeed(feed.id);
    setFeeds((prev) => {
      const next = prev.filter((f) => f.id !== feed.id);
      if (selectedFeedId === feed.id) {
        setSelectedFeedId(next.length > 0 ? next[0].id : "all");
      }
      return next;
    });
    setItemsByFeed((prev) => {
      const copy = { ...prev };
      delete copy[feed.id];
      return copy;
    });
  };

  return (
    <div className="l2-workspace">
      {/* 左侧：独立 L2 订阅源管理与公众号目录 */}
      <aside className="l2-sidebar">
        <div className="l2-card">
          <div className="l2-card-head">
            <Rss size={15} />
            <span>新增公众号 / 标杆源订阅</span>
          </div>
          <p className="l2-hint">
            支持<strong>仅填公众号名称</strong>（零配置自动聚合多篇公开文章）、粘贴单篇链接，或填入 WeWe-RSS / RSSHub 链接拉取<strong>100% 全部历史文章 + 贴图</strong>。
          </p>
          <form onSubmit={handleAddFeed} className="l2-form">
            <input
              className="search-input"
              style={{ paddingLeft: 10, paddingRight: 10 }}
              placeholder="公众号 / 标杆号名称（如：量子位、晚点LatePost）"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <select
                className="select-ctrl"
                style={{ height: 36 }}
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
              >
                <option value="wechat_mp">微信公众号</option>
                <option value="wechat_video">微信视频号</option>
                <option value="xiaohongshu">小红书</option>
                <option value="custom_rss">自定义 RSS</option>
              </select>
              <input
                className="search-input"
                style={{ paddingLeft: 10, paddingRight: 10, height: 36 }}
                placeholder="赛道分类"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <input
              className="search-input"
              style={{ paddingLeft: 10, paddingRight: 10 }}
              placeholder={
                platform === "wechat_mp"
                  ? "可选：RSS/WeWe-RSS 链接或微信文章链接（留空则按号名聚合）"
                  : "订阅链接 (https://.../feed.xml 或 .atom)"
              }
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              required={platform !== "wechat_mp"}
            />
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={14} />
              {submitting ? "正在订阅并拉取..." : "添加并自动拉取全部文章"}
            </button>
          </form>

          {/* WeWe-RSS 全量桥接配置 */}
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: "100%", justifyContent: "space-between" }}
              onClick={() => setWeweExpanded((v) => !v)}
            >
              <span>🔌 微信全量+贴图桥接 (WeWe-RSS)</span>
              <span style={{ fontSize: 11, color: weweBase ? "var(--teal)" : "var(--ink-muted)" }}>
                {weweBase ? "已配置" : "未配置"}
              </span>
            </button>
            {weweExpanded && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                <p style={{ fontSize: 11.5, color: "var(--ink-muted)", margin: 0, lineHeight: 1.5 }}>
                  微信单篇链接不含历史列表。配置免费自建的 <strong>WeWe-RSS</strong>（微信读书接口，Zeabur/Docker 1分钟部署）后，输入公众号名即可自动同步<strong>全部历史文章 + 贴图（小绿书）</strong>。
                </p>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="search-input"
                    style={{ paddingLeft: 8, paddingRight: 8, height: 32, fontSize: 12 }}
                    placeholder="https://your-wewe-rss.zeabur.app"
                    value={weweBase}
                    onChange={(e) => setWeweBase(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setWeWeRssBase(weweBase);
                      setNotice({
                        type: "info",
                        text: weweBase.trim()
                          ? "已保存 WeWe-RSS 全量桥接地址，刷新公众号即可同步全部文章与贴图。"
                          : "已清空 WeWe-RSS 地址，当前使用零配置全网聚合模式。",
                      });
                    }}
                  >
                    保存
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="l2-card">
          <div className="l2-card-head" style={{ justifyContent: "space-between" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Rss size={14} /> 已订阅目录 ({feeds.length})
            </span>
            {feeds.length > 0 && (
              <button
                type="button"
                className="btn-icon"
                title="刷新全部 L2 订阅源"
                disabled={refreshingId !== null}
                onClick={() => void handleRefreshAll()}
              >
                <RefreshCw size={13.5} className={refreshingId === "all" ? "spin" : ""} />
              </button>
            )}
          </div>

          <div className="l2-feed-list">
            <button
              type="button"
              className={`l2-feed-item ${selectedFeedId === "all" ? "active" : ""}`}
              onClick={() => setSelectedFeedId("all")}
            >
              <div className="l2-feed-item-main">
                <strong>全部 L2 订阅内容</strong>
                <span>独立于全网 L1 热点</span>
              </div>
              <span className="l2-count-badge">{totalL2Count}</span>
            </button>

            {feeds.length === 0 ? (
              <div className="l2-empty-mini">
                暂无已订阅公众号，请在上方填入订阅链接。
              </div>
            ) : (
              feeds.map((feed) => {
                const count = itemsByFeed[feed.id]?.length || 0;
                const isSelected = selectedFeedId === feed.id;
                const isRefreshing = refreshingId === feed.id || refreshingId === "all";
                return (
                  <div
                    key={feed.id}
                    className={`l2-feed-item ${isSelected ? "active" : ""}`}
                    onClick={() => setSelectedFeedId(feed.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setSelectedFeedId(feed.id);
                    }}
                  >
                    <div className="l2-feed-item-main">
                      <strong>{feed.name}</strong>
                      <span>
                        {getPlatformLabel(feed.platform)} · {feed.category}
                      </span>
                    </div>
                    <div className="l2-feed-item-actions" onClick={(e) => e.stopPropagation()}>
                      <span className="l2-count-badge">{count}</span>
                      <button
                        type="button"
                        className="btn-icon"
                        title="刷新该订阅源"
                        disabled={refreshingId !== null}
                        onClick={() => void handleRefreshSingle(feed)}
                      >
                        <RefreshCw size={12.5} className={isRefreshing ? "spin" : ""} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        title="删除订阅"
                        onClick={() => void handleDelete(feed)}
                      >
                        <Trash2 size={12.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* 右侧：该订阅公众号的独立全部内容列表 */}
      <section className="l2-content">
        <div className="l2-content-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h2 style={{ fontSize: 17, margin: 0 }}>
                {activeFeed ? activeFeed.name : "全部 L2 订阅内容"}
              </h2>
              {activeFeed && (
                <span className="pill pill-platform">{getPlatformLabel(activeFeed.platform)}</span>
              )}
              <span className="pill">共 {visibleItems.length} 篇文章</span>
            </div>
            {activeFeed ? (
              <a
                href={activeFeed.feed_url}
                target="_blank"
                rel="noopener noreferrer"
                className="l2-source-link"
              >
                <ExternalLink size={12} />
                {activeFeed.feed_url}
              </a>
            ) : (
              <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                此处仅显示你手动订阅的 L2 公众号/标杆源文章，完全独立于全网热点流。
              </div>
            )}
          </div>

          <div className="l2-header-actions">
            {activeFeed && (
              <button
                type="button"
                className="btn"
                disabled={refreshingId !== null}
                onClick={() => void handleRefreshSingle(activeFeed)}
              >
                <RefreshCw
                  size={13.5}
                  className={refreshingId === activeFeed.id ? "spin" : ""}
                />
                刷新该号全部文章
              </button>
            )}
            {visibleItems.length > 0 && (
              <button
                type="button"
                className="btn btn-teal"
                onClick={() =>
                  onSendToPublish(
                    activeFeed ? `${activeFeed.name} · 精选内容速览` : "L2 标杆订阅精选速览",
                    `共收录 ${visibleItems.length} 篇订阅原文 · MERIDIAN L2 独立订阅专栏`,
                    visibleItems.slice(0, 6)
                  )
                }
              >
                <Palette size={13.5} />
                一键生成海报
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className={`banner ${notice.type === "error" ? "banner-error" : "banner-info"}`}>
            <span>{notice.text}</span>
            <button type="button" className="btn-icon" onClick={() => setNotice(null)}>
              ×
            </button>
          </div>
        )}

        {activeFeed && (isWechatSingleArticleUrl(activeFeed.feed_url) || isWechatAccountPseudoUrl(activeFeed.feed_url)) && (
          <div className="banner banner-info">
            <span>
              {weweBase
                ? `已启用 WeWe-RSS 全量桥接（${weweBase}）：优先拉取「${activeFeed.name}」全部历史文章与贴图（图文/小绿书）。`
                : `当前为「零配置公众号全网聚合模式」：已通过多源公开索引为「${activeFeed.name}」聚合近期文章（突破单篇链接限制）。若需 100% 全量历史与贴图，请在左侧配置免费 WeWe-RSS 地址。`}
            </span>
          </div>
        )}

        <div className="l2-search-bar" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={14} className="l2-search-icon" />
            <input
              className="search-input"
              placeholder={
                activeFeed
                  ? `在「${activeFeed.name}」的文章中检索...`
                  : "在已订阅的 L2 全部文章中检索..."
              }
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              className={`btn btn-sm ${contentFilter === "all" ? "btn-primary" : ""}`}
              onClick={() => setContentFilter("all")}
            >
              全部内容
            </button>
            <button
              type="button"
              className={`btn btn-sm ${contentFilter === "sticker_post" ? "btn-primary" : ""}`}
              onClick={() => setContentFilter("sticker_post")}
            >
              仅看贴图/图文
            </button>
          </div>
        </div>

        {feeds.length === 0 ? (
          <div className="empty-state" style={{ padding: "48px 24px" }}>
            <Rss size={28} style={{ opacity: 0.4, marginBottom: 8 }} />
            <p style={{ fontWeight: 600, marginBottom: 6 }}>L2 独立订阅专栏为空</p>
            <p style={{ fontSize: 12.5, color: "var(--ink-muted)", maxWidth: 460, margin: "0 auto" }}>
              在左侧填入公众号的 RSS / Atom / WeWe-RSS / RSSHub 订阅链接，系统会自动抓取并单独展示该公众号的全部内容，不会混入首页全网热点流。
            </p>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="empty-state" style={{ padding: "40px 24px" }}>
            <p style={{ marginBottom: 10 }}>
              {searchKeyword
                ? "当前关键词未匹配到该订阅源下的文章。"
                : "尚未拉取到文章内容，点击下方按钮立即抓取该订阅链接下的全部内容。"}
            </p>
            {activeFeed && !searchKeyword && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={refreshingId !== null}
                onClick={() => void handleRefreshSingle(activeFeed)}
              >
                <RefreshCw size={14} className={refreshingId === activeFeed.id ? "spin" : ""} />
                立即拉取「{activeFeed.name}」全部内容
              </button>
            )}
          </div>
        ) : (
          <div className="l2-article-list">
            {visibleItems.map((item, idx) => {
              const pinned = pinnedHashes.has(item.item_hash);
              return (
                <article key={item.item_hash} className="l2-article-card">
                  <div className="l2-article-meta">
                    <span className="l2-article-index">#{idx + 1}</span>
                    <span className="pill pill-platform">
                      {item.author || getPlatformLabel(item.platform)}
                    </span>
                    <span className="pill">{item.category}</span>
                    {item.metrics?.content_type === "sticker_post" && (
                      <span className="pill" style={{ background: "rgba(232,93,4,0.12)", color: "#e85d04", borderColor: "rgba(232,93,4,0.3)" }}>
                        🖼️ 贴图/图文
                      </span>
                    )}
                    <span className="l2-article-time">
                      {formatRelativeTime(item.published_at || item.fetched_at)}
                    </span>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="l2-article-title"
                  >
                    {item.title}
                  </a>
                  {item.summary && <p className="l2-article-summary">{item.summary}</p>}
                  <div className="l2-article-actions">
                    <button
                      type="button"
                      className={`btn btn-sm ${pinned ? "btn-primary" : ""}`}
                      onClick={() => onTogglePin(item)}
                    >
                      <Bookmark size={12.5} />
                      {pinned ? "已入选题篮" : "加入选题篮"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onSendItemToStudio(item)}
                    >
                      <Sparkles size={12.5} />
                      深思拆解
                    </button>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm"
                    >
                      <ExternalLink size={12.5} />
                      阅读原文
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
