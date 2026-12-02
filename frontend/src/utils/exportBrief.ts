import type { RawItem } from "../types/api";

export const PLATFORM_LABELS: Record<string, string> = {
  weibo: "微博",
  douyin: "抖音",
  toutiao: "今日头条",
  bilibili: "B站",
  baidu: "百度热搜",
  "36kr": "36氪",
  sspai: "少数派",
  huxiu: "虎嗅",
  chinanews: "中新·社会",
  chinanews_finance: "中新·财经",
  chinanews_ent: "中新·文娱",
  wechat_mp: "微信公众号",
  wechat_video: "微信视频号",
  xiaohongshu: "小红书",
  live_news: "联网新闻",
  live_web: "全网深搜",
  techcrunch_ai: "TechCrunch AI",
  openai_news: "OpenAI",
  huggingface_blog: "HuggingFace",
  robot_report: "Robot Report",
  arxiv_robotics: "arXiv cs.RO",
  jiqizhixin: "机器之心",
  qbitai: "量子位",
  hackernews: "Hacker News",
  github_ai: "GitHub 开源",
  reddit_localllama: "r/LocalLLaMA",
  reddit_robotics: "r/robotics",
  gnews_cn: "谷歌·中文突发",
  gnews_cn_biz: "谷歌·财经突发",
  gnews_world: "全球突发头条",
  gnews_world_biz: "全球财经快讯",
  bbc_world: "BBC 全球要闻",
  gnews_cn_ent: "娱记·明星快讯",
};

export interface PlatformTheme {
  dot: string;
  bg: string;
  text: string;
}

export const PLATFORM_THEMES: Record<string, PlatformTheme> = {
  weibo: { dot: "#e11d48", bg: "rgba(225, 29, 72, 0.09)", text: "#be123c" },
  douyin: { dot: "#0f172a", bg: "rgba(15, 23, 42, 0.08)", text: "#1e293b" },
  xiaohongshu: { dot: "#f43f5e", bg: "rgba(244, 63, 94, 0.10)", text: "#be123c" },
  bilibili: { dot: "#ec4899", bg: "rgba(236, 72, 153, 0.10)", text: "#be185d" },
  wechat_mp: { dot: "#059669", bg: "rgba(5, 150, 105, 0.10)", text: "#047857" },
  wechat_video: { dot: "#0d9488", bg: "rgba(13, 148, 136, 0.10)", text: "#0f766e" },
  toutiao: { dot: "#ea580c", bg: "rgba(234, 88, 12, 0.10)", text: "#c2410c" },
  baidu: { dot: "#2563eb", bg: "rgba(37, 99, 235, 0.09)", text: "#1d4ed8" },
  "36kr": { dot: "#4f46e5", bg: "rgba(79, 70, 229, 0.09)", text: "#4338ca" },
  sspai: { dot: "#dc2626", bg: "rgba(220, 38, 38, 0.08)", text: "#b91c1c" },
  huxiu: { dot: "#d97706", bg: "rgba(217, 119, 6, 0.10)", text: "#b45309" },
  chinanews: { dot: "#0284c7", bg: "rgba(2, 132, 199, 0.09)", text: "#0369a1" },
  chinanews_finance: { dot: "#b45309", bg: "rgba(180, 83, 9, 0.10)", text: "#92400e" },
  chinanews_ent: { dot: "#9333ea", bg: "rgba(147, 51, 234, 0.09)", text: "#7e22ce" },
  live_news: { dot: "#0f766e", bg: "rgba(15, 118, 110, 0.10)", text: "#115e59" },
  live_web: { dot: "#0f766e", bg: "rgba(15, 118, 110, 0.10)", text: "#115e59" },
  techcrunch_ai: { dot: "#16a34a", bg: "rgba(22, 163, 74, 0.10)", text: "#15803d" },
  openai_news: { dot: "#0f172a", bg: "rgba(15, 23, 42, 0.10)", text: "#1e293b" },
  huggingface_blog: { dot: "#eab308", bg: "rgba(234, 179, 8, 0.14)", text: "#a16207" },
  robot_report: { dot: "#2563eb", bg: "rgba(37, 99, 235, 0.10)", text: "#1d4ed8" },
  arxiv_robotics: { dot: "#7c3aed", bg: "rgba(124, 58, 237, 0.10)", text: "#6d28d9" },
  jiqizhixin: { dot: "#e11d48", bg: "rgba(225, 29, 72, 0.10)", text: "#be123c" },
  qbitai: { dot: "#ea580c", bg: "rgba(234, 88, 12, 0.10)", text: "#c2410c" },
  hackernews: { dot: "#f97316", bg: "rgba(249, 115, 22, 0.12)", text: "#c2410c" },
  github_ai: { dot: "#0f172a", bg: "rgba(15, 23, 42, 0.10)", text: "#1e293b" },
  reddit_localllama: { dot: "#ef4444", bg: "rgba(239, 68, 68, 0.10)", text: "#b91c1c" },
  reddit_robotics: { dot: "#0284c7", bg: "rgba(2, 132, 199, 0.10)", text: "#0369a1" },
  gnews_cn: { dot: "#dc2626", bg: "rgba(220, 38, 38, 0.11)", text: "#b91c1c" },
  gnews_cn_biz: { dot: "#d97706", bg: "rgba(217, 119, 6, 0.12)", text: "#b45309" },
  gnews_world: { dot: "#2563eb", bg: "rgba(37, 99, 235, 0.11)", text: "#1d4ed8" },
  gnews_world_biz: { dot: "#059669", bg: "rgba(5, 150, 105, 0.11)", text: "#047857" },
  bbc_world: { dot: "#991b1b", bg: "rgba(153, 27, 27, 0.11)", text: "#991b1b" },
  gnews_cn_ent: { dot: "#db2777", bg: "rgba(219, 39, 119, 0.12)", text: "#be185d" },
};

export function getPlatformTheme(platform: string): PlatformTheme {
  return (
    PLATFORM_THEMES[platform] || {
      dot: "#2563eb",
      bg: "rgba(37, 99, 235, 0.08)",
      text: "#1d4ed8",
    }
  );
}

export function getPlatformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] || platform;
}

export function formatHeatMetric(rawSummary: string, metrics?: Record<string, unknown>): string {
  const numCandidate =
    metrics?.hot_value ??
    metrics?.raw_heat ??
    metrics?.hot_score ??
    metrics?.view ??
    metrics?.raw_hot;

  const num = typeof numCandidate === "number" ? numCandidate : Number(numCandidate);
  if (Number.isFinite(num) && num > 0) {
    if (num >= 100_000_000) return `${(num / 100_000_000).toFixed(2)}亿热度`;
    if (num >= 10_000) return `${(num / 10_000).toFixed(1)}万热度`;
    return `${Math.round(num).toLocaleString()} 热度`;
  }
  return rawSummary.replace(/(\d{5,})/g, (m) => {
    const val = Number(m);
    if (!Number.isFinite(val)) return m;
    if (val >= 100_000_000) return `${(val / 100_000_000).toFixed(2)}亿`;
    if (val >= 10_000) return `${(val / 10_000).toFixed(1)}万`;
    return m;
  });
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return "未同步";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "刚刚";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  return `${date.getMonth() + 1}-${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}`;
}

export function buildBriefMarkdown(items: RawItem[], titleSuffix = "每日选题雷达"): string {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const grouped = new Map<string, RawItem[]>();
  for (const item of items) {
    const list = grouped.get(item.category) || [];
    list.push(item);
    grouped.set(item.category, list);
  }

  const lines: string[] = [
    `# Whimsy-Box ${titleSuffix}（${dateStr}）`,
    "",
    `> 生成时间：${dateStr} ${timeStr} ｜ 收录热点：${items.length} 条 ｜ 适用载体：微信公众号 / 微信视频号`,
    "",
    "---",
    "",
  ];

  for (const [category, catItems] of grouped.entries()) {
    lines.push(`## ${category}（${catItems.length}）`);
    lines.push("");
    catItems.forEach((item, idx) => {
      const plat = getPlatformLabel(item.platform);
      const linkPart = item.url ? `[${item.title}](${item.url})` : item.title;
      lines.push(`${idx + 1}. **${linkPart}**`);
      lines.push(`   - 来源：\`${plat}\` ｜ 初始热度：\`${item.hot_score.toFixed(1)}\``);
      if (item.summary) {
        lines.push(`   - 摘要：${item.summary}`);
      }
      lines.push(`   - 选题切入备忘：*（待结合评论区痛点与公众号/视频号视角深化）*`);
    });
    lines.push("");
  }

  return lines.join("\n");
}

export function downloadMarkdown(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
