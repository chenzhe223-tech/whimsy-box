import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Bot,
  Cpu,
  ExternalLink,
  Globe,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { collectAiSources, fetchAiOverview } from "../api/client";
import type { AiOverviewResponse, RawItem } from "../types/api";
import {
  formatRelativeTime,
  getPlatformLabel,
  getPlatformTheme,
} from "../utils/exportBrief";
import { AiAnalyticsBoard } from "./AnalyticsCharts";

interface AiRadarViewProps {
  pinnedSet: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onDeepThinkItem: (item: RawItem) => void;
  onSendToPublish: (payload: { title: string; subtitle: string; items: RawItem[] }) => void;
}

const SECTORS = [
  "",
  "具身智能与机器人",
  "大模型与Agent",
  "算力芯片与产业",
  "投融资与政策",
  "AI应用与生态",
];

export function AiRadarView({
  pinnedSet,
  onTogglePin,
  onDeepThinkItem,
  onSendToPublish,
}: AiRadarViewProps) {
  const [data, setData] = useState<AiOverviewResponse | null>(null);
  const [subSector, setSubSector] = useState<string>("");
  const [hours, setHours] = useState<number | undefined>(72);
  const [highSignalOnly, setHighSignalOnly] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [collecting, setCollecting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAiOverview({
        sub_sector: subSector || undefined,
        hours,
        limit: 25,
      });
      setData(res);
    } catch (err) {
      setStatusMsg(`加载 AI 专栏失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [subSector, hours]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCollectAi = async () => {
    setCollecting(true);
    setStatusMsg("正在并发采集美国（OpenAI / TechCrunch / Robot Report / HuggingFace）、中国（机器之心 / 量子位）及全球 arXiv 具身智能情报...");
    try {
      const res = await collectAiSources();
      const ok = res.filter((r) => r.status === "ok").length;
      const fetched = res.reduce((acc, r) => acc + r.fetched_count, 0);
      const inserted = res.reduce((acc, r) => acc + r.inserted_count, 0);
      setStatusMsg(`AI 专栏采集完成：${ok}/${res.length} 个信源成功，捕获 ${fetched} 条（新增 ${inserted} 条）。`);
      await loadData();
    } catch (err) {
      setStatusMsg(`采集失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCollecting(false);
    }
  };

  const handlePublishDigest = () => {
    if (!data) return;
    const picked = [
      ...data.embodied_items.slice(0, 2),
      ...data.us_items.slice(0, 2),
      ...data.cn_items.slice(0, 2),
    ];
    const dedup = Array.from(new Map(picked.map((i) => [i.item_hash, i])).values()).slice(0, 5);
    onSendToPublish({
      title: subSector ? `全球与中美 · ${subSector}前沿速报` : "中美 AI 与具身智能前沿情报速递",
      subtitle: `美国 ${data.by_region.US || 0} 条 · 中国 ${data.by_region.CN || 0} 条 · 全球开源 ${data.by_region.GLOBAL || 0} 条`,
      items: dedup,
    });
  };

  const renderCard = (item: RawItem, accentColor: string) => {
    const platTheme = getPlatformTheme(item.platform);
    const isPinned = pinnedSet.has(item.item_hash);
    return (
      <article
        key={item.item_hash}
        className="ai-card"
        style={{ borderLeftColor: accentColor }}
      >
        <div className="ai-card-meta">
          <span
            className="platform-pill"
            style={{ background: platTheme.bg, color: platTheme.text }}
          >
            <span className="platform-dot" style={{ background: platTheme.dot }} />
            {getPlatformLabel(item.platform)}
          </span>
          {item.sub_sector && <span className="ai-sector-tag">{item.sub_sector}</span>}
          <span className="ai-time">{formatRelativeTime(item.published_at || item.fetched_at)}</span>
        </div>

        <h4 className="ai-card-title">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noreferrer">
              {item.title}
              <ExternalLink size={12} style={{ marginLeft: 4, verticalAlign: "middle", opacity: 0.55 }} />
            </a>
          ) : (
            item.title
          )}
        </h4>

        {item.summary && <p className="ai-card-summary">{item.summary}</p>}

        <div className="ai-card-actions">
          <span className="ai-score-chip">热度 {item.hot_score.toFixed(1)}</span>
          <div className="ai-card-btns">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onDeepThinkItem(item)}
              title="送入四角色深思工坊"
            >
              <Sparkles size={12} /> 深思
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onSendToPublish({
                  title: item.title,
                  subtitle: `${item.region || "GLOBAL"} · ${item.sub_sector || "AI 前沿"} · ${getPlatformLabel(item.platform)}`,
                  items: [item],
                })
              }
              title="一键生成信息海报或动态视频"
            >
              <Send size={12} /> 做海报/视频
            </button>
            <button
              type="button"
              className={`btn btn-sm ${isPinned ? "btn-pinned" : ""}`}
              onClick={() => onTogglePin(item)}
            >
              <Bookmark size={12} /> {isPinned ? "已入篮" : "入篮"}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="ai-view">
      {/* 顶部控制栏 */}
      <div className="ai-hero-bar">
        <div>
          <div className="ai-hero-title">
            <Cpu size={18} />
            <span>全球 · 中美 AI 与具身智能前沿情报专栏</span>
          </div>
          <div className="ai-hero-sub">
            美国硅谷前沿（US）与中国 AI / 具身产业链（CN）双轨单列追踪，覆盖大模型、人形机器人、算力芯片与投融资
          </div>
        </div>
        <div className="ai-hero-actions">
          <button
            type="button"
            className="btn btn-success"
            onClick={handlePublishDigest}
            disabled={!data || data.total_ai_items === 0}
          >
            <Send size={14} /> 一键汇总至发布中心
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCollectAi}
            disabled={collecting}
          >
            <RefreshCw size={14} className={collecting ? "spin" : ""} />
            {collecting ? "正在采集全球 AI..." : "采集全球 / 中美 AI 专栏"}
          </button>
        </div>
      </div>

      {statusMsg && <div className="banner info">{statusMsg}</div>}

      {/* 赛道筛选 + 时间窗口 */}
      <div className="ai-filter-bar">
        <div className="ai-sector-pills">
          {SECTORS.map((sec) => (
            <button
              key={sec || "all"}
              type="button"
              className={`sector-pill ${subSector === sec ? "active" : ""}`}
              onClick={() => setSubSector(sec)}
            >
              {sec || "全部 AI 赛道"}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className={`sector-pill ${highSignalOnly ? "active" : ""}`}
            onClick={() => setHighSignalOnly((v) => !v)}
            title="Horizon 降噪模式：仅保留高热/一线高信噪比情报"
          >
            ✦ Horizon 高信号精选
          </button>
          <select
            className="select-pill"
            value={hours ?? 0}
            onChange={(e) => setHours(Number(e.target.value) || undefined)}
          >
            <option value={24}>近 24 小时</option>
            <option value={72}>近 72 小时</option>
            <option value={168}>近 7 天</option>
            <option value={0}>全部历史</option>
          </select>
        </div>
      </div>

      {/* 数据可视化增强面板 */}
      {data && (
        <AiAnalyticsBoard
          total={data.total_ai_items}
          byRegion={data.by_region}
          bySubSector={data.by_sub_sector}
          byPlatform={data.by_platform}
        />
      )}

      {/* 具身智能与人形机器人高亮带 */}
      {data && data.embodied_items.length > 0 && (
        <section className="embodied-strip">
          <div className="embodied-head">
            <div className="embodied-title">
              <Bot size={16} />
              <span>具身智能与人形机器人专席</span>
              <span className="viz-card-badge">{data.embodied_items.length} 条前沿动态</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onSendToPublish({
                  title: "具身智能与人形机器人 · 产业前沿周报",
                  subtitle: "中美人形机器人、VLA 大模型与灵巧手产业链核心突破",
                  items: data.embodied_items.slice(0, 5),
                })
              }
            >
              <Send size={12} /> 生成具身专题海报/视频
            </button>
          </div>
          <div className="embodied-grid">
            {data.embodied_items.slice(0, 4).map((item) => (
              <div key={item.item_hash} className="embodied-mini-card">
                <div className="embodied-mini-top">
                  <span className={`region-badge region-${(item.region || "GLOBAL").toLowerCase()}`}>
                    {item.region || "GLOBAL"}
                  </span>
                  <span className="ai-time">{getPlatformLabel(item.platform)}</span>
                </div>
                <a
                  className="embodied-mini-title"
                  href={item.url || "#"}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.title}
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 中美 AI 单列对照双栏 */}
      {loading && !data ? (
        <div className="empty-state">正在加载全球与中美 AI 情报...</div>
      ) : (
        <div className="ai-dual-columns">
          {/* 左列：美国 AI */}
          <section className="ai-region-col us-col">
            <div className="ai-region-header">
              <div>
                <div className="ai-region-title">🇺🇸 美国 AI 与硅谷前沿（US Frontline）</div>
                <div className="ai-region-sub">OpenAI · Anthropic · NVIDIA · Tesla Optimus · TechCrunch · Robot Report</div>
              </div>
              <span className="region-count us">{data?.us_items.length || 0} 条</span>
            </div>
            <div className="ai-card-list">
              {!data || data.us_items.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  暂无美国 AI 条目，请点击右上角「采集全球 / 中美 AI 专栏」立即抓取。
                </div>
              ) : (
                data.us_items
                  .filter((i) => !highSignalOnly || i.hot_score >= 68)
                  .map((item) => renderCard(item, "#2563eb"))
              )}
            </div>
          </section>

          {/* 右列：中国 AI */}
          <section className="ai-region-col cn-col">
            <div className="ai-region-header">
              <div>
                <div className="ai-region-title">🇨🇳 中国 AI 与具身产业（CN Frontline）</div>
                <div className="ai-region-sub">DeepSeek · 通义/豆包 · 宇树/智元 · 华为昇腾 · 机器之心 · 量子位</div>
              </div>
              <span className="region-count cn">{data?.cn_items.length || 0} 条</span>
            </div>
            <div className="ai-card-list">
              {!data || data.cn_items.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  暂无中国 AI 条目，请点击右上角「采集全球 / 中美 AI 专栏」立即抓取。
                </div>
              ) : (
                data.cn_items
                  .filter((i) => !highSignalOnly || i.hot_score >= 68)
                  .map((item) => renderCard(item, "#e11d48"))
              )}
            </div>
          </section>
        </div>
      )}

      {/* 全球开源与学术前沿 */}
      {data && data.global_items.length > 0 && (
        <section className="ai-global-section">
          <div className="ai-region-header">
            <div className="ai-region-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Globe size={16} />
              <span>全球开源生态与学术前沿（Global / arXiv Robotics）</span>
            </div>
            <span className="region-count global">{data.global_items.length} 条</span>
          </div>
          <div className="ai-global-grid">
            {data.global_items.slice(0, 9).map((item) => renderCard(item, "#7c3aed"))}
          </div>
        </section>
      )}
    </div>
  );
}
