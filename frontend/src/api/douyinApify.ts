import type { RawItem } from "../types/api";

export interface ApifyDouyinConfig {
  token: string;
  videoActor: string;
  musicActor: string;
}

const APIFY_DOUYIN_CFG_KEY = "meridian_apify_douyin_cfg_v1";
const APIFY_DOUYIN_CACHE_KEY = "meridian_apify_douyin_cache_v1";

export function getApifyDouyinConfig(): ApifyDouyinConfig {
  try {
    const raw = localStorage.getItem(APIFY_DOUYIN_CFG_KEY);
    if (!raw) return { token: "", videoActor: "", musicActor: "" };
    const parsed = JSON.parse(raw) as Partial<ApifyDouyinConfig>;
    return {
      token: String(parsed.token || "").trim(),
      videoActor: String(parsed.videoActor || "").trim(),
      musicActor: String(parsed.musicActor || "").trim(),
    };
  } catch {
    return { token: "", videoActor: "", musicActor: "" };
  }
}

export function setApifyDouyinConfig(cfg: ApifyDouyinConfig): void {
  try {
    localStorage.setItem(
      APIFY_DOUYIN_CFG_KEY,
      JSON.stringify({
        token: cfg.token.trim(),
        videoActor: cfg.videoActor.trim(),
        musicActor: cfg.musicActor.trim(),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadCachedApifyDouyinItems(): RawItem[] {
  try {
    const raw = localStorage.getItem(APIFY_DOUYIN_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items?: RawItem[] };
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

function saveCachedApifyDouyinItems(items: RawItem[]): void {
  try {
    localStorage.setItem(
      APIFY_DOUYIN_CACHE_KEY,
      JSON.stringify({ saved_at: new Date().toISOString(), items: items.slice(0, 80) })
    );
  } catch {
    // ignore
  }
}

function normalizeApifyDouyinRows(
  rows: Record<string, unknown>[],
  kind: "hot_video" | "hot_music",
  nowIso: string
): RawItem[] {
  const isMusic = kind === "hot_music";
  return rows
    .slice(0, 35)
    .map((r, idx) => {
      const titleRaw = isMusic
        ? String(r.title || r.musicTitle || r.soundName || r.name || "").trim()
        : String(r.desc || r.title || r.text || r.videoTitle || r.word || "").trim();
      if (!titleRaw) return null;
      const authorObj = r.author as Record<string, unknown> | string | undefined;
      const author = String(
        typeof authorObj === "object" && authorObj
          ? authorObj.nickname || authorObj.name || authorObj.uniqueId || ""
          : r.authorName || r.artist || r.author || ""
      ).trim();
      const statsObj = (r.statistics || r.stats || {}) as Record<string, unknown>;
      const digg = Number(statsObj.digg_count || statsObj.diggCount || r.diggCount || r.likes || r.likeCount || 0);
      const userCount = Number(
        r.user_count || r.useCount || r.usageCount || r.hot_value || r.hotValue || digg || 0
      );
      const url = String(
        r.url ||
          r.webVideoUrl ||
          r.shareUrl ||
          r.playUrl ||
          `https://www.douyin.com/search/${encodeURIComponent(titleRaw.slice(0, 40))}`
      ).trim();
      return {
        id: (isMusic ? 75000 : 65000) + idx,
        item_hash: `apify_${kind}_${idx}_${titleRaw.slice(0, 24).replace(/\s+/g, "")}`,
        source_id: isMusic ? "hot_douyin_music" : "hot_douyin_aweme",
        platform: "douyin",
        category: "短视频热榜",
        title: isMusic ? `🎵 ${titleRaw}${author ? ` - ${author}` : ""}` : titleRaw.slice(0, 120),
        summary: isMusic
          ? `Apify 抖音起量 BGM · 使用量 ${userCount}`
          : `Apify 抖音爆款视频 · 热度 ${userCount}${digg ? ` · 点赞 ${digg}` : ""}`,
        url,
        author,
        rank: idx + 1,
        hot_score: Math.max(52, Number((98 - idx * 1.3).toFixed(2))),
        metrics: {
          hot_value: userCount,
          digg_count: digg,
          user_count: userCount,
          dimension: kind,
          provider: "apify",
        },
        region: "CN",
        sub_sector: "",
        published_at: nowIso,
        fetched_at: nowIso,
      } as RawItem;
    })
    .filter((x): x is RawItem => Boolean(x));
}

export async function syncApifyDouyinDataWithBase(
  apiBase: string,
  mode: "last" | "sync" = "last",
  overrideCfg?: ApifyDouyinConfig
): Promise<{ items: RawItem[]; via: "edge_worker" | "direct_byok"; message: string }> {
  const cfg = overrideCfg || getApifyDouyinConfig();
  const nowIso = new Date().toISOString();

  if (apiBase && !cfg.token) {
    const qs = new URLSearchParams({ mode });
    if (cfg.videoActor) qs.set("video_actor", cfg.videoActor);
    if (cfg.musicActor) qs.set("music_actor", cfg.musicActor);
    const resp = await fetch(`${apiBase}/api/douyin/apify?${qs.toString()}`);
    if (!resp.ok) {
      throw new Error(`代理接口返回 HTTP ${resp.status}（请确认 Worker 已配置 APIFY_TOKEN Secret）`);
    }
    const data = (await resp.json()) as { items?: RawItem[]; error?: string };
    if (data.error) throw new Error(data.error);
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length > 0) saveCachedApifyDouyinItems(items);
    return {
      items,
      via: "edge_worker",
      message: `已通过边缘代理拉取 ${items.length} 条 Apify 抖音数据（${mode === "last" ? "缓存复用 · 0算力" : "实时采集"}）。`,
    };
  }

  if (!cfg.token) {
    throw new Error("请先填入 Apify API Token（或部署 Cloudflare Worker 并配置 APIFY_TOKEN Secret）。");
  }
  if (!cfg.videoActor && !cfg.musicActor) {
    throw new Error("请至少填写一个抖音视频或热门音乐的 Apify Actor ID。");
  }

  const fetchOneActor = async (actorId: string, kind: "hot_video" | "hot_music"): Promise<RawItem[]> => {
    const normId = actorId.trim().replace(/\//g, "~");
    const endpoint =
      mode === "last"
        ? `https://api.apify.com/v2/acts/${normId}/runs/last/dataset/items?token=${encodeURIComponent(cfg.token)}&limit=35&clean=true`
        : `https://api.apify.com/v2/acts/${normId}/run-sync-get-dataset-items?token=${encodeURIComponent(cfg.token)}&limit=35&clean=true`;
    const resp = await fetch(
      endpoint,
      mode === "sync"
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }
        : undefined
    );
    if (!resp.ok) {
      throw new Error(
        `Apify (${actorId}) HTTP ${resp.status}${resp.status === 404 && mode === "last" ? "（该 Actor 尚未运行过，请先点一次「触发实时采集」）" : ""}`
      );
    }
    const rows = (await resp.json()) as unknown;
    return Array.isArray(rows) ? normalizeApifyDouyinRows(rows as Record<string, unknown>[], kind, nowIso) : [];
  };

  const tasks: Promise<RawItem[]>[] = [];
  if (cfg.videoActor) tasks.push(fetchOneActor(cfg.videoActor, "hot_video"));
  if (cfg.musicActor) tasks.push(fetchOneActor(cfg.musicActor, "hot_music"));

  const settled = await Promise.all(tasks);
  const items = settled.flat();
  if (items.length > 0) saveCachedApifyDouyinItems(items);
  return {
    items,
    via: "direct_byok",
    message: `已从 Apify 拉取 ${items.length} 条抖音深度数据（${mode === "last" ? "读取最近缓存 · 0算力" : "实时触发运行"}）并写入本地缓存。`,
  };
}
