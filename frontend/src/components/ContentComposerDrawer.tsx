import { useEffect, useMemo, useState } from "react";
import { Check, Layers, RefreshCw, Sparkles } from "lucide-react";
import { fetchAiOverview, fetchItems } from "../api/client";
import type { RawItem } from "../types/api";
import { getPlatformLabel } from "../utils/exportBrief";
import type { PaletteId, VisualStyleId } from "../utils/visualThemes";

interface ContentComposerPanelProps {
  pinnedItems: RawItem[];
  recentItems: RawItem[];
  onApplySelection: (payload: {
    title: string;
    subtitle: string;
    kicker: string;
    topicType?: "ai" | "ent" | "finance" | "society" | "tech" | "mixed";
    recommendedStyle?: VisualStyleId;
    recommendedPalette?: PaletteId;
    items: RawItem[];
  }) => void;
}

const MODULE_TABS = [
  { id: "ALL", label: "全部模块" },
  { id: "娱乐综艺", label: "纯娱乐" },
  { id: "财经资讯", label: "纯财经" },
  { id: "AI与具身智能", label: "AI与具身智能" },
  { id: "科技资讯", label: "科技数码" },
  { id: "社会新闻", label: "社会民生" },
  { id: "短视频热榜", label: "短视频" },
  { id: "社媒热榜", label: "社媒热榜" },
  { id: "PINNED", label: "选题篮" },
];

const MEME_ENT_WORDS = [
  "整活", "小剧场", "吐槽", "鬼畜", "搞笑", "星光大赏", "演唱会", "电视剧",
  "电影", "票房", "综艺", "明星", "演员", "歌手", "动漫", "番剧", "游戏",
  "提线木偶", "灭霸", "猫和老鼠", "相声", "脱口秀", "剧集", "恋情",
];

const NON_ENT_EXCLUDE = [
  "nvidia", "jensen huang", "chip", "openai", "anthropic", "deepseek", "llm",
  "humanoid", "robotics", "华为mate", "mate x", "iphone", "测评", "道指",
  "美股", "概念股", "巴菲特", "buffett", "congress", "senate", "受贿",
  "关税", "算力", "芯片", "大模型", "具身智能", "谈文学",
];

const TECH_GADGET_WORDS = ["华为mate", "mate x", "iphone", "测评", "上手体验", "鸿蒙", "数码", "显卡", "屏幕太"];
const FINANCE_WORDS = ["巴菲特", "buffett", "道指", "美股", "股市", "财报", "营收", "央行", "美联储", "概念股", "股票", "股价", "银行", "汇率", "黄金", "基金"];

function hasAny(text: string, words: string[]): boolean {
  const lower = text.toLowerCase();
  return words.some((w) => lower.includes(w));
}

function isPureAi(item: RawItem): boolean {
  if (hasAny(item.title, MEME_ENT_WORDS) || item.title.includes("谈文学")) return false;
  return item.category === "AI与具身智能" || Boolean(item.sub_sector);
}

function isPureEntertainment(item: RawItem): boolean {
  if (hasAny(item.title, NON_ENT_EXCLUDE)) return false;
  if (item.category === "AI与具身智能" || item.category === "财经资讯") return false;
  if (item.category === "娱乐综艺") return true;
  return hasAny(item.title, MEME_ENT_WORDS);
}

function isPureFinance(item: RawItem): boolean {
  if (hasAny(item.title, MEME_ENT_WORDS)) return false;
  return item.category === "财经资讯" || hasAny(item.title, FINANCE_WORDS);
}

function isPureTech(item: RawItem): boolean {
  if (hasAny(item.title, MEME_ENT_WORDS)) return false;
  return item.category === "科技资讯" || hasAny(item.title, TECH_GADGET_WORDS);
}

function isPureSociety(item: RawItem): boolean {
  if (isPureAi(item) || hasAny(item.title, NON_ENT_EXCLUDE)) return false;
  return item.category === "社会新闻";
}

function getCleanTag(item: RawItem, activeMod: string): string {
  if (activeMod === "娱乐综艺" || isPureEntertainment(item)) {
    return `娱乐 · ${getPlatformLabel(item.platform)}`;
  }
  if (activeMod === "财经资讯" || isPureFinance(item)) {
    return `财经 · ${getPlatformLabel(item.platform)}`;
  }
  if (isPureAi(item)) {
    return `${item.region ? `${item.region}·` : ""}${item.sub_sector || "AI前沿"}`;
  }
  return `${item.category || getPlatformLabel(item.platform)} · ${getPlatformLabel(item.platform)}`;
}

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
        fetchItems({ sort_by: "hot_score", limit: 120 }).catch(() => ({ total: 0, items: [] })),
        fetchAiOverview({ limit: 30 }).catch(() => null),
      ]);
      const combined: RawItem[] = [
        ...pinnedItems,
        ...feedRes.items,
        ...(aiRes ? [...aiRes.embodied_items, ...aiRes.us_items, ...aiRes.cn_items, ...aiRes.global_items] : []),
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
    if (activeMod === "AI与具身智能") return pool.filter(isPureAi);
    if (activeMod === "娱乐综艺") return pool.filter(isPureEntertainment);
    if (activeMod === "财经资讯") return pool.filter(isPureFinance);
    if (activeMod === "科技资讯") return pool.filter(isPureTech);
    if (activeMod === "社会新闻") return pool.filter(isPureSociety);
    return pool.filter((i) => i.category === activeMod && !isPureAi(i));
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

  const applyHashes = (
    hashes: string[],
    customTitle?: string,
    customSub?: string,
    customKicker?: string,
    topicType?: "ai" | "ent" | "finance" | "society" | "tech" | "mixed",
    recommendedStyle?: VisualStyleId,
    recommendedPalette?: PaletteId
  ) => {
    const map = new Map(pool.map((i) => [i.item_hash, i]));
    const picked = hashes.map((h) => map.get(h)).filter((x): x is RawItem => Boolean(x));
    if (picked.length === 0) return;

    const inferredType: "ai" | "ent" | "finance" | "society" | "tech" | "mixed" =
      topicType ||
      (activeMod === "娱乐综艺"
        ? "ent"
        : activeMod === "财经资讯"
          ? "finance"
          : activeMod === "AI与具身智能"
            ? "ai"
            : activeMod === "社会新闻"
              ? "society"
              : activeMod === "科技资讯"
                ? "tech"
                : "mixed");

    const cats = Array.from(new Set(picked.map((i) => (isPureAi(i) ? "AI与具身智能" : i.category))));
    const isSingleTopic = cats.length === 1;
    const autoTitle =
      customTitle ||
      (isSingleTopic
        ? `${cats[0]} · 深度热点专题速报`
        : `${cats.slice(0, 3).join(" × ")} · 综合热点联播`);
    const autoSub =
      customSub ||
      (isSingleTopic
        ? `精选 ${picked.length} 条纯净「${cats[0]}」高热信号 · 专题差异化视觉呈现`
        : `跨 ${cats.length} 大频道混编 · 共 ${picked.length} 条高价值全域资讯`);
    const autoKicker =
      customKicker || (isSingleTopic ? `${cats[0]} SPECIAL EDITION` : "MERIDIAN · CROSS-CHANNEL BRIEF");

    onApplySelection({
      title: autoTitle,
      subtitle: autoSub,
      kicker: autoKicker,
      topicType: inferredType,
      recommendedStyle,
      recommendedPalette,
      items: picked,
    });
  };

  const runPreset = (
    preset: "ent_gossip" | "ent_pure" | "finance_pure" | "ai_us_cn" | "embodied" | "society_pure" | "all_mix" | "pinned"
  ) => {
    let picked: RawItem[] = [];
    let title = "";
    let subtitle = "";
    let kicker = "";
    let topicType: "ai" | "ent" | "finance" | "society" | "tech" | "mixed" = "mixed";
    let recommendedStyle: VisualStyleId | undefined;
    let recommendedPalette: PaletteId | undefined;

    if (preset === "ent_gossip") {
      const pureEnt = pool.filter(isPureEntertainment);
      const starFirst = pureEnt.filter(
        (i) =>
          i.platform === "gnews_cn_ent" ||
          i.platform === "weibo" ||
          hasAny(i.title, ["明星", "演员", "歌手", "剧集", "电影", "综艺", "演唱会", "恋情", "官宣", "星光", "红毯", "巩俐", "票房"])
      );
      picked = (starFirst.length >= 3 ? starFirst : pureEnt).slice(0, 5);
      title = "娱乐八卦 · 今日明星动态头版速报";
      subtitle = "直击影视热剧、明星动态、综艺名场面与红毯焦点 · 娱记专刊";
      kicker = "★ STAR TABLOID · 娱乐八卦";
      topicType = "ent";
      recommendedStyle = "star_tabloid";
      recommendedPalette = "velvet_rose";
      setActiveMod("娱乐综艺");
    } else if (preset === "ent_pure") {
      picked = pool.filter(isPureEntertainment).slice(0, 5);
      title = "今日娱乐与文娱热榜 · 专刊速递";
      subtitle = "精选纯净影视、综艺、明星与文娱爆款话题 · 零科技财经混杂";
      kicker = "ENTERTAINMENT SPECIAL";
      topicType = "ent";
      setActiveMod("娱乐综艺");
    } else if (preset === "finance_pure") {
      picked = pool.filter(isPureFinance).slice(0, 5);
      title = "全球与中国财经要闻 · 资本风向日参";
      subtitle = "聚焦股市、商界巨头、宏观政策与产业资本核心动向";
      kicker = "FINANCE & MARKETS";
      topicType = "finance";
      setActiveMod("财经资讯");
    } else if (preset === "ai_us_cn") {
      const pureAi = pool.filter(isPureAi);
      const us = pureAi.filter((i) => i.region === "US").slice(0, 2);
      const cn = pureAi.filter((i) => i.region === "CN").slice(0, 3);
      picked = [...us, ...cn].slice(0, 5);
      if (picked.length < 3) picked = pureAi.slice(0, 5);
      title = "全球与中美 AI · 前沿动态双轨速报";
      subtitle = "美国硅谷大模型 × 中国 AI 与具身产业链同屏对照";
      kicker = "US × CN AI INTELLIGENCE";
      topicType = "ai";
      setActiveMod("AI与具身智能");
    } else if (preset === "embodied") {
      picked = pool.filter((i) => isPureAi(i) && i.sub_sector === "具身智能与机器人").slice(0, 5);
      title = "具身智能与人形机器人 · 产业前沿周报";
      subtitle = "VLA 基座模型、灵巧手与量产落地关键节点追踪";
      kicker = "EMBODIED AI SPECIAL";
      topicType = "ai";
      setActiveMod("AI与具身智能");
    } else if (preset === "society_pure") {
      picked = pool.filter(isPureSociety).slice(0, 5);
      title = "今日社会民生与公共热点 · 焦点速览";
      subtitle = "严选社会事件、民生政策与城市生活高热话题";
      kicker = "SOCIETY & PUBLIC PULSE";
      topicType = "society";
      setActiveMod("社会新闻");
    } else if (preset === "all_mix") {
      const buckets: Array<() => RawItem | undefined> = [
        () => pool.find(isPureAi),
        () => pool.find(isPureFinance),
        () => pool.find(isPureEntertainment),
        () => pool.find(isPureSociety),
        () => pool.find(isPureTech),
      ];
      for (const fn of buckets) {
        const hit = fn();
        if (hit && !picked.some((p) => p.item_hash === hit.item_hash)) {
          picked.push(hit);
        }
      }
      title = "今日全网综合资讯 · 五大频道核心要闻";
      subtitle = "AI · 财经 · 娱乐 · 社会 · 科技一站式全景速览";
      kicker = "MERIDIAN OMNI-CHANNEL BRIEF";
      topicType = "mixed";
      setActiveMod("ALL");
    } else if (preset === "pinned") {
      picked = pinnedItems.slice(0, 5);
      title = "我的精选选题篮 · 定制发布专辑";
      subtitle = `由个人选题篮精选的 ${picked.length} 条高潜选题组合`;
      kicker = "CURATED SELECTION";
      topicType = "mixed";
      setActiveMod("PINNED");
    }

    if (picked.length === 0) return;
    const hashes = picked.map((i) => i.item_hash);
    setSelectedHashes(hashes);
    applyHashes(hashes, title, subtitle, kicker, topicType, recommendedStyle, recommendedPalette);
  };

  return (
    <section className="pub-card composer-card">
      <div className="pub-card-title">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Layers size={15} />
          <span>多模块内容自由组合器（支持纯专题隔离 / 综合资讯混编）</span>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadAllModules()} disabled={loading}>
          <RefreshCw size={12} className={loading ? "spin" : ""} /> 刷新全库素材 ({pool.length})
        </button>
      </div>

      {/* 严格纯净专题 + 显式综合混编预设 */}
      <div className="preset-row">
        <button type="button" className="preset-pill" onClick={() => runPreset("ent_gossip")}>
          ✨ 娱乐八卦 · 明星动态
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("ent_pure")}>
          🎬 纯娱乐专题
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("finance_pure")}>
          💰 纯财经专题
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("ai_us_cn")}>
          🇺🇸🇨🇳 AI 中美专题
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("embodied")}>
          🤖 具身智能专刊
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("society_pure")}>
          📰 社会民生专题
        </button>
        <button type="button" className="preset-pill" onClick={() => runPreset("all_mix")}>
          🌐 全域综合混编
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
            该纯净专题下暂无匹配条目，可切换其他频道或点击顶栏「立即采集」。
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
                <span className="composer-tag">{getCleanTag(item, activeMod)}</span>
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
