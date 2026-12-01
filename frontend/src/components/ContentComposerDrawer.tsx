import { useEffect, useMemo, useState } from "react";
import { Check, Layers, RefreshCw, Sparkles } from "lucide-react";
import { fetchAiOverview, fetchItems } from "../api/client";
import type { RawItem } from "../types/api";
import { getPlatformLabel } from "../utils/exportBrief";

interface ContentComposerPanelProps {
  pinnedItems: RawItem[];
  recentItems: RawItem[];
  onApplySelection: (payload: {
    title: string;
    subtitle: string;
    kicker: string;
    items: RawItem[];
  }) => void;
}

const MODULE_TABS = [
  { id: "ALL", label: "全部模块" },
  { id: "AI与具身智能", label: "AI与具身智能" },
  { id: "财经资讯", label: "财经" },
  { id: "科技资讯", label: "科技" },
  { id: "娱乐综艺", label: "娱乐" },
  { id: "社会新闻", label: "社会" },
  { id: "短视频热榜", label: "短视频" },
  { id: "社媒热榜", label: "社媒热榜" },
  { id: "PINNED", label: "选题篮" },
];

export function ContentComposerPanel({
  pinnedItems,
  recentItems,
  onApplySelection,
}: ContentComposerPanelProps) {
  const [pool, setPool] = useState<RawItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeMod, setActiveMod] = useState<string>("ALL");
  const [selectedHashes, setSelectedHashes] = useState<string[]>([]);

  const loadAllModules = async () => {
    setLoading(true);
    try {
      const [feedRes, aiRes] = await Promise.all([
        fetchItems({ sort_by: "hot_score", limit: 90 }).catch(() => ({ total: 0, items: [] })),
        fetchAiOverview({ limit: 25 }).catch(() => null),
      ]);
      const combined: RawItem[] = [
        ...pinnedItems,
        ...(aiRes ? [...aiRes.embodied_items, ...aiRes.us_items, ...aiRes.cn_items, ...aiRes.global_items] : []),
        ...feedRes.items,
        ...recentItems,
      ];
      const dedup = Array.from(new Map(combined.map((i) => [i.item_hash, i])).values());
      setPool(dedup);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAllModules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedItems.length]);

  const filteredPool = useMemo(() => {
    if (activeMod === "ALL") return pool.slice(0, 48);
    if (activeMod === "PINNED") return pinnedItems;
    if (activeMod === "AI与具身智能") {
      return pool.filter((i) => i.category === "AI与具身智能" || Boolean(i.sub_sector));
    }
    return pool.filter((i) => i.category === activeMod);
  }, [pool, activeMod, pinnedItems]);

  const toggleItem = (item: RawItem) => {
    setSelectedHashes((prev) => {
      if (prev.includes(item.item_hash)) {
        return prev.filter((h) => h !== item.item_hash);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), item.item_hash];
      }
      return [...prev, item.item_hash];
    });
  };

  const applyHashes = (hashes: string[], customTitle?: string, customSub?: string, customKicker?: string) => {
    const map = new Map(pool.map((i) => [i.item_hash, i]));
    const picked = hashes.map((h) => map.get(h)).filter((x): x is RawItem => Boolean(x));
    if (picked.length === 0) return;

    const cats = Array.from(new Set(picked.map((i) => (i.sub_sector ? "AI与具身智能" : i.category))));
    const isSingleTopic = cats.length === 1;
    const autoTitle =
      customTitle ||
      (isSingleTopic
        ? `${cats[0]} · 深度热点专题速报`
        : `${cats.slice(0, 3).join(" × ")} · 综合热点联播`);
    const autoSub =
      customSub ||
      (isSingleTopic
        ? `精选 ${picked.length} 条「${cats[0]}」高热信号 · 专题差异化视觉呈现`
        : `跨 ${cats.length} 大频道混编 · 共 ${picked.length} 条高价值全域资讯`);
    const autoKicker =
      customKicker || (isSingleTopic ? `${cats[0]} SPECIAL EDITION` : "CROSS-CHANNEL DAILY BRIEF");

    onApplySelection({
      title: autoTitle,
      subtitle: autoSub,
      kicker: autoKicker,
      items: picked,
    });
  };

  const runPreset = (preset: "ai_us_cn" | "embodied" | "finance_tech" | "ent_social" | "all_mix" | "pinned") => {
    let picked: RawItem[] = [];
    let title = "";
    let subtitle = "";
    let kicker = "";

    if (preset === "ai_us_cn") {
      const us = pool.filter((i) => i.region === "US").slice(0, 2);
      const cn = pool.filter((i) => i.region === "CN").slice(0, 3);
      picked = [...us, ...cn].slice(0, 5);
      title = "全球与中美 AI · 前沿动态双轨速报";
      subtitle = "美国硅谷大模型 × 中国 AI 与具身产业链同屏对照";
      kicker = "US × CN AI INTELLIGENCE";
    } else if (preset === "embodied") {
      picked = pool.filter((i) => i.sub_sector === "具身智能与机器人").slice(0, 5);
      title = "具身智能与人形机器人 · 产业前沿周报";
      subtitle = "VLA 基座模型、灵巧手与量产落地关键节点追踪";
      kicker = "EMBODIED AI SPECIAL";
    } else if (preset === "finance_tech") {
      const fin = pool.filter((i) => i.category === "财经资讯").slice(0, 3);
      const tech = pool.filter((i) => i.category === "科技资讯" || i.sub_sector).slice(0, 2);
      picked = [...fin, ...tech].slice(0, 5);
      title = "财经 × 科技 · 商业与硬科技观察日参";
      subtitle = "资本动向与科技浪潮交叉视角 · 适合深度公众号图文";
      kicker = "FINANCE × TECH BRIEF";
    } else if (preset === "ent_social") {
      const ent = pool.filter((i) => i.category === "娱乐综艺").slice(0, 2);
      const soc = pool.filter((i) => i.category === "社会新闻" || i.category === "短视频热榜").slice(0, 3);
      picked = [...ent, ...soc].slice(0, 5);
      title = "今日全网热议 · 娱乐与社会热点盘点";
      subtitle = "高情绪共鸣与短视频爆款话题精选 · 适合视频号快剪";
      kicker = "SOCIAL & ENTERTAINMENT";
    } else if (preset === "all_mix") {
      const targetCats = ["AI与具身智能", "财经资讯", "科技资讯", "娱乐综艺", "社会新闻", "短视频热榜"];
      for (const cat of targetCats) {
        const hit =
          cat === "AI与具身智能"
            ? pool.find((i) => i.category === cat || Boolean(i.sub_sector))
            : pool.find((i) => i.category === cat);
        if (hit && !picked.some((p) => p.item_hash === hit.item_hash)) {
          picked.push(hit);
        }
        if (picked.length >= 5) break;
      }
      title = "今日全网综合资讯 · 五大频道核心要闻";
      subtitle = "AI · 财经 · 科技 · 娱乐 · 社会一站式全景速览";
      kicker = "OMNI-CHANNEL DAILY RADAR";
    } else if (preset === "pinned") {
      picked = pinnedItems.slice(0, 5);
      title = "我的精选选题篮 · 定制发布专辑";
      subtitle = `由个人选题篮精选的 ${picked.length} 条高潜选题组合`;
      kicker = "CURATED SELECTION";
    }

    if (picked.length === 0) return;
    const hashes = picked.map((i) => i.item_hash);
    setSelectedHashes(hashes);
    applyHashes(hashes, title, subtitle, kicker);
  };

  return (
    <section className="pub-card composer-card">
      <div className="pub-card-title">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Layers size={15} />
          <span>多模块内容自由组合器（支持专题 / 综合资讯混编）</span>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAllModules()} disabled={loading}>
          <RefreshCw size={12} className={loading ? "spin" : ""} /> 刷新全库素材 ({pool.length})
        </button>
      </div>

      {/* 一键专题/综合快捷组合预设 */}
      <div className="preset-row">
        <button type="button" className="preset-pill" onClick={() => runPreset("all_mix")}>
          🌐 全域综合资讯混编
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("ai_us_cn")}>
          🇺🇸🇨🇳 AI 中美专题
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("embodied")}>
          🤖 具身智能专刊
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("finance_tech")}>
          💰 财经×科技日参
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("ent_social")}>
          🎬 娱乐×社会热榜
        </button>
        {pinnedItems.length > 0 && (
          <button type="button" className="preset-pill" onClick={() => runPreset("pinned")}>
            📌 选题篮 ({pinnedItems.length})
          </button>
        )}
      </div>

      {/* 模块筛选 Tabs */}
      <div className="composer-mod-tabs">
        {MODULE_TABS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mod-tab-btn ${activeMod === m.id ? "active" : ""}`}
            onClick={() => setActiveMod(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* 可勾选素材池 */}
      <div className="composer-pool">
        {filteredPool.length === 0 ? (
          <div className="viz-empty" style={{ textAlign: "center" }}>
            该模块暂无数据，请先在顶栏点击「立即采集」或在 AI 专栏采集。
          </div>
        ) : (
          filteredPool.slice(0, 18).map((item) => {
            const idx = selectedHashes.indexOf(item.item_hash);
            const selected = idx !== -1;
            return (
              <button
                key={item.item_hash}
                type="button"
                className={`composer-item ${selected ? "selected" : ""}`}
                onClick={() => toggleItem(item)}
              >
                <span className="composer-check">
                  {selected ? `#${idx + 1}` : <Check size={11} style={{ opacity: 0.25 }} />}
                </span>
                <span className="composer-tag">
                  {item.region ? `${item.region}·` : ""}
                  {item.sub_sector || item.category || getPlatformLabel(item.platform)}
                </span>
                <span className="composer-title">{item.title}</span>
              </button>
            );
          })
        )}
      </div>

      <div className="composer-footer">
        <span className="stage-meta">已自定义勾选 {selectedHashes.length} / 5 条素材</span>
        <div style={{ display: "flex", gap: 8 }}>
          {selectedHashes.length > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => setSelectedHashes([])}>
              清空勾选
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={selectedHashes.length === 0}
            onClick={() => applyHashes(selectedHashes)}
          >
            <Sparkles size={12} /> 应用到画布（同步生成海报与动态地图）
          </button>
        </div>
      </div>
    </section>
  );
}
