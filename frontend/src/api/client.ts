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
  SearchResponse,
  SourceMeta,
  StatsResponse,
  TopicBrief,
  TopicBriefSummary,
} from "../types/api";

const API_BASE = import.meta.env.VITE_API_BASE || "";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, init);
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
  }
  return (await resp.json()) as T;
}

export async function fetchHealth(): Promise<{ status: string; service: string }> {
  return requestJson("/api/health");
}

export async function fetchSources(): Promise<SourceMeta[]> {
  return requestJson("/api/sources");
}

export async function fetchStats(): Promise<StatsResponse> {
  return requestJson("/api/stats");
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
  return requestJson(`/api/items${suffix}`);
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
  return requestJson(`/api/search?${qs.toString()}`);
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
  return requestJson(`/api/clusters${suffix}`);
}

export async function fetchClusterDetail(clusterId: number): Promise<ClusterDetail> {
  return requestJson(`/api/clusters/${clusterId}`);
}

export async function rebuildClusters(hours = 48): Promise<ClusterRebuildResponse> {
  return requestJson(`/api/clusters/rebuild?hours=${hours}`, { method: "POST" });
}

export async function fetchCustomFeeds(): Promise<CustomFeed[]> {
  return requestJson("/api/feeds");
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
  return requestJson(`/api/think/briefs?limit=${limit}`);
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
  return requestJson(`/api/ai/overview${suffix}`);
}

export async function collectAiSources(): Promise<FetchResult[]> {
  return requestJson("/api/ai/collect", { method: "POST" });
}
