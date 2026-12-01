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
  SourceMeta,
  StatsResponse,
  TopicBrief,
  TopicBriefSummary,
  TopicCluster,
} from "../types/api";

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
}

export function isStaticSnapshotMode(): boolean {
  return usingStaticSnapshot;
}

async function loadStaticSnapshot(): Promise<StaticRadarSnapshot> {
  if (cachedSnapshot) return cachedSnapshot;
  const baseUrl = import.meta.env.BASE_URL || "/";
  const resp = await fetch(`${baseUrl}api/v1/radar.json`, { cache: "no-cache" });
  if (!resp.ok) {
    throw new Error(`静态快照加载失败 (HTTP ${resp.status})`);
  }
  cachedSnapshot = (await resp.json()) as StaticRadarSnapshot;
  usingStaticSnapshot = true;
  return cachedSnapshot;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBase();
  const resp = await fetch(`${base}${path}`, init);
  const contentType = resp.headers.get("content-type") || "";
  if (!resp.ok || !contentType.includes("application/json")) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 120) || resp.statusText}`);
  }
  usingStaticSnapshot = false;
  return (await resp.json()) as T;
}

export async function fetchHealth(): Promise<{ status: string; service: string; mode?: string }> {
  try {
    return await requestJson("/api/health");
  } catch {
    await loadStaticSnapshot();
    return { status: "ok", service: "whimsy-box-static-snapshot", mode: "static" };
  }
}

export async function fetchSources(): Promise<SourceMeta[]> {
  try {
    return await requestJson("/api/sources");
  } catch {
    const snap = await loadStaticSnapshot();
    return snap.sources;
  }
}

export async function fetchStats(): Promise<StatsResponse> {
  try {
    return await requestJson("/api/stats");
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

export async function fetchItems(params: ListItemsParams = {}): Promise<ItemListResponse> {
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
    return await requestJson(`/api/items${suffix}`);
  } catch {
    const snap = await loadStaticSnapshot();
    let list = [...snap.items.items];
    if (params.platform) list = list.filter((i) => i.platform === params.platform);
    if (params.category) list = list.filter((i) => i.category === params.category);
    if (params.source_id) list = list.filter((i) => i.source_id === params.source_id);
    if (params.sort_by === "fetched_at") {
      list.sort((a, b) => (b.fetched_at || "").localeCompare(a.fetched_at || ""));
    } else {
      list.sort((a, b) => b.hot_score - a.hot_score);
    }
    const offset = params.offset || 0;
    const limit = params.limit || 90;
    return { total: list.length, items: list.slice(offset, offset + limit) };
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
    return await requestJson(`/api/search?${qs.toString()}`);
  } catch {
    const snap = await loadStaticSnapshot();
    const tokens = params.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = snap.items.items.filter((i) => {
      const text = `${i.title} ${i.summary} ${i.category} ${i.platform}`.toLowerCase();
      return tokens.every((t) => text.includes(t));
    });
    if (params.platform) list = list.filter((i) => i.platform === params.platform);
    if (params.category) list = list.filter((i) => i.category === params.category);
    return { query: params.q, total: list.length, items: list.slice(0, params.limit || 50) };
  }
}

export async function triggerCollect(sourceId?: string): Promise<FetchResult[]> {
  const qs = sourceId ? `?source_id=${encodeURIComponent(sourceId)}` : "";
  return requestJson(`/api/collect/run${qs}`, { method: "POST" });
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
  return requestJson(`/api/clusters/rebuild?hours=${hours}`, { method: "POST" });
}

export async function fetchCustomFeeds(): Promise<CustomFeed[]> {
  try {
    return await requestJson("/api/feeds");
  } catch {
    return [];
  }
}

export async function addCustomFeed(payload: {
  name: string;
  platform: string;
  category: string;
  feed_url: string;
}): Promise<CustomFeed> {
  return requestJson("/api/feeds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function deleteCustomFeed(feedId: number): Promise<{ deleted: boolean }> {
  return requestJson(`/api/feeds/${feedId}`, { method: "DELETE" });
}

export async function collectCustomFeeds(): Promise<FetchResult[]> {
  return requestJson("/api/feeds/collect", { method: "POST" });
}

export async function liveFederatedSearch(
  query: string,
  limit = 40
): Promise<LiveSearchResponse> {
  return requestJson("/api/search/live", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit }),
  });
}

export async function fetchDeepNote(payload: {
  item_hash: string;
  url: string;
  platform: string;
  title: string;
}): Promise<DeepNote> {
  return requestJson("/api/deep/fetch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function generateDeepBrief(payload: {
  cluster_id?: number | null;
  item_hashes?: string[];
  custom_topic?: string;
  persona?: string;
  custom_instruction?: string;
  target_tools?: string[];
  content_formats?: string[];
  target_channels?: string[];
  comic_episodes?: number;
}): Promise<TopicBrief> {
  return requestJson("/api/think/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function fetchTopicBriefs(limit = 30): Promise<TopicBriefSummary[]> {
  try {
    return await requestJson(`/api/think/briefs?limit=${limit}`);
  } catch {
    return [];
  }
}

export async function fetchTopicBriefDetail(briefId: number): Promise<TopicBrief> {
  return requestJson(`/api/think/briefs/${briefId}`);
}

export async function deleteTopicBrief(briefId: number): Promise<{ deleted: boolean }> {
  return requestJson(`/api/think/briefs/${briefId}`, { method: "DELETE" });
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
  return requestJson("/api/ai/collect", { method: "POST" });
}
