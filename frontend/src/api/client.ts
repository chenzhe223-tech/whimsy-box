import type {
  AiOverviewResponse,
  ClusterDetail,
  ClusterListResponse,
  ClusterRebuildResponse,
  CustomFeed,
  DeepNote,
  FetchResult,
  ItemListResponse,
  LiveSearchResponse,
  RawItem,
  SearchResponse,
  SkillBoardResponse,
  SourceMeta,
  StatsResponse,
  TopicBrief,
  TopicBriefSummary,
  TopicCluster,
} from "../types/api";
import {
  getApifyDouyinConfig,
  loadCachedApifyDouyinItems,
  setApifyDouyinConfig,
  syncApifyDouyinDataWithBase,
  type ApifyDouyinConfig,
} from "./douyinApify";
import { collectLiveInBrowser } from "./liveBrowserCollector";
import { buildScopedMarkdown } from "../utils/aiHandoffBuilder";
import { generateBriefWithUnifiedLlm } from "../utils/aiBriefGenerator";
import type { FactDossier } from "../utils/factResearcher";
import { isLlmConfigured } from "../utils/llmClient";
import { buildArchetypeBriefBundle } from "../utils/narrativeScriptEngine";

interface StaticRadarSnapshot {
  schema: string;
  brand: string;
  generated_at: string;
  stats: StatsResponse;
  sources: SourceMeta[];
  items: { total: number; items: RawItem[] };
  ai: AiOverviewResponse;
  clusters: { total: number; clusters: TopicCluster[] };
}

let cachedSnapshot: StaticRadarSnapshot | null = null;
let usingStaticSnapshot = false;
let liveBrowserRefreshed = false;
let detectedEdgeWorker = false;

export function isLiveBrowserRefreshed(): boolean {
  return liveBrowserRefreshed;
}

export function getDataSourceOriginInfo(): {
  mode: "backend" | "edge" | "browser_live" | "static_snapshot";
  label: string;
  detail: string;
} {
  if (isEdgeWorkerBackend()) {
    return {
      mode: "edge",
      label: "Edge 边缘实时",
      detail: "通过 Cloudflare Worker 实时拉取多平台热榜，并与云端快照融合去重",
    };
  }
  if (!usingStaticSnapshot) {
    return {
      mode: "backend",
      label: "FastAPI 实时后端",
      detail: "已连接本地/云端 FastAPI 后端与 SQLite 实时检索库",
    };
  }
  if (liveBrowserRefreshed) {
    return {
      mode: "browser_live",
      label: "浏览器直采叠加",
      detail: "已通过浏览器实时直采刷新，并叠加在静态云端快照之上（30 分钟缓存）",
    };
  }
  return {
    mode: "static_snapshot",
    label: "静态快照模式",
    detail: "当前读取 GitHub Pages 定时快照（每 3 小时更新），点击「立即采集」可触发浏览器直采",
  };
}

function isEdgeWorkerBackend(): boolean {
  if (detectedEdgeWorker) return true;
  const base = getApiBase();
  return /\.workers\.dev$/i.test(base) || base.includes("meridian-radar-edge");
}

const LOCAL_BRIEFS_KEY = "davylab_whimsy_local_briefs_v1";
const LOCAL_FEEDS_KEY = "davylab_whimsy_local_feeds_v1";
const LOCAL_FEED_ITEMS_KEY = "davylab_whimsy_local_feed_items_v1";
const LOCAL_LIVE_OVERLAY_KEY = "davylab_whimsy_live_overlay_v1";
const LOCAL_LIVE_OVERLAY_TTL_MS = 30 * 60 * 1000;

interface LiveOverlayCache {
  collectedAt: string;
  items: RawItem[];
  results: FetchResult[];
}

function loadLiveOverlay(): LiveOverlayCache | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem(LOCAL_LIVE_OVERLAY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveOverlayCache>;
    if (!parsed.collectedAt || !Array.isArray(parsed.items)) return null;
    const ts = Date.parse(parsed.collectedAt);
    if (!Number.isFinite(ts) || Date.now() - ts > LOCAL_LIVE_OVERLAY_TTL_MS) {
      localStorage.removeItem(LOCAL_LIVE_OVERLAY_KEY);
      return null;
    }
    return {
      collectedAt: parsed.collectedAt,
      items: parsed.items,
      results: Array.isArray(parsed.results) ? parsed.results : [],
    };
  } catch {
    return null;
  }
}

function saveLiveOverlay(collectedAt: string, items: RawItem[], results: FetchResult[]): void {
  try {
    if (typeof window === "undefined") return;
    const prev = loadLiveOverlay();
    const mergedResultsMap = new Map<string, FetchResult>();
    for (const r of prev?.results || []) {
      mergedResultsMap.set(r.source_id, r);
    }
    for (const r of results) {
      mergedResultsMap.set(r.source_id, r);
    }

    const mergedItemsMap = new Map<string, RawItem>();
    for (const it of items) {
      mergedItemsMap.set(`${it.platform}|${it.title.trim().toLowerCase()}`, it);
    }
    for (const it of prev?.items || []) {
      const k = `${it.platform}|${it.title.trim().toLowerCase()}`;
      if (!mergedItemsMap.has(k)) mergedItemsMap.set(k, it);
    }

    const payload: LiveOverlayCache = {
      collectedAt,
      items: Array.from(mergedItemsMap.values()).slice(0, 180),
      results: Array.from(mergedResultsMap.values()),
    };
    localStorage.setItem(LOCAL_LIVE_OVERLAY_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

/** 按当前时间对热度分做动态时效衰减，防止 8 小时前的固化高分旧闻长期压制新突发 */
function computeEffectiveHotScore(item: RawItem): number {
  const base = Number.isFinite(item.hot_score) ? item.hot_score : 50;
  const ts = Date.parse(item.published_at || item.fetched_at || "");
  if (!Number.isFinite(ts)) return base;
  const ageH = Math.max(0, (Date.now() - ts) / 3_600_000);
  if (ageH <= 2) return base + 12;
  if (ageH <= 6) return base + 6;
  const decay = Math.min(34, (ageH - 6) * 2.2);
  return base - decay;
}

export function getApiBase(): string {
  const custom = typeof window !== "undefined" ? localStorage.getItem("whimsy_api_base") : "";
  return (custom || import.meta.env.VITE_API_BASE || "").replace(/\/+$/, "");
}

export function setCustomApiBase(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (cleaned) {
    localStorage.setItem("whimsy_api_base", cleaned);
  } else {
    localStorage.removeItem("whimsy_api_base");
  }
  usingStaticSnapshot = false;
  detectedEdgeWorker = false;
  cachedSnapshot = null;
}

export function isStaticSnapshotMode(): boolean {
  return usingStaticSnapshot;
}

async function loadStaticSnapshot(
  forceRefresh = false,
  markStaticMode = true
): Promise<StaticRadarSnapshot> {
  if (cachedSnapshot && !forceRefresh) {
    if (markStaticMode && !isEdgeWorkerBackend()) usingStaticSnapshot = true;
    return cachedSnapshot;
  }
  const baseUrl = import.meta.env.BASE_URL || "/";
  // 即使非强制刷新也按分钟级打破 GitHub Pages CDN 10 分钟静态缓存
  const bust = forceRefresh ? `?t=${Date.now()}` : `?v=${Math.floor(Date.now() / 60000)}`;
  const resp = await fetch(`${baseUrl}api/v1/radar.json${bust}`, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`静态快照加载失败 (HTTP ${resp.status})`);
  }
  const snap = (await resp.json()) as StaticRadarSnapshot;
  cachedSnapshot = snap;
  if (markStaticMode && !isEdgeWorkerBackend()) {
    usingStaticSnapshot = true;
  }

  // F5 刷新后自动恢复 30 分钟内且比云端快照更新的浏览器直采结果，避免被打回旧快照
  if (!forceRefresh) {
    const overlay = loadLiveOverlay();
    const snapTs = Date.parse(snap.generated_at || snap.stats?.last_fetched_at || "");
    const overlayTs = overlay ? Date.parse(overlay.collectedAt) : NaN;
    if (
      overlay &&
      overlay.items.length > 0 &&
      Number.isFinite(overlayTs) &&
      (!Number.isFinite(snapTs) || overlayTs > snapTs)
    ) {
      mergeLiveItemsIntoSnapshot(snap, overlay.items, overlay.collectedAt, overlay.results, false);
    }
  }
  return snap;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBase();
  const resp = await fetch(`${base}${path}`, init);
  const contentType = resp.headers.get("content-type") || "";
  if (!resp.ok || !contentType.includes("application/json")) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 120) || resp.statusText}`);
  }
  const data = (await resp.json()) as unknown;
  // 防御校验：若轻量 Edge Worker 对未实现的 /api/* 路由返回了服务说明 JSON，主动抛错触发快照/本地降级，避免页面白屏
  if (
    path.startsWith("/api/") &&
    path !== "/api/health" &&
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Array.isArray((data as { endpoints?: unknown }).endpoints) &&
    typeof (data as { service?: unknown }).service === "string"
  ) {
    throw new Error(`Edge Worker 未实现接口: ${path}`);
  }
  usingStaticSnapshot = false;
  return data as T;
}

function getAllSnapshotItems(snap: StaticRadarSnapshot): RawItem[] {
  const combined = [
    ...snap.items.items,
    ...snap.ai.us_items,
    ...snap.ai.cn_items,
    ...snap.ai.global_items,
    ...snap.ai.embodied_items,
  ];
  return Array.from(new Map(combined.map((i) => [i.item_hash, i])).values());
}

function loadLocalBriefs(): TopicBrief[] {
  try {
    const raw = localStorage.getItem(LOCAL_BRIEFS_KEY);
    return raw ? (JSON.parse(raw) as TopicBrief[]) : [];
  } catch {
    return [];
  }
}

function saveLocalBriefs(briefs: TopicBrief[]): void {
  try {
    localStorage.setItem(LOCAL_BRIEFS_KEY, JSON.stringify(briefs.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

function buildLocalBrowserBrief(
  payload: {
    cluster_id?: number | null;
    item_hashes?: string[];
    custom_topic?: string;
    persona?: string;
    custom_instruction?: string;
    content_formats?: string[];
    target_channels?: string[];
    comic_episodes?: number;
  },
  snap: StaticRadarSnapshot | null
): TopicBrief {
  const allItems = snap ? getAllSnapshotItems(snap) : [];
  const matchedItems = (payload.item_hashes || [])
    .map((h) => allItems.find((i) => i.item_hash === h))
    .filter((x): x is RawItem => Boolean(x));

  const topicTitle =
    payload.custom_topic?.trim() ||
    matchedItems[0]?.title ||
    snap?.clusters.clusters.find((c) => c.id === payload.cluster_id)?.title ||
    "DAVYLAB 热点深度选题";
  const shortTopic = topicTitle.slice(0, 18);
  const persona = payload.persona?.trim() || "DAVYLAB 理性深度观察者";
  const nowIso = new Date().toISOString();

  const confirmedFacts =
    matchedItems.length > 0
      ? matchedItems.slice(0, 5).map((i) => `[${i.platform}] ${i.title}`)
      : [`围绕「${topicTitle}」的跨平台讨论正在快速升温。`];

  const narrative = buildArchetypeBriefBundle(
    topicTitle,
    confirmedFacts,
    persona,
    matchedItems
  );

  const epCount = Math.max(1, Math.min(4, payload.comic_episodes || 3));
  const episodes = Array.from({ length: epCount }, (_, idx) => ({
    episode_no: idx + 1,
    episode_title: `第 ${idx + 1} 话：${narrative.contrarian_angles[idx % narrative.contrarian_angles.length]?.angle_title || `拆解「${shortTopic}」的关键转折`}`,
    hook: narrative.video_hook_3s,
    panels: [
      {
        panel_no: 1,
        shot_type: "中景 · 冲突引入",
        visual_prompt: `Comic panel 1 (3:4): Davy reacting thoughtfully to '${shortTopic}', French ligne-claire style, warm cream & cobalt palette`,
        dialogue: `“${narrative.video_hook_3s}”`,
        narration: `${narrative.archetypeLabel} · 核心焦点切入。`,
      },
      {
        panel_no: 2,
        shot_type: "特写 · 矛盾碰撞",
        visual_prompt: `Comic panel 2: Sidekick Mimi asking a sharp question about '${shortTopic}', expressive comic style`,
        dialogue: `“${narrative.audience_pain_points[0] || "这件事大家到底在争什么？"}”`,
        narration: narrative.debate_axes[0] || "把表层争议与核心事实分开看。",
      },
      {
        panel_no: 3,
        shot_type: "俯拍信息图 · 关键反转",
        visual_prompt: `Comic panel 3: Davy illustrating the core boundary for '${shortTopic}', clean editorial comic`,
        dialogue: `“${narrative.golden_quotes[0]?.replace(/[“”]/g, "") || narrative.core_essence.slice(0, 32)}”`,
        narration: narrative.contrarian_angles[0]?.thesis || "回归事实与边界，结论立刻清晰。",
      },
      {
        panel_no: 4,
        shot_type: "定格收尾 · 品牌印章",
        visual_prompt: "Comic panel 4: Davy smiling next to a minimalist 'By DAVYLAB' stamp",
        dialogue: `“${narrative.pinned_comment_cta}”`,
        narration: "By DAVYLAB · Whimsy-Box 系列漫画",
      },
    ],
    cliffhanger:
      idx + 1 < epCount
        ? `下一话预告：继续深挖「${shortTopic}」背后容易被忽略的关键细节！`
        : "系列完结：关注 DAVYLAB 获取下一期深度漫画！",
  }));

  const channels = payload.target_channels?.length
    ? payload.target_channels
    : ["微信", "抖音", "小红书", "X", "INS"];
  const channelTemplates: Record<
    string,
    { channel: string; format_spec: string; title_or_hook: string; body_outline: string; hashtags: string[]; posting_tip: string }
  > = {
    微信: {
      channel: "微信（公众号 + 视频号）",
      format_spec: `公众号 2.35:1 头图 + 深度长文 / 视频号 9:16 竖屏 ${narrative.video_duration_target}`,
      title_or_hook: narrative.channel_hooks.wechat,
      body_outline: `采用「${narrative.archetypeLabel}」叙事结构：${narrative.wechat_outline.map((o) => o.heading).join(" → ")}。`,
      hashtags: narrative.sticker_hashtags,
      posting_tip: "晚间 20:00–21:30 发布，视频号挂载公众号原文互导流量。",
    },
    抖音: {
      channel: "抖音",
      format_spec: `9:16 竖屏 ${narrative.video_duration_target}（每镜防截断口语节奏）`,
      title_or_hook: narrative.channel_hooks.douyin,
      body_outline: narrative.video_storyboard.map((s) => `${s.time_range} ${s.subtitle_highlight}`).join(" → "),
      hashtags: narrative.sticker_hashtags,
      posting_tip: "画面保持纯净无杂字，后期配大字高对比字幕 + 置顶互动问题。",
    },
    小红书: {
      channel: "小红书",
      format_spec: "3:4 竖版图文（高审美封面 + 4-6 页漫画/观点卡）",
      title_or_hook: narrative.channel_hooks.xhs,
      body_outline: "首图高审美封面抛出冲突 → 中段呈现事件脉络与核心边界 → 末图放金句与互动提问。",
      hashtags: narrative.sticker_hashtags,
      posting_tip: "正文 300-500 字，分段配清晰要点，强化点赞收藏与评论讨论。",
    },
    X: {
      channel: "X (Twitter)",
      format_spec: "5-post Thread + 16:9 Infographic / English 4-Panel Comic",
      title_or_hook: narrative.channel_hooks.x,
      body_outline: "Post 1: Hook + Hero visual | Post 2-4: Verified facts & clear perspective | Post 5: Takeaway By DAVYLAB.",
      hashtags: ["#GlobalRadar", "#Trending", "#Analysis", "#DAVYLAB"],
      posting_tip: "地道英文短句，每条 ≤ 240 字符，首条配 16:9 高清图。",
    },
    INS: {
      channel: "Instagram (INS)",
      format_spec: "4:5 Carousel (6 slides) + 9:16 Reels Dynamic Poster",
      title_or_hook: `Swipe through the real story behind ${shortTopic} ✨ (Visual Breakdown by DAVYLAB)`,
      body_outline: "Slide 1: Editorial cover → Slides 2-5: Visual Story Breakdown → Slide 6: Save & Share CTA.",
      hashtags: ["#VisualJournalism", "#Storytelling", "#Editorial", "#DAVYLAB"],
      posting_tip: "同步将发布中心导出的 WebM 动态视频发至 Reels。",
    },
  };

  const result = {
    fact_check: {
      confirmed_facts: confirmedFacts,
      unverified_claims: ["社媒传闻与细节数字发文前建议以公开权威通报或当事人原话二次核验。"],
      timeline: confirmedFacts.slice(0, 4),
      source_links: matchedItems.map((i) => i.url).filter(Boolean).slice(0, 6),
    },
    emotion_insight: {
      dominant_emotions: narrative.dominant_emotions,
      audience_pain_points: narrative.audience_pain_points,
      debate_axes: narrative.debate_axes,
      golden_quotes: narrative.golden_quotes,
    },
    deep_logic: {
      core_essence: narrative.core_essence,
      underlying_drivers: narrative.underlying_drivers,
      contrarian_angles: narrative.contrarian_angles,
    },
    wechat_mp: {
      title_candidates: narrative.wechat_titles,
      core_thesis: narrative.wechat_core_thesis,
      outline: narrative.wechat_outline,
      evidence_cards: confirmedFacts.slice(0, 4),
      cover_prompt: `极简新闻杂志风主视觉，主题「${shortTopic}」，深海蓝与暖杏撞色，留白高级，2.35:1 公众号头图，By DAVYLAB`,
    },
    wechat_video: {
      hook_3s: narrative.video_hook_3s,
      duration_target: narrative.video_duration_target,
      storyboard: narrative.video_storyboard,
      pinned_comment_cta: narrative.pinned_comment_cta,
      share_trigger: narrative.share_trigger,
    },
    wechat_stickers: (() => {
      const fit16 = (s: string) => {
        const t = s.trim();
        return t.length <= 16 ? t : `${t.slice(0, 15)}…`;
      };
      const kw = topicTitle.trim().slice(0, 9);
      const titles = [
        fit16(narrative.wechat_titles[0] || `${kw}：核心看点`),
        fit16(narrative.video_hook_3s || `聊透「${kw}」`),
        fit16(`${kw}：普通人怎么看`),
      ];
      const mainTitle = titles[0];
      return {
        pack_theme: `「${kw}」微信公众号贴图组图（5 张 3:4 竖版引流卡 · ${narrative.archetypeLabel}）`,
        post_title: mainTitle,
        title_candidates: titles,
        post_caption: narrative.sticker_caption,
        hashtags: narrative.sticker_hashtags,
        art_style:
          "微信公众号贴图（小绿书）高端杂志编辑风 · 3:4 竖版 (1080×1440px)，深海蓝/暖白高级留白、大字视觉锚点、强首图点击欲与滑屏完读节奏，底部统一 By DAVYLAB 落款",
        brand_mark: "By DAVYLAB",
        stickers: [
          {
            index: 1,
            emotion: "首图引流封面",
            caption_text: mainTitle,
            visual_prompt: `High-CTR WeChat editorial photo-post cover (3:4 vertical, 1080x1440), minimalist Swiss magazine typography, deep navy #0F172A & warm ivory #F8FAFC with amber accent, bold visual metaphor for '${shortTopic}', crisp breathing whitespace, subtle 'By DAVYLAB' footer`,
            spec: "1080×1440 (3:4 竖版封面)",
          },
          {
            index: 2,
            emotion: "核心事实卡片",
            caption_text: "30秒看懂关键事实",
            visual_prompt: `Clean editorial infographic card (3:4 vertical, 1080x1440), structured timeline & key verified facts layout about '${shortTopic}', soft paper grain background, sharp typographic hierarchy, modern financial-magazine aesthetic, By DAVYLAB`,
            spec: "1080×1440 (3:4 竖版内页)",
          },
          {
            index: 3,
            emotion: "反差洞察卡片",
            caption_text: "表面吃瓜 vs 底层真账",
            visual_prompt: `Split-screen comparison editorial card (3:4 vertical, 1080x1440), left muted gray 'Surface Noise' vs right cobalt 'Core Reality' for '${shortTopic}', sleek minimalist icons, high mobile swipe readability, By DAVYLAB`,
            spec: "1080×1440 (3:4 竖版内页)",
          },
          {
            index: 4,
            emotion: "普通人行动清单",
            caption_text: "3条可落地判断标准",
            visual_prompt: `Minimalist numbered checklist card (3:4 vertical, 1080x1440), 3 crisp rounded cards with 01/02/03 badges on warm off-white canvas, tailored to '${shortTopic}', bookmark-worthy layout, By DAVYLAB`,
            spec: "1080×1440 (3:4 竖版内页)",
          },
          {
            index: 5,
            emotion: "金句收尾+关注引流",
            caption_text: "收藏转发 · 评论区见",
            visual_prompt: `Refined editorial closing quote card (3:4 vertical, 1080x1440), large serif pull-quote on deep indigo card, subtle radar motif, clean 'Save & Follow' visual cue, By DAVYLAB signature mark`,
            spec: "1080×1440 (3:4 竖版尾卡)",
          },
        ],
      };
    })(),
    comic_series: {
      series_title: `《雷达观察局》系列漫画：${shortTopic}`,
      is_series: epCount > 1,
      art_style: "法式清线 + 轻孔版纸张肌理，3:4 竖版四格兼容，深海蓝+暖杏主调，尾格固定 By DAVYLAB 印章",
      character_sheet: "主角 Davy（深蓝风衣、圆框眼镜、手持迷你雷达平板）；搭档 Mimi（珊瑚橙卫衣、热搜冲浪代表）。所有分格严格保持服设与色板一致。",
      episodes,
    },
    channel_matrix: channels.map((c) => channelTemplates[c]).filter(Boolean),
  };

  const requestedFormats =
    payload.content_formats && payload.content_formats.length > 0
      ? payload.content_formats
      : ["微信公众号文章"];

  const brief: TopicBrief = {
    id: Date.now(),
    topic_title: topicTitle,
    cluster_id: payload.cluster_id ?? null,
    item_hashes: payload.item_hashes || [],
    persona,
    custom_instruction: payload.custom_instruction || "",
    engine_mode: "rule_scaffold",
    model_used: "离线结构骨架（配置顶部「AI 引擎」即可切换 DeepSeek 真 AI 直出）",
    result,
    markdown_output: "",
    created_at: nowIso,
  };
  brief.markdown_output = buildScopedMarkdown(brief, requestedFormats, channels);

  const existing = loadLocalBriefs();
  saveLocalBriefs([brief, ...existing]);
  return brief;
}

export async function fetchHealth(): Promise<{ status: string; service: string; mode?: string }> {
  try {
    const res = await requestJson<{ status: string; service: string; mode?: string }>("/api/health");
    detectedEdgeWorker = res.service === "meridian-edge-worker";
    return res;
  } catch {
    detectedEdgeWorker = false;
    await loadStaticSnapshot();
    return { status: "ok", service: "whimsy-box-static-snapshot", mode: "static" };
  }
}

export async function fetchSources(): Promise<SourceMeta[]> {
  try {
    const remoteSources = await requestJson<SourceMeta[]>("/api/sources");
    if (isEdgeWorkerBackend()) {
      const snap = await loadStaticSnapshot(false, false).catch(() => null);
      if (snap && snap.sources.length > remoteSources.length) {
        const edgeById = new Map(remoteSources.map((s) => [s.source_id, s]));
        const merged = snap.sources.map((s) => edgeById.get(s.source_id) || s);
        for (const s of remoteSources) {
          if (!merged.some((m) => m.source_id === s.source_id)) {
            merged.push(s);
          }
        }
        return merged;
      }
    }
    return remoteSources;
  } catch {
    const snap = await loadStaticSnapshot();
    return snap.sources;
  }
}

export async function fetchStats(): Promise<StatsResponse> {
  try {
    const remoteStats = await requestJson<StatsResponse>("/api/stats");
    if (isEdgeWorkerBackend()) {
      const snap = await loadStaticSnapshot(false, false).catch(() => null);
      if (snap) {
        const byPlatform: Record<string, number> = { ...snap.stats.by_platform };
        for (const [k, v] of Object.entries(remoteStats.by_platform || {})) {
          byPlatform[k] = Math.max(byPlatform[k] || 0, v);
        }
        const byCategory: Record<string, number> = { ...snap.stats.by_category };
        for (const [k, v] of Object.entries(remoteStats.by_category || {})) {
          byCategory[k] = Math.max(byCategory[k] || 0, v);
        }
        const total = Object.values(byPlatform).reduce((sum, n) => sum + n, 0);
        return {
          total_items: Math.max(total, remoteStats.total_items, snap.stats.total_items),
          by_platform: byPlatform,
          by_category: byCategory,
          last_fetched_at: remoteStats.last_fetched_at || snap.stats.last_fetched_at,
        };
      }
    }
    return remoteStats;
  } catch {
    const snap = await loadStaticSnapshot();
    return snap.stats;
  }
}

export interface ListItemsParams {
  platform?: string;
  category?: string;
  source_id?: string;
  hours?: number;
  sort_by?: "fetched_at" | "hot_score";
  limit?: number;
  offset?: number;
}

function filterAndSortItems(list: RawItem[], params: ListItemsParams, wantCustomFeed: boolean): ItemListResponse {
  let out = wantCustomFeed
    ? [...list]
    : list.filter((i) => !i.source_id.startsWith("custom_feed_"));
  if (params.platform) out = out.filter((i) => i.platform === params.platform);
  if (params.category) out = out.filter((i) => i.category === params.category);
  if (params.source_id) out = out.filter((i) => i.source_id === params.source_id);
  if (params.hours && params.hours > 0) {
    const cutoffMs = Date.now() - params.hours * 3600 * 1000;
    const within = out.filter((i) => {
      const ts = Date.parse(i.published_at || i.fetched_at || "");
      return Number.isFinite(ts) && ts >= cutoffMs;
    });
    if (within.length > 0) out = within;
  }
  if (params.sort_by === "fetched_at") {
    out.sort((a, b) =>
      (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
    );
  } else {
    out.sort((a, b) => computeEffectiveHotScore(b) - computeEffectiveHotScore(a));
  }
  const offset = params.offset || 0;
  const limit = params.limit || 90;
  return { total: out.length, items: out.slice(offset, offset + limit) };
}

export async function fetchItems(params: ListItemsParams = {}): Promise<ItemListResponse> {
  const wantCustomFeed = Boolean(params.source_id && params.source_id.startsWith("custom_feed_"));
  if (isEdgeWorkerBackend()) {
    if (wantCustomFeed && params.source_id) {
      const localMap = loadLocalFeedItemsMap();
      const localItems = localMap[params.source_id] || [];
      return filterAndSortItems(localItems, params, true);
    }
    try {
      const [edgeRes, snap] = await Promise.all([
        requestJson<ItemListResponse>("/api/items?limit=200&sort_by=hot_score"),
        loadStaticSnapshot(false, false).catch(() => null),
      ]);
      const mergedByKey = new Map<string, RawItem>();
      for (const it of edgeRes.items || []) {
        mergedByKey.set(`${it.platform}|${it.title.trim().toLowerCase()}`, it);
      }
      if (snap) {
        for (const it of snap.items.items) {
          const k = `${it.platform}|${it.title.trim().toLowerCase()}`;
          if (!mergedByKey.has(k)) mergedByKey.set(k, it);
        }
      }
      return filterAndSortItems(Array.from(mergedByKey.values()), params, false);
    } catch {
      const snap = await loadStaticSnapshot();
      return filterAndSortItems(snap.items.items, params, wantCustomFeed);
    }
  }

  const qs = new URLSearchParams();
  if (params.platform) qs.set("platform", params.platform);
  if (params.category) qs.set("category", params.category);
  if (params.source_id) qs.set("source_id", params.source_id);
  if (params.hours) qs.set("hours", String(params.hours));
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  try {
    const res = await requestJson<ItemListResponse>(`/api/items${suffix}`);
    if (!wantCustomFeed) {
      const filtered = res.items.filter((i) => !i.source_id.startsWith("custom_feed_"));
      return { total: filtered.length, items: filtered };
    }
    return res;
  } catch {
    const snap = await loadStaticSnapshot();
    return filterAndSortItems(snap.items.items, params, wantCustomFeed);
  }
}

export async function searchItems(params: {
  q: string;
  platform?: string;
  category?: string;
  limit?: number;
}): Promise<SearchResponse> {
  const qs = new URLSearchParams();
  qs.set("q", params.q);
  if (params.platform) qs.set("platform", params.platform);
  if (params.category) qs.set("category", params.category);
  if (params.limit) qs.set("limit", String(params.limit));
  try {
    const remote = await requestJson<SearchResponse>(`/api/search?${qs.toString()}`);
    if (isEdgeWorkerBackend()) {
      const snap = await loadStaticSnapshot(false, false).catch(() => null);
      if (snap) {
        const tokens = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const merged = new Map<string, RawItem>();
        for (const it of remote.items || []) {
          merged.set(`${it.platform}|${it.title.trim().toLowerCase()}`, it);
        }
        for (const it of getAllSnapshotItems(snap)) {
          if (params.platform && it.platform !== params.platform) continue;
          if (params.category && it.category !== params.category) continue;
          const text = `${it.title} ${it.summary} ${it.category} ${it.platform} ${it.sub_sector || ""}`.toLowerCase();
          if (!tokens.every((t) => text.includes(t))) continue;
          const k = `${it.platform}|${it.title.trim().toLowerCase()}`;
          if (!merged.has(k)) merged.set(k, it);
        }
        const list = Array.from(merged.values());
        return { query: params.q, total: list.length, items: list.slice(0, params.limit || 50) };
      }
    }
    return remote;
  } catch {
    const snap = await loadStaticSnapshot();
    const tokens = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = getAllSnapshotItems(snap).filter((i) => {
      const text = `${i.title} ${i.summary} ${i.category} ${i.platform} ${i.sub_sector || ""}`.toLowerCase();
      return tokens.every((t) => text.includes(t));
    });
    if (params.platform) list = list.filter((i) => i.platform === params.platform);
    if (params.category) list = list.filter((i) => i.category === params.category);
    return { query: params.q, total: list.length, items: list.slice(0, params.limit || 50) };
  }
}

function mergeLiveItemsIntoSnapshot(
  snap: StaticRadarSnapshot,
  liveItems: RawItem[],
  collectedAt: string,
  liveResults: FetchResult[] = [],
  persistOverlay = true
): number {
  // 同步回写 snap.sources 与 snap.ai.sources 的最新采集时间与状态，修复侧边栏始终停留在旧快照时间的问题
  if (liveResults.length > 0) {
    const resultBySource = new Map<string, FetchResult>(
      liveResults.map((r) => [r.source_id, r])
    );
    const updateSourceMeta = (src: SourceMeta): SourceMeta => {
      const res = resultBySource.get(src.source_id);
      if (!res) return src;
      if (res.status === "ok") {
        return {
          ...src,
          last_status: "ok",
          last_fetched_at: collectedAt,
          last_count: res.fetched_count,
          last_error: "",
        };
      }
      return {
        ...src,
        last_error: res.error_message || src.last_error,
      };
    };
    snap.sources = snap.sources.map(updateSourceMeta);
    if (Array.isArray(snap.ai?.ai_sources)) {
      snap.ai = { ...snap.ai, ai_sources: snap.ai.ai_sources.map(updateSourceMeta) };
    }
  }

  if (liveItems.length === 0) return 0;

  const normalizeKey = (item: RawItem): string =>
    `${item.platform}|${item.title.trim().toLowerCase()}`;

  const existingTitles = new Set(snap.items.items.map((i) => i.title.trim().toLowerCase()));
  let newlyAdded = 0;

  const mergedByKey = new Map<string, RawItem>();
  // 新抓取的实时热点按「平台+归一化标题」覆盖旧快照同名条目，确保时间戳刷新且不重复
  for (const item of liveItems) {
    mergedByKey.set(normalizeKey(item), item);
    if (!existingTitles.has(item.title.trim().toLowerCase())) {
      newlyAdded += 1;
    }
  }
  for (const old of snap.items.items) {
    const k = normalizeKey(old);
    if (!mergedByKey.has(k)) {
      mergedByKey.set(k, old);
    }
  }

  const allMerged = Array.from(mergedByKey.values()).sort(
    (a, b) => computeEffectiveHotScore(b) - computeEffectiveHotScore(a)
  );
  const byCategory: Record<string, number> = {};
  const byPlatform: Record<string, number> = {};
  for (const it of allMerged) {
    byCategory[it.category] = (byCategory[it.category] || 0) + 1;
    byPlatform[it.platform] = (byPlatform[it.platform] || 0) + 1;
  }

  // 同步更新 AI 专栏 US/CN/GLOBAL/具身智能 分布
  const aiItems = allMerged.filter((i) => i.category === "AI与具身智能" || Boolean(i.sub_sector));
  const aiByRegion: Record<string, number> = { US: 0, CN: 0, GLOBAL: 0 };
  const aiBySector: Record<string, number> = {};
  const aiByPlat: Record<string, number> = {};
  const usItems: RawItem[] = [];
  const cnItems: RawItem[] = [];
  const globalItems: RawItem[] = [];
  const embodiedItems: RawItem[] = [];

  for (const it of aiItems) {
    const reg = it.region === "US" || it.region === "CN" ? it.region : "GLOBAL";
    aiByRegion[reg] = (aiByRegion[reg] || 0) + 1;
    const sec = it.sub_sector || "AI应用与生态";
    aiBySector[sec] = (aiBySector[sec] || 0) + 1;
    aiByPlat[it.platform] = (aiByPlat[it.platform] || 0) + 1;
    if (reg === "US" && usItems.length < 30) usItems.push(it);
    if (reg === "CN" && cnItems.length < 30) cnItems.push(it);
    if (reg === "GLOBAL" && globalItems.length < 30) globalItems.push(it);
    if (sec === "具身智能与机器人" && embodiedItems.length < 30) embodiedItems.push(it);
  }

  snap.generated_at = collectedAt;
  snap.items = { total: allMerged.length, items: allMerged.slice(0, 220) };
  snap.stats = {
    total_items: allMerged.length,
    by_category: byCategory,
    by_platform: byPlatform,
    last_fetched_at: collectedAt,
  };
  snap.ai = {
    ...snap.ai,
    total_ai_items: aiItems.length,
    by_region: aiByRegion,
    by_sub_sector: aiBySector,
    by_platform: aiByPlat,
    us_items: usItems,
    cn_items: cnItems,
    global_items: globalItems,
    embodied_items: embodiedItems,
  };
  liveBrowserRefreshed = true;
  if (persistOverlay) {
    saveLiveOverlay(collectedAt, liveItems, liveResults);
  }
  return newlyAdded;
}

export async function triggerCollect(sourceId?: string): Promise<FetchResult[]> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  try {
    return await requestJson(`/api/collect/run${qs}`, { method: "POST" });
  } catch {
    // 静态托管模式：先刷新云端快照，再立即发起浏览器端实时抓取（支持单源定向直采）
    const snap = await loadStaticSnapshot(true);
    const live = await collectLiveInBrowser(false, sourceId);
    const newlyAdded = mergeLiveItemsIntoSnapshot(snap, live.items, live.collectedAt, live.results);
    if (live.okSources > 0) {
      return live.results.map((r, idx) =>
        idx === 0 && r.status === "ok"
          ? { ...r, inserted_count: Math.max(newlyAdded, r.inserted_count) }
          : r
      );
    }
    return live.results;
  }
}

export async function fetchClusters(params: {
  category?: string;
  window_stage?: string;
  min_platforms?: number;
  limit?: number;
} = {}): Promise<ClusterListResponse> {
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.window_stage) qs.set("window_stage", params.window_stage);
  if (params.min_platforms) qs.set("min_platforms", String(params.min_platforms));
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  try {
    return await requestJson(`/api/clusters${suffix}`);
  } catch {
    const snap = await loadStaticSnapshot();
    let list = [...snap.clusters.clusters];
    if (params.category) list = list.filter((c) => c.category === params.category);
    if (params.window_stage) list = list.filter((c) => c.window_stage === params.window_stage);
    if (params.min_platforms) list = list.filter((c) => c.platform_count >= params.min_platforms!);
    return { total: list.length, clusters: list.slice(0, params.limit || 50) };
  }
}

export async function fetchClusterDetail(clusterId: number): Promise<ClusterDetail> {
  try {
    return await requestJson(`/api/clusters/${clusterId}`);
  } catch {
    const snap = await loadStaticSnapshot();
    const found = snap.clusters.clusters.find((c) => c.id === clusterId) || snap.clusters.clusters[0];
    return { ...found, items: snap.items.items.slice(0, 6) };
  }
}

export async function rebuildClusters(hours = 48): Promise<ClusterRebuildResponse> {
  try {
    return await requestJson(`/api/clusters/rebuild?hours=${hours}`, { method: "POST" });
  } catch {
    const snap = await loadStaticSnapshot(true);
    const golden = snap.clusters.clusters.filter((c) => c.window_stage === "黄金窗口").length;
    return {
      processed_items: snap.items.items.length,
      cluster_count: snap.clusters.clusters.length,
      golden_window_count: golden,
    };
  }
}

export async function fetchCustomFeeds(): Promise<CustomFeed[]> {
  try {
    return await requestJson("/api/feeds");
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_FEEDS_KEY);
      return raw ? (JSON.parse(raw) as CustomFeed[]) : [];
    } catch {
      return [];
    }
  }
}

export async function addCustomFeed(payload: {
  name: string;
  platform: string;
  category: string;
  feed_url: string;
}): Promise<CustomFeed> {
  try {
    return await requestJson("/api/feeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    const existing = await fetchCustomFeeds();
    const normName = payload.name.trim().toLowerCase();
    const dup = existing.find(
      (f) => f.name.trim().toLowerCase() === normName && f.platform === payload.platform
    );
    if (dup) return dup;
    const created: CustomFeed = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      ...payload,
      tier: "L2",
      enabled: true,
      created_at: new Date().toISOString(),
    };
    localStorage.setItem(LOCAL_FEEDS_KEY, JSON.stringify([created, ...existing]));
    return created;
  }
}

export async function batchImportCustomFeeds(
  payloads: Array<{
    name: string;
    platform: string;
    category: string;
    feed_url: string;
  }>
): Promise<{ added: CustomFeed[]; skipped: number; all: CustomFeed[] }> {
  const existing = await fetchCustomFeeds();
  const seen = new Set(existing.map((f) => `${f.platform}|${f.name.trim().toLowerCase()}`));
  const added: CustomFeed[] = [];
  let skipped = 0;
  let idSeed = Date.now();

  for (const p of payloads) {
    const key = `${p.platform}|${p.name.trim().toLowerCase()}`;
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    try {
      const created = await requestJson<CustomFeed>("/api/feeds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      added.push(created);
    } catch {
      idSeed += 1;
      added.push({
        id: idSeed,
        ...p,
        tier: "L2",
        enabled: true,
        created_at: new Date().toISOString(),
      });
    }
  }

  const all = [...added, ...existing];
  try {
    localStorage.setItem(LOCAL_FEEDS_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
  return { added, skipped, all };
}

export function addManualSampleToFeed(
  feed: CustomFeed,
  sample: { title: string; url?: string; summary: string; isSticker?: boolean }
): RawItem {
  const nowIso = new Date().toISOString();
  const map = loadLocalFeedItemsMap();
  const prev = map[String(feed.id)] || [];
  const item: RawItem = {
    id: Date.now(),
    item_hash: hashFeedItem(`manual|${feed.id}|${sample.url || sample.title}|${Date.now()}`),
    source_id: `custom_feed_${feed.id}`,
    platform: feed.platform,
    category: feed.category || "公众号标杆",
    title: sample.title.trim(),
    summary: sample.summary.trim().slice(0, 600),
    url: (sample.url || "").trim() || feed.feed_url,
    author: feed.name,
    rank: 1,
    hot_score: 96,
    metrics: {
      feed_id: feed.id,
      feed_name: feed.name,
      feed_url: feed.feed_url,
      live_l2: true,
      wechat_track: "manual_paste",
      content_type: sample.isSticker ? "sticker_post" : "article",
    },
    region: "CN",
    sub_sector: feed.category || "公众号标杆",
    published_at: nowIso,
    fetched_at: nowIso,
  };
  map[String(feed.id)] = [item, ...prev].slice(0, 80);
  saveLocalFeedItemsMap(map);
  return item;
}

function loadLocalFeedItemsMap(): Record<string, RawItem[]> {
  try {
    const raw = localStorage.getItem(LOCAL_FEED_ITEMS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RawItem[]>) : {};
  } catch {
    return {};
  }
}

function saveLocalFeedItemsMap(map: Record<string, RawItem[]>): void {
  try {
    localStorage.setItem(LOCAL_FEED_ITEMS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function stripHtmlTags(raw: string): string {
  return (raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function hashFeedItem(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `l2_${(h >>> 0).toString(16).padStart(8, "0")}`;
}

export function isWechatSingleArticleUrl(url: string): boolean {
  return /mp\.weixin\.qq\.com\/s(\/|\?)/i.test(url.trim());
}

function parseXmlFeedItems(xmlText: string, feed: CustomFeed, nowIso: string): RawItem[] {
  if (typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  const rssNodes = Array.from(doc.querySelectorAll("item"));
  const atomNodes = rssNodes.length > 0 ? [] : Array.from(doc.querySelectorAll("entry"));
  const nodes = rssNodes.length > 0 ? rssNodes : atomNodes;

  return nodes
    .slice(0, 50)
    .map((node, idx) => {
      const title = (node.querySelector("title")?.textContent || "").trim();
      const linkEl = node.querySelector("link");
      const link = (linkEl?.getAttribute("href") || linkEl?.textContent || "").trim();
      const desc = stripHtmlTags(
        node.querySelector("description, summary, content")?.textContent || ""
      ).slice(0, 260);
      const rawDate = (
        node.querySelector("pubDate, published, updated")?.textContent || ""
      ).trim();
      const parsedTs = rawDate ? Date.parse(rawDate) : NaN;
      const pubIso = Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : nowIso;
      const author = (node.querySelector("author name, author, creator")?.textContent || feed.name).trim();
      if (!title) return null;
      return {
        id: Date.now() + idx,
        item_hash: hashFeedItem(`${feed.id}|${link || title}`),
        source_id: `custom_feed_${feed.id}`,
        platform: feed.platform,
        category: feed.category || "公众号标杆",
        title,
        summary: desc || `${feed.name} · 订阅内容`,
        url: link || feed.feed_url,
        author: author || feed.name,
        rank: idx + 1,
        hot_score: Math.max(60, 92 - idx * 1.2),
        metrics: {
          feed_id: feed.id,
          feed_name: feed.name,
          feed_url: feed.feed_url,
          live_l2: true,
        },
        region: "CN",
        sub_sector: feed.category || "公众号标杆",
        published_at: pubIso,
        fetched_at: nowIso,
      } as RawItem;
    })
    .filter((x): x is RawItem => Boolean(x));
}

const WEWE_RSS_BASE_KEY = "meridian_wewe_rss_base";

export function getWeWeRssBase(): string {
  try {
    return (localStorage.getItem(WEWE_RSS_BASE_KEY) || "").trim().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function setWeWeRssBase(url: string): void {
  try {
    const cleaned = url.trim().replace(/\/+$/, "");
    if (cleaned) localStorage.setItem(WEWE_RSS_BASE_KEY, cleaned);
    else localStorage.removeItem(WEWE_RSS_BASE_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function isWechatAccountPseudoUrl(url: string): boolean {
  return /^wechat:\/\/account\//i.test(url.trim());
}

function detectWechatContentMeta(title: string, rawHtml: string): {
  contentType: "sticker_post" | "article";
  imageCount: number;
} {
  const imgMatches = rawHtml.match(/<img\b/gi) || [];
  const imageCount = imgMatches.length;
  const plainText = stripHtmlTags(rawHtml);
  const titleHint = /贴图|图集|小绿书|组图|图文|壁纸|海报/.test(title);
  const showTypeHint = /item_show_type["']?\s*[:=]\s*["']?8\b/i.test(rawHtml);
  const isSticker =
    showTypeHint ||
    titleHint ||
    (imageCount >= 3 && plainText.length < 220);
  return {
    contentType: isSticker ? "sticker_post" : "article",
    imageCount,
  };
}

async function fetchRss2JsonForFeed(
  targetRssUrl: string,
  feed: CustomFeed,
  nowIso: string,
  trackLabel = "direct_rss"
): Promise<RawItem[]> {
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(targetRssUrl)}&count=50`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9500);
  try {
    const resp = await fetch(apiUrl, { signal: ctrl.signal });
    if (!resp.ok) throw new Error(`RSS 网关 HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      status?: string;
      message?: string;
      items?: Array<{
        title?: string;
        link?: string;
        pubDate?: string;
        author?: string;
        description?: string;
        content?: string;
      }>;
    };
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error(data.message || "该链接暂未返回有效 RSS/Atom 内容");
    }
    return data.items
      .filter((entry) => Boolean(entry.title))
      .slice(0, 50)
      .map((entry, idx) => {
        const title = String(entry.title || "").trim();
        const rawDate = entry.pubDate ? entry.pubDate.replace(" ", "T") + "Z" : "";
        const parsedTs = rawDate ? Date.parse(rawDate) : NaN;
        const pubIso = Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : nowIso;
        const rawHtml = String(entry.content || entry.description || "");
        const summary = stripHtmlTags(rawHtml).slice(0, 260);
        const link = String(entry.link || feed.feed_url).trim();
        const contentMeta = detectWechatContentMeta(title, rawHtml);
        return {
          id: Date.now() + idx,
          item_hash: hashFeedItem(`${feed.id}|${link || title}`),
          source_id: `custom_feed_${feed.id}`,
          platform: feed.platform,
          category: feed.category || "公众号标杆",
          title,
          summary: summary || `${feed.name} · 订阅文章`,
          url: link,
          author: String(entry.author || feed.name).trim() || feed.name,
          rank: idx + 1,
          hot_score: Math.max(60, 92 - idx * 1.2),
          metrics: {
            feed_id: feed.id,
            feed_name: feed.name,
            feed_url: feed.feed_url,
            live_l2: true,
            wechat_track: trackLabel,
            content_type: contentMeta.contentType,
            image_count: contentMeta.imageCount,
          },
          region: "CN",
          sub_sector: feed.category || "公众号标杆",
          published_at: pubIso,
          fetched_at: nowIso,
        };
      });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchViaEdgeRssProxy(
  rssUrl: string,
  feed: CustomFeed,
  nowIso: string,
  trackLabel = "edge_rss_proxy"
): Promise<RawItem[]> {
  const apiBase = getApiBase();
  if (!apiBase) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9500);
  try {
    const resp = await fetch(`${apiBase}/api/l2/rss-proxy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: rssUrl, author: feed.name }),
      signal: ctrl.signal,
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      items?: Array<{
        title?: string;
        url?: string;
        summary?: string;
        author?: string;
        published_at?: string;
        image_count?: number;
        is_sticker_post?: boolean;
      }>;
    };
    if (!Array.isArray(data.items) || data.items.length === 0) return [];
    return data.items.slice(0, 40).map((entry, idx) => ({
      id: Date.now() + idx,
      item_hash: hashFeedItem(`${feed.id}|${entry.url || entry.title}`),
      source_id: `custom_feed_${feed.id}`,
      platform: feed.platform,
      category: feed.category || "公众号标杆",
      title: String(entry.title || "").trim(),
      summary: String(entry.summary || "").trim() || `${feed.name} · 订阅内容`,
      url: String(entry.url || feed.feed_url).trim(),
      author: String(entry.author || feed.name).trim() || feed.name,
      rank: idx + 1,
      hot_score: Math.max(60, 94 - idx * 1.1),
      metrics: {
        feed_id: feed.id,
        feed_name: feed.name,
        feed_url: feed.feed_url,
        live_l2: true,
        wechat_track: trackLabel,
        content_type: entry.is_sticker_post ? "sticker_post" : "article",
        image_count: Number(entry.image_count || 0),
      },
      region: feed.category === "海外一手" ? "US" : "CN",
      sub_sector: feed.category || "公众号标杆",
      published_at: entry.published_at || nowIso,
      fetched_at: nowIso,
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchViaEdgeBenchmark(
  accountName: string,
  feed: CustomFeed,
  nowIso: string
): Promise<RawItem[]> {
  const apiBase = getApiBase();
  if (!apiBase) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 11000);
  try {
    const resp = await fetch(`${apiBase}/api/l2/benchmark-fetch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: accountName, category: feed.category }),
      signal: ctrl.signal,
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      articles?: Array<{
        title?: string;
        source?: string;
        published_at?: string;
        url?: string;
        snippet?: string;
        excerpt?: string;
      }>;
    };
    if (!Array.isArray(data.articles) || data.articles.length === 0) return [];
    return data.articles.slice(0, 15).map((art, idx) => {
      const pubTs = art.published_at ? Date.parse(art.published_at) : NaN;
      const pubIso = Number.isFinite(pubTs) ? new Date(pubTs).toISOString() : nowIso;
      const summaryText = (art.excerpt || art.snippet || `${accountName} · 近期文章`).slice(0, 420);
      const title = String(art.title || "").trim();
      return {
        id: Date.now() + idx,
        item_hash: hashFeedItem(`${feed.id}|${art.url || title}`),
        source_id: `custom_feed_${feed.id}`,
        platform: feed.platform,
        category: feed.category || "公众号标杆",
        title,
        summary: summaryText,
        url: String(art.url || feed.feed_url).trim(),
        author: accountName,
        rank: idx + 1,
        hot_score: Math.max(62, 93 - idx * 1.4),
        metrics: {
          feed_id: feed.id,
          feed_name: feed.name,
          feed_url: feed.feed_url,
          live_l2: true,
          wechat_track: "edge_benchmark",
          source_channel: art.source || "",
          has_excerpt: Boolean(art.excerpt),
          content_type: /贴图|图集|小绿书|组图/.test(title) ? "sticker_post" : "article",
        },
        region: "CN",
        sub_sector: feed.category || "公众号标杆",
        published_at: pubIso,
        fetched_at: nowIso,
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function collectSingleCustomFeed(
  feed: CustomFeed,
  directRssFallbackUrl?: string
): Promise<{ result: FetchResult; items: RawItem[] }> {
  const started = Date.now();
  const nowIso = new Date().toISOString();
  const map = loadLocalFeedItemsMap();
  const prevItems = map[String(feed.id)] || [];
  const prevKeys = new Set(prevItems.map((i) => i.url || i.title));

  let fetched: RawItem[] = [];
  let errorMsg = "";

  try {
    const isSingleWechat = isWechatSingleArticleUrl(feed.feed_url);
    const isAccountMode = isWechatAccountPseudoUrl(feed.feed_url);
    const weweBase = getWeWeRssBase();

    if (isSingleWechat || isAccountMode) {
      let resolvedName = feed.name.trim();
      let resolvedTitle = "";
      let resolvedSticker = false;

      // 若已配置边缘代理/后端，优先解析单篇微信链接提取真实公众号名与贴图标识
      const apiBase = getApiBase();
      if (isSingleWechat && apiBase) {
        try {
          const r = await fetch(
            `${apiBase}/api/wechat/resolve?url=${encodeURIComponent(feed.feed_url)}&name=${encodeURIComponent(feed.name)}`
          );
          if (r.ok) {
            const info = (await r.json()) as {
              account_name?: string;
              sample_title?: string;
              is_sticker_post?: boolean;
            };
            if (info.account_name) resolvedName = info.account_name;
            if (info.sample_title) resolvedTitle = info.sample_title;
            if (info.is_sticker_post) resolvedSticker = true;
          }
        } catch {
          // ignore edge resolve error
        }
      }

      // 轨道 B：若用户已配置 WeWe-RSS 服务地址，优先经 Edge RSS 代理（或直连）拉取全量 Atom 源
      let weweHits: RawItem[] = [];
      if (weweBase) {
        try {
          const allAtomUrl = `${weweBase}/feeds/all.atom`;
          const kw = resolvedName.toLowerCase();
          let parsed = await fetchViaEdgeRssProxy(allAtomUrl, feed, nowIso, "wewe_rss");
          if (parsed.length === 0) {
            const directResp = await fetch(allAtomUrl);
            if (directResp.ok) {
              const xmlText = await directResp.text();
              parsed = parseXmlFeedItems(xmlText, feed, nowIso);
            }
          }
          weweHits = parsed
            .filter(
              (i) =>
                i.author.toLowerCase().includes(kw) ||
                i.title.toLowerCase().includes(kw) ||
                i.summary.toLowerCase().includes(kw)
            )
            .map((i) => ({
              ...i,
              metrics: {
                ...i.metrics,
                wechat_track: "wewe_rss",
                content_type: detectWechatContentMeta(i.title, i.summary).contentType,
              },
            }));
        } catch {
          // fallback to Track A
        }
      }

      if (weweHits.length > 0) {
        fetched = weweHits;
      } else {
        // 轨道 A1：若该标杆账号拥有官方标准 RSS，优先经 Edge 代理直拉
        let rssDirectHits: RawItem[] = [];
        if (directRssFallbackUrl) {
          rssDirectHits = await fetchViaEdgeRssProxy(
            directRssFallbackUrl,
            feed,
            nowIso,
            "official_rss"
          );
        }

        // 轨道 A2：优先调用自建 Cloudflare Edge `/api/l2/benchmark-fetch`（无第三方限流、含正文摘要抽取）
        const edgeHits =
          rssDirectHits.length > 0
            ? rssDirectHits
            : await fetchViaEdgeBenchmark(resolvedName, feed, nowIso);

        // 轨道 A3：若 Edge 未命中，再兜底 rss2json 公开索引
        let aggregated: RawItem[] = edgeHits;
        if (aggregated.length === 0) {
          const queries = [
            `https://news.google.com/rss/search?q=${encodeURIComponent(`"${resolvedName}" 微信公众号`)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`,
            `https://www.bing.com/news/search?q=${encodeURIComponent(`${resolvedName} 微信公众号`)}&format=rss`,
          ];
          const settled = await Promise.allSettled(
            queries.map((q) => fetchRss2JsonForFeed(q, feed, nowIso, "public_aggregate"))
          );
          const fallbackList: RawItem[] = [];
          for (const res of settled) {
            if (res.status === "fulfilled") fallbackList.push(...res.value);
          }
          aggregated = fallbackList;
        }

        if (isSingleWechat) {
          const pinned: RawItem = {
            id: Date.now(),
            item_hash: hashFeedItem(`${feed.id}|${feed.feed_url}`),
            source_id: `custom_feed_${feed.id}`,
            platform: feed.platform,
            category: feed.category || "公众号标杆",
            title: resolvedTitle ? `【已绑定】${resolvedTitle}` : `【已绑定文章】${resolvedName}（点击查看原文）`,
            summary:
              "已通过公众号名称自动聚合全网近期收录文章；如需 100% 同步该号全部历史群发与贴图（小绿书），请在左侧填入免费 WeWe-RSS 桥接地址。",
            url: feed.feed_url,
            author: resolvedName,
            rank: 1,
            hot_score: 95,
            metrics: {
              feed_id: feed.id,
              feed_name: feed.name,
              feed_url: feed.feed_url,
              live_l2: true,
              single_article_link: true,
              wechat_track: "public_aggregate",
              content_type: resolvedSticker ? "sticker_post" : "article",
            },
            region: "CN",
            sub_sector: feed.category || "公众号标杆",
            published_at: nowIso,
            fetched_at: nowIso,
          };
          fetched = [pinned, ...aggregated];
        } else {
          fetched = aggregated;
        }
      }
    } else {
      // 标准 RSS / Atom 链接：优先走自建 Edge RSS 代理（无 CORS / 无第三方限流）
      const edgeRss = await fetchViaEdgeRssProxy(feed.feed_url, feed, nowIso, "edge_rss_proxy");
      if (edgeRss.length > 0) {
        fetched = edgeRss;
      } else {
        try {
          fetched = await fetchRss2JsonForFeed(feed.feed_url, feed, nowIso, "direct_rss");
        } catch (rssErr) {
          const directResp = await fetch(feed.feed_url);
          if (!directResp.ok) throw rssErr;
          const xmlText = await directResp.text();
          fetched = parseXmlFeedItems(xmlText, feed, nowIso).map((item) => ({
            ...item,
            metrics: {
              ...item.metrics,
              wechat_track: "wewe_rss",
              content_type: detectWechatContentMeta(item.title, item.summary).contentType,
            },
          }));
          if (fetched.length === 0) throw rssErr;
        }
      }
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err);
  }

  // 合并历史缓存并按发布时间倒序去重
  const mergedMap = new Map<string, RawItem>();
  for (const item of [...fetched, ...prevItems]) {
    const key = item.url || item.item_hash;
    if (!mergedMap.has(key)) mergedMap.set(key, item);
  }
  const merged = Array.from(mergedMap.values()).sort((a, b) =>
    (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
  );

  map[String(feed.id)] = merged.slice(0, 80);
  saveLocalFeedItemsMap(map);

  const newlyInserted = fetched.filter((i) => !prevKeys.has(i.url || i.title)).length;
  return {
    items: map[String(feed.id)],
    result: {
      source_id: `custom_feed_${feed.id}`,
      platform: feed.platform,
      status: errorMsg && fetched.length === 0 ? "error" : "ok",
      fetched_count: fetched.length,
      inserted_count: newlyInserted,
      error_message: errorMsg,
      duration_ms: Date.now() - started,
    },
  };
}

export async function fetchCustomFeedItems(feedId?: number): Promise<RawItem[]> {
  const localMap = loadLocalFeedItemsMap();
  const localItems =
    feedId !== undefined
      ? localMap[String(feedId)] || []
      : Object.values(localMap).flat();

  try {
    if (feedId !== undefined) {
      const res = await requestJson<ItemListResponse>(
        `/api/items?source_id=custom_feed_${feedId}&sort_by=fetched_at&limit=100`
      );
      const byKey = new Map<string, RawItem>();
      for (const item of [...res.items, ...localItems]) {
        const key = item.url || item.item_hash;
        if (!byKey.has(key)) byKey.set(key, item);
      }
      return Array.from(byKey.values()).sort((a, b) =>
        (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
      );
    }
  } catch {
    // 静态/离线模式直接返回本地独立存储的 L2 订阅内容
  }
  return [...localItems].sort((a, b) =>
    (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
  );
}

export async function deleteCustomFeed(feedId: number): Promise<{ deleted: boolean }> {
  const removeLocalCache = () => {
    const map = loadLocalFeedItemsMap();
    delete map[String(feedId)];
    saveLocalFeedItemsMap(map);
  };
  try {
    const res = await requestJson<{ deleted: boolean }>(`/api/feeds/${feedId}`, {
      method: "DELETE",
    });
    removeLocalCache();
    return res;
  } catch {
    const existing = await fetchCustomFeeds();
    localStorage.setItem(
      LOCAL_FEEDS_KEY,
      JSON.stringify(existing.filter((f) => f.id !== feedId))
    );
    removeLocalCache();
    return { deleted: true };
  }
}

export interface BatchCollectProgress {
  completed: number;
  total: number;
  feed: CustomFeed;
  result: FetchResult;
  items: RawItem[];
}

async function collectSingleFeedWithTimeout(
  feed: CustomFeed,
  directRssFallbackUrl?: string,
  timeoutMs = 14000
): Promise<{ result: FetchResult; items: RawItem[] }> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      collectSingleCustomFeed(feed, directRssFallbackUrl),
      new Promise<{ result: FetchResult; items: RawItem[] }>((resolve) => {
        timer = setTimeout(async () => {
          const cached = await fetchCustomFeedItems(feed.id).catch(() => []);
          resolve({
            items: cached,
            result: {
              source_id: `custom_feed_${feed.id}`,
              platform: feed.platform,
              status: "error",
              fetched_count: 0,
              inserted_count: 0,
              error_message: `拉取超时（>${Math.round(timeoutMs / 1000)}s），已跳过避免阻塞队列`,
              duration_ms: Date.now() - started,
            },
          });
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function collectCustomFeeds(
  targetFeedIds?: number[],
  rssFallbackByName?: Record<string, string>,
  onProgress?: (progress: BatchCollectProgress) => void
): Promise<FetchResult[]> {
  if (!onProgress && !targetFeedIds) {
    try {
      return await requestJson("/api/feeds/collect", { method: "POST" });
    } catch {
      // fallback to browser + Edge orchestration
    }
  }
  const allFeeds = await fetchCustomFeeds();
  const idSet = targetFeedIds ? new Set(targetFeedIds) : null;
  const targets = idSet ? allFeeds.filter((f) => idSet.has(f.id)) : allFeeds;
  if (targets.length === 0) return [];

  const results: FetchResult[] = new Array(targets.length);
  let cursor = 0;
  let completed = 0;
  const concurrency = Math.min(5, targets.length);

  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor++;
      const feed = targets[idx];
      const settled = await collectSingleFeedWithTimeout(
        feed,
        rssFallbackByName?.[feed.name.trim().toLowerCase()]
      );
      results[idx] = settled.result;
      completed += 1;
      onProgress?.({
        completed,
        total: targets.length,
        feed,
        result: settled.result,
        items: settled.items,
      });
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}

export async function liveFederatedSearch(
  query: string,
  limit = 40
): Promise<LiveSearchResponse> {
  try {
    return await requestJson("/api/search/live", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit }),
    });
  } catch {
    const snap = await loadStaticSnapshot();
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits = getAllSnapshotItems(snap)
      .filter((i) => {
        const text = `${i.title} ${i.summary} ${i.category} ${i.platform} ${i.sub_sector || ""}`.toLowerCase();
        return tokens.every((t) => text.includes(t));
      })
      .slice(0, limit);
    return {
      query,
      local_count: hits.length,
      live_fetched_count: 0,
      live_inserted_count: 0,
      providers: [{ provider: "cloud_snapshot", status: "ok", count: hits.length, error: "" }],
      items: hits,
    };
  }
}

export async function fetchDeepNote(payload: {
  item_hash: string;
  url: string;
  platform: string;
  title: string;
}): Promise<DeepNote> {
  try {
    return await requestJson("/api/deep/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    const snap = await loadStaticSnapshot().catch(() => null);
    const found = snap ? getAllSnapshotItems(snap).find((i) => i.item_hash === payload.item_hash) : null;
    return {
      item_hash: payload.item_hash,
      platform: payload.platform,
      source_url: payload.url,
      full_text:
        found?.summary ||
        `「${payload.title}」—— 当前为云端静态快照模式，请点击标题外链阅读原文，或连接实时后端启用全站正文与评论区深挖。`,
      top_comments: [],
      provider: "cloud_snapshot",
      status: "ok",
      note: "云端快照模式已展示已入库摘要",
      fetched_at: new Date().toISOString(),
    };
  }
}

export async function generateDeepBrief(payload: {
  cluster_id?: number | null;
  item_hashes?: string[];
  custom_topic?: string;
  persona?: string;
  custom_instruction?: string;
  source_notes?: string;
  prefetched_dossier?: FactDossier | null;
  target_tools?: string[];
  content_formats?: string[];
  target_channels?: string[];
  comic_episodes?: number;
}): Promise<TopicBrief> {
  // 1. If connected to a real Python FastAPI backend (not Edge Worker & not static snapshot), try server-side 4-agent pipeline
  if (!isEdgeWorkerBackend() && !usingStaticSnapshot) {
    try {
      return await requestJson("/api/think/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // fall through to unified LLM or offline scaffold
    }
  }

  const snap = await loadStaticSnapshot().catch(() => null);
  const allItems = snap ? getAllSnapshotItems(snap) : [];
  const overlayItems = loadLiveOverlay()?.items || [];
  const mergedPool = [...overlayItems, ...allItems];
  const matchedItems = (payload.item_hashes || [])
    .map((h) => mergedPool.find((i) => i.item_hash === h))
    .filter((x): x is RawItem => Boolean(x));

  const resolvedTitle =
    payload.custom_topic?.trim() ||
    matchedItems[0]?.title ||
    snap?.clusters.clusters.find((c) => c.id === payload.cluster_id)?.title ||
    "DAVYLAB 热点深度选题";

  // 2. Primary cloud/browser intelligence: call unified LLM (DeepSeek Official / Gemini $10-guarded) directly!
  if (isLlmConfigured()) {
    const { brief, fallbackNotice } = await generateBriefWithUnifiedLlm(
      payload,
      matchedItems,
      resolvedTitle
    );
    if (fallbackNotice) {
      brief.model_used = `${brief.model_used} · ${fallbackNotice}`;
    }
    const existing = loadLocalBriefs();
    saveLocalBriefs([brief, ...existing]);
    return brief;
  }

  // 3. Explicit offline scaffold only when neither backend nor LLM API Key is configured
  return buildLocalBrowserBrief(payload, snap);
}

export async function fetchTopicBriefs(limit = 30): Promise<TopicBriefSummary[]> {
  try {
    return await requestJson(`/api/think/briefs?limit=${limit}`);
  } catch {
    return loadLocalBriefs()
      .slice(0, limit)
      .map((b) => ({
        id: b.id,
        topic_title: b.topic_title,
        cluster_id: b.cluster_id,
        engine_mode: b.engine_mode,
        model_used: b.model_used,
        created_at: b.created_at,
      }));
  }
}

export async function fetchTopicBriefDetail(briefId: number): Promise<TopicBrief> {
  try {
    return await requestJson(`/api/think/briefs/${briefId}`);
  } catch {
    const found = loadLocalBriefs().find((b) => b.id === briefId);
    if (!found) throw new Error("未找到该本地选题包");
    return found;
  }
}

export async function deleteTopicBrief(briefId: number): Promise<{ deleted: boolean }> {
  try {
    return await requestJson(`/api/think/briefs/${briefId}`, { method: "DELETE" });
  } catch {
    const list = loadLocalBriefs().filter((b) => b.id !== briefId);
    saveLocalBriefs(list);
    return { deleted: true };
  }
}

export async function fetchAiOverview(params: {
  sub_sector?: string;
  hours?: number;
  limit?: number;
} = {}): Promise<AiOverviewResponse> {
  const qs = new URLSearchParams();
  if (params.sub_sector) qs.set("sub_sector", params.sub_sector);
  if (params.hours) qs.set("hours", String(params.hours));
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  try {
    return await requestJson(`/api/ai/overview${suffix}`);
  } catch {
    const snap = await loadStaticSnapshot();
    const ai = snap.ai;
    if (!params.sub_sector) return ai;
    const match = (i: RawItem) => i.sub_sector === params.sub_sector;
    return {
      ...ai,
      us_items: ai.us_items.filter(match),
      cn_items: ai.cn_items.filter(match),
      global_items: ai.global_items.filter(match),
      embodied_items: ai.embodied_items.filter(match),
    };
  }
}

export async function collectAiSources(): Promise<FetchResult[]> {
  try {
    return await requestJson("/api/ai/collect", { method: "POST" });
  } catch {
    const snap = await loadStaticSnapshot(true);
    const live = await collectLiveInBrowser(true);
    mergeLiveItemsIntoSnapshot(snap, live.items, live.collectedAt, live.results);
    return live.results;
  }
}

export {
  getApifyDouyinConfig,
  loadCachedApifyDouyinItems,
  setApifyDouyinConfig,
  type ApifyDouyinConfig,
};

export async function fetchApifyDouyinData(
  mode: "last" | "sync" = "last",
  overrideCfg?: ApifyDouyinConfig
): Promise<{ items: RawItem[]; via: "edge_worker" | "direct_byok"; message: string }> {
  return syncApifyDouyinDataWithBase(getApiBase(), mode, overrideCfg);
}

export async function fetchDouyinRadarData(forceRefresh = false): Promise<{
  douyinItems: RawItem[];
  crossPlatformItems: RawItem[];
  sourceMode: "live_api" | "edge_worker" | "browser_snapshot";
}> {
  let douyinItems: RawItem[] = [];
  let crossPlatformItems: RawItem[] = [];
  let sourceMode: "live_api" | "edge_worker" | "browser_snapshot" = "browser_snapshot";

  // 1. 优先尝试边缘 Worker / 后端实时接口
  const apiBase = getApiBase();
  if (apiBase) {
    try {
      const [dyRes, allRes] = await Promise.all([
        fetch(`${apiBase}/api/douyin/radar`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        requestJson<ItemListResponse>("/api/items?limit=180&sort_by=hot_score").catch(() => null),
      ]);
      if (dyRes && Array.isArray(dyRes.items) && dyRes.items.length > 0) {
        douyinItems = dyRes.items;
        sourceMode = "edge_worker";
      }
      if (allRes && Array.isArray(allRes.items)) {
        crossPlatformItems = allRes.items;
        if (douyinItems.length === 0) {
          douyinItems = allRes.items.filter((i) => i.platform === "douyin");
          if (douyinItems.length > 0) sourceMode = "live_api";
        }
      }
    } catch {
      // fallback below
    }
  } else {
    try {
      const [dyRes, allRes] = await Promise.all([
        requestJson<ItemListResponse>("/api/items?platform=douyin&limit=100&sort_by=hot_score"),
        requestJson<ItemListResponse>("/api/items?limit=200&sort_by=hot_score"),
      ]);
      douyinItems = dyRes.items;
      crossPlatformItems = allRes.items;
      if (douyinItems.length > 0) sourceMode = "live_api";
    } catch {
      // static GitHub Pages fallback
    }
  }

  // 2. 静态托管兜底 & 云端 Apify 快照融合：
  // 即使命中了 edge_worker / live_api，也始终检查云端快照中的 Apify 深度数据（GitHub Actions 定时采集）并去重合并
  const needSnapFallback = crossPlatformItems.length === 0 || douyinItems.length === 0 || forceRefresh;
  const hasApifyInDouyin = douyinItems.some(
    (i) => String(i.metrics?.provider || "").toLowerCase() === "apify"
  );
  if (needSnapFallback || !hasApifyInDouyin) {
    const snap = await loadStaticSnapshot(forceRefresh).catch(() => null);
    if (snap) {
      if (forceRefresh && needSnapFallback) {
        const live = await collectLiveInBrowser(false).catch(() => null);
        if (live && live.items.length > 0) {
          mergeLiveItemsIntoSnapshot(snap, live.items, live.collectedAt, live.results);
        }
      }
      const allSnap = getAllSnapshotItems(snap).filter((i) => !i.source_id.startsWith("custom_feed_"));
      if (crossPlatformItems.length === 0) crossPlatformItems = allSnap;
      if (douyinItems.length === 0) {
        douyinItems = allSnap.filter((i) => i.platform === "douyin");
      } else if (!hasApifyInDouyin) {
        const cloudApify = allSnap.filter(
          (i) => i.platform === "douyin" && String(i.metrics?.provider || "").toLowerCase() === "apify"
        );
        if (cloudApify.length > 0) {
          const map = new Map<string, RawItem>();
          for (const item of [...cloudApify, ...douyinItems]) {
            if (!map.has(item.item_hash)) map.set(item.item_hash, item);
          }
          douyinItems = Array.from(map.values());
        }
      }
    }
  }

  // 3. 自动合并本地缓存的 Apify 抖音深度视频/BGM 数据（0 额外算力消耗）
  const cachedApify = loadCachedApifyDouyinItems();
  if (cachedApify.length > 0) {
    const map = new Map<string, RawItem>();
    for (const item of [...cachedApify, ...douyinItems]) {
      if (!map.has(item.item_hash)) map.set(item.item_hash, item);
    }
    douyinItems = Array.from(map.values());
  }

  return { douyinItems, crossPlatformItems, sourceMode };
}

const SKILL_BOARD_CACHE_KEY = "meridian_github_skills_cache_v1";

export async function fetchGithubSkills(forceLive = false): Promise<SkillBoardResponse> {
  const baseUrl = import.meta.env.BASE_URL || "/";
  const bust = forceLive ? `?ts=${Date.now()}` : "";

  // 1. Live Edge Worker refresh when explicitly requested
  if (forceLive) {
    const apiBase = getApiBase();
    if (apiBase) {
      try {
        const resp = await fetch(`${apiBase}/api/github/skills?refresh=1`, { cache: "no-store" });
        if (resp.ok) {
          const live = (await resp.json()) as SkillBoardResponse;
          if (Array.isArray(live.items) && live.items.length > 0) {
            try {
              localStorage.setItem(SKILL_BOARD_CACHE_KEY, JSON.stringify(live));
            } catch {
              // ignore quota
            }
            return live;
          }
        }
      } catch {
        // fall through to static snapshot
      }
    }
  }

  // 2. Primary instant channel: GitHub Actions static snapshot (skills.json)
  try {
    const resp = await fetch(`${baseUrl}api/v1/skills.json${bust}`, { cache: "no-store" });
    if (resp.ok) {
      const snap = (await resp.json()) as SkillBoardResponse;
      if (Array.isArray(snap.items) && snap.items.length > 0) {
        try {
          localStorage.setItem(SKILL_BOARD_CACHE_KEY, JSON.stringify(snap));
        } catch {
          // ignore quota
        }
        return snap;
      }
    }
  } catch {
    // fall through to live Worker / cache
  }

  // 3. Fallback: Edge Worker cached board
  const apiBase = getApiBase();
  if (apiBase) {
    try {
      const resp = await fetch(`${apiBase}/api/github/skills`, { cache: "no-store" });
      if (resp.ok) {
        const live = (await resp.json()) as SkillBoardResponse;
        if (Array.isArray(live.items) && live.items.length > 0) {
          return live;
        }
      }
    } catch {
      // fall through
    }
  }

  // 4. Local cache fallback
  try {
    const raw = localStorage.getItem(SKILL_BOARD_CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw) as SkillBoardResponse;
      if (Array.isArray(cached.items) && cached.items.length > 0) return cached;
    }
  } catch {
    // ignore
  }

  throw new Error("暂未获取到开源 Skill 摘星榜快照，请检查网络或稍后点击实时刷新");
}

export async function fetchGithubSkillReadme(fullName: string): Promise<string> {
  const apiBase = getApiBase();
  if (apiBase) {
    try {
      const resp = await fetch(
        `${apiBase}/api/github/readme?repo=${encodeURIComponent(fullName)}`,
        { cache: "force-cache" }
      );
      if (resp.ok) {
        const data = (await resp.json()) as { readme?: string };
        if (typeof data.readme === "string" && data.readme.trim()) {
          return data.readme;
        }
      }
    } catch {
      // fallback to raw GitHub readme
    }
  }
  try {
    const resp = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
      headers: { Accept: "application/vnd.github.raw+json" },
    });
    if (resp.ok) {
      return (await resp.text()).slice(0, 6000);
    }
  } catch {
    // ignore
  }
  return "";
}
