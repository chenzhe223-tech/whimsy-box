import type {
  GitHubSkillItem,
  RawItem,
  SkillAiInsight,
  SkillBoardMode,
  SkillRegionFilter,
  SkillSpecialTrackId,
  SkillTrackId,
} from "../types/api";
import type { StudioSeed } from "../components/StudioView";
import { callUnifiedLlmJson, isLlmConfigured } from "./llmClient";

const AI_INSIGHT_CACHE_KEY = "meridian_skill_ai_insights_v1";

export interface SkillTrackMeta {
  id: SkillSpecialTrackId;
  label: string;
  shortLabel: string;
  color: string;
  desc: string;
  keywords: string[];
}

export const SKILL_SPECIAL_TRACKS: SkillTrackMeta[] = [
  {
    id: "ui_design",
    label: "UI 设计",
    shortLabel: "UI 设计",
    color: "#2563eb",
    desc: "设计系统、UI 组件库、Figma 联动、前端视觉生成与 Aesthetic Skill",
    keywords: [
      "ui", "ux", "figma", "design-system", "design system", "shadcn", "tailwind",
      "component", "wireframe", "storyboard", "prototype", "landing page", "stitch",
      "theme", "design", "前端", "界面", "组件", "设计系统", "设计",
    ],
  },
  {
    id: "video_motion",
    label: "视频动效",
    shortLabel: "视频动效",
    color: "#7c3aed",
    desc: "Remotion / Manim / FFmpeg / 动效编排、自动字幕与代码化视频工程",
    keywords: [
      "remotion", "manim", "motion", "animation", "keyframe", "after effects",
      "lottie", "gsap", "three.js", "webgl", "shader", "subtitle", "caption",
      "ffmpeg", "capcut", "jianying", "video-edit", "video edit", "timeline",
      "transition", "kinetic", "动效", "动画", "剪辑", "字幕", "转场", "片头",
    ],
  },
  {
    id: "image_gen",
    label: "生图",
    shortLabel: "生图",
    color: "#e11d48",
    desc: "ComfyUI / Flux / 文生图工作流、海报排版、漫画分镜与视觉素材生成",
    keywords: [
      "comfyui", "stable-diffusion", "stable diffusion", "flux", "midjourney",
      "sdxl", "lora", "controlnet", "text-to-image", "image-gen", "image generation",
      "imagen", "diffusion", "inpainting", "upscal", "poster", "infographic",
      "comic", "manga", "sticker", "生图", "文生图", "出图", "绘画", "海报", "漫画", "图像生成",
    ],
  },
  {
    id: "video_gen",
    label: "生视频",
    shortLabel: "生视频",
    color: "#d97706",
    desc: "文生视频 / 图生视频大模型、数字人口播、镜头控制与生成式影像管线",
    keywords: [
      "text-to-video", "image-to-video", "video-gen", "video generation", "sora",
      "kling", "veo", "runway", "wan2", "hunyuanvideo", "cogvideo", "mochi",
      "seedance", "hailuo", "ltx-video", "animatediff", "lip-sync", "lipsync",
      "digital human", "talking-head", "文生视频", "图生视频", "视频生成", "数字人", "口播", "可灵", "混元视频",
    ],
  },
  {
    id: "data_scraping",
    label: "信息抓取",
    shortLabel: "信息抓取",
    color: "#059669",
    desc: "AI 浏览器操控、网页转 Markdown、RSS 聚合、跨平台热榜采集与研究抓取",
    keywords: [
      "crawl", "scrape", "scraping", "scraper", "crawler", "spider", "firecrawl",
      "crawl4ai", "playwright", "puppeteer", "selenium", "headless", "rss", "feed",
      "extractor", "markdownify", "browser-use", "web-search", "deep-research",
      "fetch", "monitor", "抓取", "爬虫", "采集", "情报", "监控", "订阅",
    ],
  },
];

export const SKILL_TRACK_META_MAP: Record<SkillSpecialTrackId, SkillTrackMeta> = Object.fromEntries(
  SKILL_SPECIAL_TRACKS.map((t) => [t.id, t])
) as Record<SkillSpecialTrackId, SkillTrackMeta>;

export function getSkillTracks(item: GitHubSkillItem): SkillSpecialTrackId[] {
  const result = new Set<SkillSpecialTrackId>();
  if (Array.isArray(item.special_tracks)) {
    for (const tid of item.special_tracks) {
      if (tid in SKILL_TRACK_META_MAP) result.add(tid);
    }
  }
  const text = `${item.name} ${item.description} ${item.topics.join(" ")}`.toLowerCase();
  const sourceTags = item.source_tags || [];
  for (const track of SKILL_SPECIAL_TRACKS) {
    if (result.has(track.id)) continue;
    if (sourceTags.includes(`track_${track.id}`)) {
      result.add(track.id);
      continue;
    }
    for (const w of track.keywords) {
      if (w.length <= 2) {
        if (new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`).test(text)) {
          result.add(track.id);
          break;
        }
      } else if (text.includes(w)) {
        result.add(track.id);
        break;
      }
    }
  }
  return Array.from(result);
}

export interface SkillHeuristicAnalysis {
  mainPurpose: string;
  applicationScopes: string[];
  targetUsers: string;
  devAdvice: string;
  riskNote: string;
  contentHook: string;
  materialAngles: {
    article: string;
    sticker: string;
    video: string;
  };
  activityLabel: "极高活跃" | "近期维护" | "平稳" | "长期未更新";
  activityTone: "emerald" | "blue" | "amber" | "muted";
}

export function loadCachedSkillInsights(): Record<string, SkillAiInsight> {
  try {
    const raw = localStorage.getItem(AI_INSIGHT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, SkillAiInsight>) : {};
  } catch {
    return {};
  }
}

export function saveCachedSkillInsight(fullName: string, insight: SkillAiInsight): Record<string, SkillAiInsight> {
  const prev = loadCachedSkillInsights();
  const next: Record<string, SkillAiInsight> = {
    ...prev,
    [fullName.toLowerCase()]: insight,
  };
  try {
    localStorage.setItem(AI_INSIGHT_CACHE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function formatStarCount(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, "")}k`;
  return String(n);
}

export function getDeltaSourceLabel(item: GitHubSkillItem): { label: string; badgeClass: string } {
  switch (item.delta_source) {
    case "snapshot_7d":
      return { label: "真实Δ7d", badgeClass: "skill-delta-real" };
    case "trending_weekly":
      return { label: "Trending周实抓", badgeClass: "skill-delta-trending" };
    case "snapshot_short":
      return { label: "短期差分", badgeClass: "skill-delta-short" };
    case "new_repo_velocity":
      return { label: "新建估算", badgeClass: "skill-delta-est" };
    default:
      return { label: "积累基线中", badgeClass: "skill-delta-none" };
  }
}

export function computeActivityMeta(pushedAt: string | null): {
  label: SkillHeuristicAnalysis["activityLabel"];
  tone: SkillHeuristicAnalysis["activityTone"];
  days: number;
} {
  if (!pushedAt) return { label: "平稳", tone: "muted", days: 999 };
  const ms = Date.parse(pushedAt);
  if (!Number.isFinite(ms)) return { label: "平稳", tone: "muted", days: 999 };
  const days = Math.max(0, (Date.now() - ms) / 86400000);
  if (days <= 7) return { label: "极高活跃", tone: "emerald", days };
  if (days <= 30) return { label: "近期维护", tone: "blue", days };
  if (days <= 90) return { label: "平稳", tone: "amber", days };
  return { label: "长期未更新", tone: "muted", days };
}

export function analyzeSkillHeuristic(item: GitHubSkillItem): SkillHeuristicAnalysis {
  const blob = `${item.name} ${item.description} ${item.topics.join(" ")}`.toLowerCase();
  const act = computeActivityMeta(item.pushed_at);

  const scopes: string[] = [];
  if (item.skill_kind === "MCP 工具" || blob.includes("mcp")) scopes.push("MCP 生态接入");
  if (blob.includes("claude") || blob.includes("codex") || blob.includes("cursor") || blob.includes("windsurf")) {
    scopes.push("AI 编程助手");
  }
  if (blob.includes("skill") || blob.includes("plugin")) scopes.push("可复用 Skill 模块");
  if (blob.includes("workflow") || blob.includes("automation") || blob.includes("n8n") || blob.includes("工作流")) {
    scopes.push("自动化工作流");
  }
  if (blob.includes("rag") || blob.includes("memory") || blob.includes("search") || blob.includes("knowledge") || blob.includes("知识库")) {
    scopes.push("检索与记忆增强");
  }
  if (blob.includes("browser") || blob.includes("scrape") || blob.includes("crawl") || blob.includes("crawler")) {
    scopes.push("网页抓取与操控");
  }
  if (blob.includes("video") || blob.includes("image") || blob.includes("design") || blob.includes("ui") || blob.includes("figma")) {
    scopes.push("视觉与多模态创作");
  }
  if (blob.includes("best-practice") || blob.includes("awesome") || blob.includes("guide") || blob.includes("prompt")) {
    scopes.push("方法论与实践模板");
  }
  if (scopes.length === 0) scopes.push(item.skill_kind || "通用 AI 工具");

  const mainPurpose = item.description
    ? item.description.slice(0, 120)
    : `面向 ${scopes[0]} 的 ${item.language} 开源项目`;

  let targetUsers = "AI 开发者、个人效率玩家与工作流搭建者";
  if (scopes.includes("AI 编程助手")) {
    targetUsers = "使用 Claude Code / Codex / Cursor 的开发者与独立创作者";
  } else if (scopes.includes("自动化工作流")) {
    targetUsers = "内容运营、独立开发者及需要批处理提效的团队";
  } else if (scopes.includes("MCP 生态接入")) {
    targetUsers = "需要给大模型挂载外部工具与私有数据的 Agent 工程师";
  } else if (scopes.includes("方法论与实践模板")) {
    targetUsers = "希望系统入门 AI 工程化与提示词规范的学习者";
  }

  const forkRatio = item.stars > 0 ? item.forks / item.stars : 0;
  const licenseKnown = !["未标注", "NOASSERTION", "NONE", ""].includes(item.license);
  const permissive = /^(MIT|Apache-2\.0|BSD|ISC|Unlicense)/i.test(item.license);

  const adviceParts: string[] = [];
  if (item.skill_kind === "MCP 工具") {
    adviceParts.push("可封装为标准 MCP 工具节点接入 Antigravity / Claude 桌面工作流");
  } else if (item.skill_kind === "Agent Skill" || item.skill_kind === "编程智能体插件") {
    adviceParts.push("可借鉴其 SKILL.md 触发规则与上下文压缩模式，沉淀为自有 Skill 包");
  } else if (item.skill_kind === "自动化工作流") {
    adviceParts.push("适合拆解核心编排节点，接入本地采集/内容分发流水线");
  } else {
    adviceParts.push("建议先跑通最小示例评估依赖成本，再决定直接集成还是抽离核心模块");
  }

  if (forkRatio >= 0.14) {
    adviceParts.push("Fork/Star 比偏高，社区二创活跃，适合参考 forks 中的本土化改进");
  }
  if (permissive) {
    adviceParts.push(`协议 ${item.license} 友好，可安心用于自有工具二开`);
  }

  let riskNote = "建议安装前核查仓库权限范围与依赖体积";
  if (!licenseKnown) {
    riskNote = "未明确标注开源协议，商用或二次分发前需核实授权";
  } else if (/GPL|AGPL/i.test(item.license)) {
    riskNote = `协议为 ${item.license}（传染性开源），闭源集成需注意合规`;
  } else if (act.days > 90) {
    riskNote = "近 90 天无代码推送，集成前建议排查依赖兼容性与 Issues 状态";
  }

  const deltaText =
    item.stars_7d_delta !== null
      ? `本周 +${formatStarCount(item.stars_7d_delta)} Star`
      : `累计 ${formatStarCount(item.stars)} Star`;

  const contentHook = `${item.region === "CN" ? "国产" : "全球"} ${item.skill_kind}「${item.name}」${deltaText}，解决什么痛点？`;

  return {
    mainPurpose,
    applicationScopes: scopes.slice(0, 4),
    targetUsers,
    devAdvice: adviceParts.join("；"),
    riskNote,
    contentHook,
    materialAngles: {
      article: `深度实测拆解：${item.name}（${deltaText}）为何走红？核心能力、上手路径与避坑清单`,
      sticker: `3:4 小绿书速览：1 张看懂 ${item.name} 的核心用法、适用人群与开源协议`,
      video: `45~60s 竖屏演示：痛点开场 → 展示 ${item.name} 关键效果 → 对比同类与开发建议`,
    },
    activityLabel: act.label,
    activityTone: act.tone,
  };
}

export function sortAndFilterSkills(
  items: GitHubSkillItem[],
  opts: {
    boardMode: SkillBoardMode;
    region: SkillRegionFilter;
    track?: SkillTrackId;
    kind: string;
    language: string;
    keyword: string;
  }
): GitHubSkillItem[] {
  const kw = opts.keyword.trim().toLowerCase();
  const trackFilter = opts.track && opts.track !== "all" ? opts.track : null;
  const filtered = items.filter((it) => {
    if (trackFilter && !getSkillTracks(it).includes(trackFilter)) return false;
    if (opts.region !== "ALL" && it.region !== opts.region) return false;
    if (opts.kind && it.skill_kind !== opts.kind) return false;
    if (opts.language && it.language !== opts.language) return false;
    if (kw) {
      const hay = `${it.full_name} ${it.name} ${it.description} ${it.topics.join(" ")} ${it.skill_kind} ${it.language}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  if (opts.boardMode === "rising") {
    return filtered.sort((a, b) => {
      const hasA = a.stars_7d_delta !== null ? 1 : 0;
      const hasB = b.stars_7d_delta !== null ? 1 : 0;
      if (hasA !== hasB) return hasB - hasA;
      const dA = a.stars_7d_delta ?? -1;
      const dB = b.stars_7d_delta ?? -1;
      if (dA !== dB) return dB - dA;
      return b.stars - a.stars;
    });
  }

  return filtered.sort((a, b) => b.stars - a.stars || b.global_score - a.global_score);
}

export function skillToRawItem(item: GitHubSkillItem, aiInsight?: SkillAiInsight | null): RawItem {
  const h = analyzeSkillHeuristic(item);
  const deltaInfo =
    item.stars_7d_delta !== null
      ? `周增 +${item.stars_7d_delta}（${item.delta_note}）`
      : item.delta_note;
  const summaryLines = [
    `【${item.region === "CN" ? "中国开源" : "全球开源"} · ${item.skill_kind}】★ ${item.stars} | Forks ${item.forks} | ${deltaInfo}`,
    `主要作用：${aiInsight?.mainPurpose || h.mainPurpose}`,
    `应用范围：${(aiInsight?.applicationScopes || h.applicationScopes).join("、")}`,
    `开发建议：${aiInsight?.devAdvice || h.devAdvice}`,
    `风险提示：${aiInsight?.riskNote || h.riskNote}`,
    `协议：${item.license} | 语言：${item.language} | 仓库：${item.html_url}`,
  ];
  return {
    id: Math.abs(hashString(item.full_name)),
    item_hash: `gh_skill_${hashString(item.full_name).toString(16)}`,
    source_id: "github_skill_radar",
    platform: "github",
    category: "AI与具身智能",
    title: `${item.full_name}（★${formatStarCount(item.stars)}${item.stars_7d_delta ? ` / 周+${formatStarCount(item.stars_7d_delta)}` : ""}）`,
    summary: summaryLines.join("\n"),
    url: item.html_url,
    author: item.owner_login,
    rank: null,
    hot_score: Math.min(99.9, item.global_score),
    metrics: {
      stars: item.stars,
      forks: item.forks,
      stars_7d_delta: item.stars_7d_delta,
      delta_source: item.delta_source,
      region: item.region,
      skill_kind: item.skill_kind,
      license: item.license,
      language: item.language,
    },
    region: item.region,
    sub_sector: item.skill_kind,
    published_at: item.pushed_at || item.created_at,
    fetched_at: new Date().toISOString(),
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildSkillStudioSeed(
  item: GitHubSkillItem,
  targetFormat: "article" | "sticker" | "video",
  aiInsight?: SkillAiInsight | null
): StudioSeed {
  const h = analyzeSkillHeuristic(item);
  const formatMap = {
    article: {
      formats: ["微信公众号文章"],
      channels: ["微信"],
      title: `开源 Skill 拆解：${item.name}`,
    },
    sticker: {
      formats: ["微信贴图/小绿书"],
      channels: ["微信", "小红书"],
      title: `${item.name} 开源速览`,
    },
    video: {
      formats: ["短视频分镜脚本"],
      channels: ["微信", "抖音", "小红书"],
      title: `${item.name} 实测短视频`,
    },
  }[targetFormat];

  const factLines = [
    `仓库：${item.full_name}（${item.html_url}）`,
    `归属：${item.region === "CN" ? "中国开源（启发式识别）" : "全球开源"} | 类型：${item.skill_kind}`,
    `真实数据：★ ${item.stars} Stars / ${item.forks} Forks / ${item.open_issues} Open Issues / 语言 ${item.language} / 协议 ${item.license}`,
    item.stars_7d_delta !== null
      ? `本周增速：+${item.stars_7d_delta} Stars${item.stars_7d_pct ? `（+${item.stars_7d_pct}%）` : ""}，数据口径：${item.delta_note}`
      : `本周增速：${item.delta_note}`,
    `简介原文：${item.description || "无"}`,
    `主要作用：${aiInsight?.mainPurpose || h.mainPurpose}`,
    `应用范围：${(aiInsight?.applicationScopes || h.applicationScopes).join("、")}（适用人群：${aiInsight?.targetUsers || h.targetUsers}）`,
    `开发建议：${aiInsight?.devAdvice || h.devAdvice}`,
    `避坑提示：${aiInsight?.riskNote || h.riskNote}`,
  ];
  if (aiInsight) {
    factLines.push(`AI 推荐标题：${aiInsight.articleAngle}`);
    factLines.push(`贴图切口：${aiInsight.stickerAngle}`);
    factLines.push(`视频切口：${aiInsight.videoAngle}`);
  }

  return {
    topicTitle: formatMap.title,
    presetFormats: formatMap.formats,
    presetChannels: formatMap.channels,
    presetCustomInstruction:
      `请按 DAVYLAB 方案 A（Archival Monograph Lab V3.0）科技工具/开源实践口径创作；严格区分真实仓库数据与主观判断，严禁编造功能、跑分或 Star 数；微信小绿书封面及发布标题均须 ≤20 字符。\n\n【真实素材档案】\n${factLines.join("\n")}`,
  };
}

export async function generateSkillAiInsight(
  item: GitHubSkillItem,
  readmeExcerpt = ""
): Promise<SkillAiInsight> {
  if (!isLlmConfigured()) {
    throw new Error("请先在右上角「AI 模型配置」中填入 API Key 后再使用 AI 深度拆解");
  }

  const systemPrompt = `你是 DAVYLAB（方案 A：Archival Monograph Lab V3.0）首席开源技术编辑与工具架构师。
请基于提供的真实 GitHub 仓库元数据与 README 摘录，做严谨、实用的中文结构化拆解。
原则：
1. 严格区分事实与观点，不得虚构 README 中未提及的功能、性能数据或支持平台；
2. 聚焦「主要作用 / 应用范围 / 开发建议 / 风险提示」以及「可落地的文章、3:4 小绿书贴图、短视频切口」；
3. 小绿书相关标题或切口控制精炼（≤20 字优先）；
4. 仅返回合法 JSON 对象。`;

  const userPrompt = `请分析以下 GitHub 开源 Skill / 项目：
- 仓库：${item.full_name}
- 地区识别：${item.region}（${item.region_reason}）
- 类型：${item.skill_kind}
- 语言：${item.language} | 协议：${item.license}
- 指标：Stars=${item.stars} | Forks=${item.forks} | OpenIssues=${item.open_issues} | 最近推送=${item.pushed_at || "未知"}
- 周增数据：${item.stars_7d_delta !== null ? `+${item.stars_7d_delta}（${item.delta_note}）` : item.delta_note}
- Topics：${item.topics.join(", ") || "无"}
- 简介：${item.description || "无"}
- README 摘录（最多 4000 字）：
${readmeExcerpt.slice(0, 4000) || "（未获取到 README，请仅依据简介、Topics 与真实元数据保守判断并说明信息有限）"}

请严格按以下 JSON 结构输出：
{
  "mainPurpose": "一句话说清核心能力与解决的痛点",
  "applicationScopes": ["标签1", "标签2", "标签3"],
  "targetUsers": "最适合哪类人/团队使用",
  "workflowIdeas": ["具体落地场景/工作流1", "具体落地场景/工作流2"],
  "devAdvice": "直接接入、二开封装或架构借鉴的实用建议",
  "riskNote": "协议、依赖、维护活跃度或安全权限方面的真实注意事项",
  "articleAngle": "适合公众号深度长文的标题/选题角度（含真实钩子，禁标题党）",
  "stickerAngle": "适合微信小绿书 3:4 贴图的精炼切口（≤20 字）",
  "videoAngle": "适合 45-60s 短视频的画面与演示主线",
  "brandTrack": "A"
}`;

  const { data, meta } = await callUnifiedLlmJson<Record<string, unknown>>({
    tier: "fast",
    systemPrompt,
    userPrompt,
    temperature: 0.35,
    maxTokens: 1600,
  });

  const asStr = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.trim() : fb);
  const asArr = (v: unknown, fb: string[]) =>
    Array.isArray(v)
      ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 5)
      : fb;

  const h = analyzeSkillHeuristic(item);
  return {
    fullName: item.full_name,
    generatedAt: new Date().toISOString(),
    modelUsed: `${meta.providerUsed}/${meta.modelUsed}`,
    mainPurpose: asStr(data.mainPurpose, h.mainPurpose),
    applicationScopes: asArr(data.applicationScopes, h.applicationScopes),
    targetUsers: asStr(data.targetUsers, h.targetUsers),
    workflowIdeas: asArr(data.workflowIdeas, []),
    devAdvice: asStr(data.devAdvice, h.devAdvice),
    riskNote: asStr(data.riskNote, h.riskNote),
    articleAngle: asStr(data.articleAngle, h.materialAngles.article),
    stickerAngle: asStr(data.stickerAngle, h.materialAngles.sticker),
    videoAngle: asStr(data.videoAngle, h.materialAngles.video),
    brandTrack: data.brandTrack === "B" ? "B" : "A",
    basedOnReadme: readmeExcerpt.trim().length > 40,
  };
}

export function buildSkillsBoardMarkdown(items: GitHubSkillItem[], title: string): string {
  const lines = [
    `# ${title}`,
    "",
    `> 导出时间：${new Date().toLocaleString("zh-CN")} · By DAVYLAB（方案 A）`,
    "",
    "| # | 仓库 | 地区 | 类型 | Stars | 周增 | 语言 | 协议 |",
    "|---|---|---|---|---:|---:|---|---|",
    ...items.map((it, idx) => {
      const delta = it.stars_7d_delta !== null ? `+${it.stars_7d_delta}` : "-";
      return `| ${idx + 1} | [${it.full_name}](${it.html_url}) | ${it.region} | ${it.skill_kind} | ${it.stars} | ${delta} | ${it.language} | ${it.license} |`;
    }),
    "",
  ];
  return lines.join("\n");
}
