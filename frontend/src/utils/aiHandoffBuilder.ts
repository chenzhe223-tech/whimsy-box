import type { TopicBrief } from "../types/api";
import {
  VIRAL_GOAL_META,
  buildViralStrategyDirective,
  normalizePriorityOrder,
  type ViralGoalId,
} from "./viralEngine";

export type AiHandoffTool =
  | "ChatGPT"
  | "Codex"
  | "Claude"
  | "Gemini"
  | "Antigravity"
  | "WorkBuddy";

export const AI_HANDOFF_TOOLS: Array<{ id: AiHandoffTool; label: string; protocol: string }> = [
  { id: "ChatGPT", label: "ChatGPT", protocol: "精简结构化 · 直接出成稿" },
  { id: "Claude", label: "Claude", protocol: "XML 约束 · 零废话强执行" },
  { id: "Gemini", label: "Gemini", protocol: "多模态生图 + 精准文本" },
  { id: "Antigravity", label: "Antigravity", protocol: "按需单文件直出交付" },
  { id: "Codex", label: "Codex", protocol: "工程化按需资产输出" },
  { id: "WorkBuddy", label: "WorkBuddy", protocol: "极简 SOP 成稿交付" },
];

export const CONTENT_FORMAT_OPTIONS = [
  "微信公众号文章",
  "微信贴图",
  "短视频",
  "系列漫画",
];

export const CHANNEL_OPTIONS = ["微信", "抖音", "小红书", "X", "INS"];

type ChannelMatrixItem = NonNullable<TopicBrief["result"]["channel_matrix"]>[number];

function matchSelectedChannel(chName: string, selectedChannels: string[]): boolean {
  const lower = chName.toLowerCase();
  return selectedChannels.some((sel) => {
    const s = sel.toLowerCase();
    if (s === "微信") return lower.includes("微信") || lower.includes("公众号") || lower.includes("视频号");
    if (s === "x") return lower === "x" || lower.includes("twitter") || lower.startsWith("x ") || lower.includes("x(");
    if (s === "ins") return lower.includes("ins") || lower.includes("instagram");
    return lower.includes(s);
  });
}

function getExtraChannels(formats: string[], channels: string[]): string[] {
  const hasWechatFormat =
    formats.includes("微信公众号文章") || formats.includes("微信贴图");
  // 若已选微信系交付形态，则“微信”本身不再作为独立渠道重复输出，避免信息交叉
  return channels.filter((c) => !(hasWechatFormat && c === "微信"));
}

function getFilteredChannels(
  matrix: ChannelMatrixItem[] | undefined,
  extraChannels: string[]
): ChannelMatrixItem[] {
  if (!matrix || matrix.length === 0 || extraChannels.length === 0) return [];
  return matrix.filter((ch) => matchSelectedChannel(ch.channel, extraChannels));
}

function getDeliverableFiles(formats: string[], extraChannels: string[]): string[] {
  const files: string[] = [];
  if (formats.includes("微信公众号文章")) files.push("`wechat_mp_article.md`（公众号长文）");
  if (formats.includes("微信贴图")) files.push("`wechat_photo_post.md`（公众号贴图标题/正文/组图指令）");
  if (formats.includes("短视频")) files.push("`short_video_script.md`（短视频逐字稿与分镜）");
  if (formats.includes("系列漫画")) files.push("`comic_series.md`（系列漫画分镜与出图指令）");
  if (extraChannels.length > 0) {
    files.push(`\`extra_channels.md\`（${extraChannels.join("/")} 适配文案）`);
  }
  return files;
}

/**
 * 统一的极简、无交叉、严格按所选交付形态生成的 Markdown 内容。
 * 用于「复制 Markdown」「下载 .md」以及所有 AI 移交指令正文。
 */
export function buildScopedMarkdown(
  brief: TopicBrief,
  formats: string[],
  channels: string[],
  viralPriority?: ViralGoalId[]
): string {
  const safeFormats = formats.length > 0 ? formats : ["微信公众号文章"];
  const extraChannels = getExtraChannels(safeFormats, channels);
  const r = brief.result;
  const order = viralPriority && viralPriority.length > 0 ? normalizePriorityOrder(viralPriority) : null;

  const lines: string[] = [
    `# ${brief.topic_title}`,
    `- 交付形态：${safeFormats.join(" / ")}`,
    ...(order
      ? [
          `- 爆款优先级队列：${order
            .map((g, i) => `P${i + 1} ${VIRAL_GOAL_META[g].label}`)
            .join(" → ")}`,
        ]
      : []),
    `- 创作者视角：${brief.persona || "深度理性观察者"} ｜ 品牌落款：\`By DAVYLAB\``,
    ...(order ? ["", buildViralStrategyDirective(order, brief.topic_title)] : []),
    "",
    "## 一、核心事实依据（严禁编造未提供事实）",
    ...r.fact_check.confirmed_facts.map((f) => `- ${f}`),
    ...(r.fact_check.source_links||[]).map(url=>"来源 "+url),
    ...(r.fact_check.key_metrics||[]).map(m=>[m.label,m.value,m.context,m.source].filter(Boolean).join(" · ")),
    ...(r.fact_check.unverified_claims||[]).map(f=>"待核材料 "+f),
    "先核对原始资料，逐镜对应证据。材料不足只列缺口，不得补写数据、争议、经历或引语。",
  ];

  let secNo = 2;
  const cnNum = (n: number) => ["一", "二", "三", "四", "五", "六"][n - 1] || String(n);

  if (safeFormats.includes("微信公众号文章")) {
    lines.push(
      "",
      `## ${cnNum(secNo++)}、微信公众号深度文章要求`,
      `- 核心立意：${r.wechat_mp.core_thesis}`,
      `- 参考标题：${r.wechat_mp.title_candidates.slice(0, 3).join(" ｜ ")}`,
      ...r.wechat_mp.outline.map(
        (sec) => `- 章节【${sec.heading}】：${sec.key_points.slice(0, 2).join("；")}`
      ),
      `- 封面图（2.35:1）：${r.wechat_mp.cover_prompt}`,
      `- 输出标准：直接交付完整正文（含小标题与金句高亮），末尾署名 \`By DAVYLAB\`。`
    );
  }

  if (safeFormats.includes("微信贴图") && r.wechat_stickers) {
    const pack = r.wechat_stickers;
    const postTitle = [pack.post_title, ...(pack.title_candidates||[]),brief.topic_title].find(t=>t && Array.from(t).length<=20) || "";
    lines.push(
      "",
      `## ${cnNum(secNo++)}、微信公众号贴图（图文/小绿书）要求`,
      `- 定位：微信公众号「贴图」模块发文（非聊天表情包），契合资讯主题，强调首图吸睛与引流转化。`,
      postTitle ? `- 贴图标题（≤20字符） **${postTitle}**` : "根据证据提炼不超过20字符的主标题，禁止机械截断。",
      ...(pack.title_candidates && pack.title_candidates.length > 1
        ? [`- 备选标题（均 ≤20 字）：${pack.title_candidates.filter(t=>Array.from(t).length<=20).join(" ｜ ")}`]
        : []),
      `- 视觉规范：${pack.art_style}`,
      ...(pack.post_caption
        ? ["", "### 配套正文文案（精炼 · 高级 · 吸睛）", pack.post_caption]
        : []),
      ...(pack.hashtags && pack.hashtags.length > 0
        ? [`- 话题标签：${pack.hashtags.join(" ")}`]
        : []),
      "",
      "### 3:4 竖版组图生图指令（1080×1440px）",
      ...pack.stickers.map(
        (st) => `- 图 ${st.index}【${st.emotion} · “${st.caption_text}”】：\`${st.visual_prompt}\``
      )
    );
  }

  if (safeFormats.includes("短视频")) {
    lines.push(
      "",
      `## ${cnNum(secNo++)}、短视频脚本要求（${r.wechat_video.duration_target}）`,
      `- 前 3 秒钩子：${r.wechat_video.hook_3s}`,
      ...r.wechat_video.storyboard.map(
        (s) => `- [${s.time_range}] 画面：${s.visual_cue} ｜ 口播：${s.voiceover} ｜ 花字：${s.subtitle_highlight}`
      ),
      `- 置顶评论 CTA：${r.wechat_video.pinned_comment_cta}`
    );
  }

  if (safeFormats.includes("系列漫画") && r.comic_series) {
    lines.push(
      "",
      `## ${cnNum(secNo++)}、系列漫画要求（${r.comic_series.series_title}）`,
      `- 画风与角色锁定：${r.comic_series.art_style}；${r.comic_series.character_sheet}`
    );
    for (const ep of r.comic_series.episodes) {
      lines.push(`### ${ep.episode_title}（钩子：${ep.hook}）`);
      for (const p of ep.panels) {
        lines.push(`  - 第 ${p.panel_no} 格 [${p.shot_type}]：\`${p.visual_prompt}\` ｜ 对白：${p.dialogue}`);
      }
    }
  }

  const filteredChannels = getFilteredChannels(r.channel_matrix, extraChannels);
  if (filteredChannels.length > 0) {
    lines.push("", `## ${cnNum(secNo++)}、额外跨平台适配（仅限：${extraChannels.join(" / ")}）`);
    for (const ch of filteredChannels) {
      lines.push(
        `- **${ch.channel}**：${ch.title_or_hook} ｜ 结构：${ch.body_outline} ｜ 标签：${ch.hashtags.join(" ")}`
      );
    }
  }

  return lines.join("\n");
}

export function buildAiHandoffPrompt(
  brief: TopicBrief,
  tool: AiHandoffTool,
  formats: string[],
  channels: string[],
  viralPriority?: ViralGoalId[]
): string {
  const safeFormats = formats.length > 0 ? formats : ["微信公众号文章"];
  const extraChannels = getExtraChannels(safeFormats, channels);
  const scopeLabel = [
    ...safeFormats,
    ...(extraChannels.length > 0 ? [`${extraChannels.join("/")}适配`] : []),
  ].join(" + ");
  const order = viralPriority && viralPriority.length > 0 ? normalizePriorityOrder(viralPriority) : null;
  const viralTag = order
    ? `，严格按【P1 ${VIRAL_GOAL_META[order[0]].label} > P2 ${VIRAL_GOAL_META[order[1]].label}】爆款优先级配方成稿`
    : "";
  const body = buildScopedMarkdown(brief, safeFormats, channels, viralPriority);

  if (tool === "Claude") {
    return [
      `<task>仅针对【${scopeLabel}】输出可直接发布的成品${viralTag}，严禁扩展未列出的其他形态，末尾署名 By DAVYLAB。</task>`,
      "",
      "<brief>",
      body,
      "</brief>",
    ].join("\n");
  }

  if (tool === "Antigravity" || tool === "Codex") {
    const files = getDeliverableFiles(safeFormats, extraChannels);
    return [
      `请在工作区 \`deliverables/davylab_pack/\` 中**仅生成以下文件**（不要产出未列出的多余形态${viralTag}）：`,
      ...files.map((f, i) => `${i + 1}. ${f}`),
      "",
      "---",
      body,
    ].join("\n");
  }

  if (tool === "Gemini") {
    return [
      `【Gemini 精准出稿指令】仅需产出：**${scopeLabel}**（勿生成未提及形态${viralTag}），直接交付成品：`,
      "",
      body,
    ].join("\n");
  }

  if (tool === "WorkBuddy") {
    return [
      `【WorkBuddy 精准任务单】本次仅需交付：**${scopeLabel}**${viralTag}，请直接输出可发布成稿：`,
      "",
      body,
    ].join("\n");
  }

  // ChatGPT default
  return [
    `【ChatGPT 精准出稿指令】请仅针对**${scopeLabel}**直接输出可发布成品${viralTag}，不要附加未勾选的其他形式：`,
    "",
    body,
  ].join("\n");
}

export function buildFullAssetPackageJson(
  brief: TopicBrief,
  tool: AiHandoffTool,
  formats: string[],
  channels: string[],
  viralPriority?: ViralGoalId[]
): string {
  const safeFormats = formats.length > 0 ? formats : ["微信公众号文章"];
  const extraChannels = getExtraChannels(safeFormats, channels);
  const r = brief.result;
  const trimmedAssets: Record<string, unknown> = {
    fact_check: r.fact_check,
  };
  if (safeFormats.includes("微信公众号文章")) trimmedAssets.wechat_mp = r.wechat_mp;
  if (safeFormats.includes("短视频")) trimmedAssets.wechat_video = r.wechat_video;
  if (safeFormats.includes("微信贴图") && r.wechat_stickers) {
    trimmedAssets.wechat_stickers = r.wechat_stickers;
  }
  if (safeFormats.includes("系列漫画") && r.comic_series) {
    trimmedAssets.comic_series = r.comic_series;
  }
  const filteredChannels = getFilteredChannels(r.channel_matrix, extraChannels);
  if (filteredChannels.length > 0) {
    trimmedAssets.channel_matrix = filteredChannels;
  }

  return JSON.stringify(
    {
      schema: "davylab.whimsybox.handoff.v3",
      brand: "DAVYLAB",
      target_ai_tool: tool,
      content_formats: safeFormats,
      target_channels: channels,
      viral_priority_order:
        viralPriority && viralPriority.length > 0
          ? normalizePriorityOrder(viralPriority)
          : undefined,
      topic_title: brief.topic_title,
      generated_at: brief.created_at,
      master_prompt: buildAiHandoffPrompt(brief, tool, safeFormats, channels, viralPriority),
      structured_assets: trimmedAssets,
    },
    null,
    2
  );
}
