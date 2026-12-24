export interface RawItem {
  id: number;
  item_hash: string;
  source_id: string;
  platform: string;
  category: string;
  title: string;
  summary: string;
  url: string;
  author: string;
  rank: number | null;
  hot_score: number;
  metrics: Record<string, unknown>;
  region?: string;
  sub_sector?: string;
  published_at: string | null;
  fetched_at: string;
}

export interface SourceMeta {
  source_id: string;
  name: string;
  platform: string;
  category: string;
  tier: string;
  description: string;
  last_status: string | null;
  last_fetched_at: string | null;
  last_count: number;
  last_error: string;
}

export interface FetchResult {
  source_id: string;
  platform: string;
  status: string;
  fetched_count: number;
  inserted_count: number;
  error_message: string;
  duration_ms: number;
}

export interface ItemListResponse {
  total: number;
  items: RawItem[];
}

export interface SearchResponse {
  query: string;
  total: number;
  items: RawItem[];
}

export interface StatsResponse {
  total_items: number;
  by_platform: Record<string, number>;
  by_category: Record<string, number>;
  last_fetched_at: string | null;
}

export interface SpreadHop {
  platform: string;
  first_seen_at: string;
  item_count: number;
  max_hot_score: number;
}

export interface ScoreBreakdown {
  resonance: number;
  velocity: number;
  emotion: number;
  blue_ocean: number;
  fit: number;
}

export interface GrowthScoreBreakdown {
  save: number;
  like: number;
  traffic: number;
  share: number;
  empathy: number;
  growth_total: number;
  composite_score: number;
}

export interface TopicCluster {
  id: number;
  cluster_key: string;
  title: string;
  category: string;
  first_platform: string;
  platforms: string[];
  spread_path: SpreadHop[];
  item_count: number;
  platform_count: number;
  first_seen_at: string;
  last_seen_at: string;
  age_hours: number;
  window_stage: string;
  scores: ScoreBreakdown;
  growth_scores?: GrowthScoreBreakdown;
  total_score: number;
  updated_at: string;
}

export interface ClusterDetail extends TopicCluster {
  items: RawItem[];
}

export interface ClusterListResponse {
  total: number;
  clusters: TopicCluster[];
}

export interface ClusterRebuildResponse {
  processed_items: number;
  cluster_count: number;
  golden_window_count: number;
}

export interface CustomFeed {
  id: number;
  name: string;
  platform: string;
  category: string;
  feed_url: string;
  tier: string;
  enabled: boolean;
  created_at: string;
}

export interface LiveProviderStatus {
  provider: string;
  status: string;
  count: number;
  error: string;
}

export interface LiveSearchResponse {
  query: string;
  local_count: number;
  live_fetched_count: number;
  live_inserted_count: number;
  providers: LiveProviderStatus[];
  items: RawItem[];
}

export interface DeepComment {
  author: string;
  text: string;
  likes: number;
}

export interface DeepNote {
  item_hash: string;
  platform: string;
  source_url: string;
  full_text: string;
  top_comments: DeepComment[];
  provider: string;
  status: string;
  note: string;
  fetched_at: string;
}

export interface FactCheckReport {
  confirmed_facts: string[];
  unverified_claims: string[];
  timeline: string[];
  source_links: string[];
  key_metrics?: Array<{ label: string; value: string; context?: string; source?: string }>;
  evidence_sufficiency?: "rich" | "partial" | "headline_only";
  research_provider?: string;
}

export interface EmotionInsightReport {
  dominant_emotions: string[];
  audience_pain_points: string[];
  debate_axes: string[];
  golden_quotes: string[];
}

export interface ContrarianAngle {
  angle_title: string;
  thesis: string;
  target_audience: string;
}

export interface DeepLogicReport {
  core_essence: string;
  underlying_drivers: string[];
  contrarian_angles: ContrarianAngle[];
}

export interface OutlineSection {
  heading: string;
  key_points: string[];
}

export interface WeChatMPPack {
  title_candidates: string[];
  core_thesis: string;
  outline: OutlineSection[];
  evidence_cards: string[];
  cover_prompt: string;
}

export interface StoryboardSegment {
  time_range: string;
  visual_cue: string;
  voiceover: string;
  subtitle_highlight: string;
  beat_type?: string;
  fact_anchor?: string;
  data_overlay?: string;
}

export interface WeChatVideoPack {
  hook_3s: string;
  duration_target: string;
  storyboard: StoryboardSegment[];
  pinned_comment_cta: string;
  share_trigger: string;
}

export interface WeChatStickerItem {
  index: number;
  emotion: string;
  caption_text: string;
  visual_prompt: string;
  spec: string;
}

export interface WeChatStickerPack {
  pack_theme: string;
  post_title?: string;
  title_candidates?: string[];
  post_caption?: string;
  hashtags?: string[];
  art_style: string;
  brand_mark: string;
  stickers: WeChatStickerItem[];
}

export interface ComicPanel {
  panel_no: number;
  shot_type: string;
  visual_prompt: string;
  dialogue: string;
  narration: string;
}

export interface ComicEpisode {
  episode_no: number;
  episode_title: string;
  hook: string;
  panels: ComicPanel[];
  cliffhanger: string;
}

export interface ComicSeriesPack {
  series_title: string;
  is_series: boolean;
  art_style: string;
  character_sheet: string;
  episodes: ComicEpisode[];
}

export interface ChannelAdaptation {
  channel: string;
  format_spec: string;
  title_or_hook: string;
  body_outline: string;
  hashtags: string[];
  posting_tip: string;
}

export interface DeepThinkResult {
  fact_check: FactCheckReport;
  emotion_insight: EmotionInsightReport;
  deep_logic: DeepLogicReport;
  wechat_mp: WeChatMPPack;
  wechat_video: WeChatVideoPack;
  wechat_stickers?: WeChatStickerPack | null;
  comic_series?: ComicSeriesPack | null;
  channel_matrix?: ChannelAdaptation[];
}

export interface TopicBrief {
  id: number;
  topic_title: string;
  cluster_id: number | null;
  item_hashes: string[];
  persona: string;
  custom_instruction: string;
  engine_mode: string;
  model_used: string;
  result: DeepThinkResult;
  markdown_output: string;
  created_at: string;
}

export interface TopicBriefSummary {
  id: number;
  topic_title: string;
  cluster_id: number | null;
  engine_mode: string;
  model_used: string;
  created_at: string;
}

export interface AiOverviewResponse {
  total_ai_items: number;
  by_region: Record<string, number>;
  by_sub_sector: Record<string, number>;
  by_platform: Record<string, number>;
  us_items: RawItem[];
  cn_items: RawItem[];
  global_items: RawItem[];
  embodied_items: RawItem[];
  ai_sources: SourceMeta[];
}

export type SkillBoardMode = "global" | "rising";
export type SkillRegionFilter = "ALL" | "CN" | "GLOBAL";
export type SkillSpecialTrackId =
  | "ui_design"
  | "video_motion"
  | "image_gen"
  | "video_gen"
  | "data_scraping";
export type SkillTrackId = "all" | SkillSpecialTrackId;

export interface GitHubSkillItem {
  full_name: string;
  name: string;
  owner_login: string;
  owner_avatar: string;
  html_url: string;
  homepage: string;
  description: string;
  language: string;
  license: string;
  topics: string[];
  stars: number;
  forks: number;
  open_issues: number;
  created_at: string | null;
  pushed_at: string | null;
  age_days: number;
  region: "CN" | "GLOBAL";
  region_reason: string;
  skill_kind: string;
  special_tracks?: SkillSpecialTrackId[];
  source_tags: string[];
  stars_7d_delta: number | null;
  stars_7d_pct: number | null;
  delta_source: "snapshot_7d" | "trending_weekly" | "snapshot_short" | "new_repo_velocity" | "none";
  delta_note: string;
  global_score: number;
}

export interface SkillBoardResponse {
  schema: string;
  brand: string;
  generated_at: string;
  data_source: string;
  scope: string;
  history_days_count: number;
  weekly_delta_mode: string;
  cached?: boolean;
  counts: {
    total: number;
    cn: number;
    global: number;
    with_weekly_delta: number;
    by_track?: Record<string, number>;
  };
  items: GitHubSkillItem[];
}

export interface SkillAiInsight {
  fullName: string;
  generatedAt: string;
  modelUsed: string;
  mainPurpose: string;
  applicationScopes: string[];
  targetUsers: string;
  workflowIdeas: string[];
  devAdvice: string;
  riskNote: string;
  articleAngle: string;
  stickerAngle: string;
  videoAngle: string;
  brandTrack: "A" | "B";
  basedOnReadme: boolean;
}
