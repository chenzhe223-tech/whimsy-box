import type { TopicBrief } from "../types/api";

export type AiHandoffTool =
  | "ChatGPT"
  | "Codex"
  | "Claude"
  | "Gemini"
  | "Antigravity"
  | "WorkBuddy";

export const AI_HANDOFF_TOOLS: Array<{ id: AiHandoffTool; label: string; protocol: string }> = [
  { id: "ChatGPT", label: "ChatGPT", protocol: "结构化总控 + 按需分步成稿" },
  { id: "Claude", label: "Claude", protocol: "XML 标签协议 · 长文与细节强一致" },
  { id: "Gemini", label: "Gemini", protocol: "多模态生图/视频 + 双语渠道适配" },
  { id: "Antigravity", label: "Antigravity", protocol: "Agentic 工作区按需文件交付" },
  { id: "Codex", label: "Codex", protocol: "工程化目录脚本 + 精准资产输出" },
  { id: "WorkBuddy", label: "WorkBuddy", protocol: "SOP 任务拆解 + 即发成稿交付" },
];

export const CONTENT_FORMAT_OPTIONS = [
  "微信公众号文章",
  "短视频",
  "微信贴图",
  "系列漫画",
];

export const CHANNEL_OPTIONS = ["微信", "抖音", "小红书", "X", "INS"];

const CN_NUMS = ["一", "二", "三", "四", "五", "六", "七", "八"];

interface DeliverableSpec {
  key: string;
  file: string;
  shortLabel: string;
  detail: string;
  rule: string;
}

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

type ChannelMatrixItem = NonNullable<TopicBrief["result"]["channel_matrix"]>[number];

function getFilteredChannels(
  matrix: ChannelMatrixItem[] | undefined,
  selectedChannels: string[]
): ChannelMatrixItem[] {
  if (!matrix || matrix.length === 0 || selectedChannels.length === 0) return [];
  return matrix.filter((ch) => matchSelectedChannel(ch.channel, selectedChannels));
}

function buildDeliverableSpecs(formats: string[], channels: string[]): DeliverableSpec[] {
  const specs: DeliverableSpec[] = [];
  if (formats.includes("微信公众号文章")) {
    specs.push({
      key: "wechat_mp",
      file: "wechat_mp_article.md",
      shortLabel: "微信公众号文章",
      detail: "微信公众号完整深度长文（备选标题 + 完整正文 + 配图槽位与 2.35:1 封面 Prompt）",
      rule: "公众号文章输出完整成稿（含小标题、金句高亮与配图位置标记）",
    });
  }
  if (formats.includes("短视频")) {
    specs.push({
      key: "short_video",
      file: "short_video_script.md",
      shortLabel: "短视频脚本",
      detail: "短视频逐字口播稿、前 3 秒黄金钩子与分秒画面/花字分镜表",
      rule: "短视频输出可直接开拍的逐字口播稿与分秒分镜表",
    });
  }
  if (formats.includes("微信贴图")) {
    specs.push({
      key: "wechat_stickers",
      file: "wechat_photo_post_kit.md",
      shortLabel: "微信公众号贴图（标题≤16字 + 正文 + 3:4 竖版引流组图）",
      detail:
        "微信公众号「贴图（小绿书/图文）」发布包：贴图标题（严格≤16字，含3个备选）+ 精炼高级吸睛正文文案与标签 + 5张 3:4 竖版高引流贴图生图指令（1080×1440px）",
      rule:
        "微信公众号贴图非聊天表情包：标题必须严格≤16字；正文需精炼、高级、吸睛、适合滑屏配图阅读；组图严格采用 3:4 竖版 (1080×1440px)，契合资讯主题且具备封面强吸睛与引流转化特征",
    });
  }
  if (formats.includes("系列漫画")) {
    specs.push({
      key: "comic_series",
      file: "comic_series_storyboard.md",
      shortLabel: "系列漫画分镜与出图指令",
      detail: "角色一致性设定卡 + 逐话分格画面 Prompt、对白与旁白",
      rule: "漫画严格保持角色服装、发型与主色板跨格一致",
    });
  }
  if (channels.length > 0) {
    const chLabel = channels.join(" / ");
    specs.push({
      key: "channels",
      file: "channel_publish_kit.md",
      shortLabel: `${chLabel} 即发文案`,
      detail: `仅针对已选渠道（${chLabel}）输出可直接复制发布的标题、正文与 Hashtags`,
      rule: `仅输出已选渠道（${chLabel}）的即发版本，勿额外扩展未选平台`,
    });
  }
  return specs;
}

function buildCoreSpecBody(
  brief: TopicBrief,
  formats: string[],
  channels: string[]
): string {
  const r = brief.result;
  let secIdx = 0;
  const nextSec = (title: string) => `## ${CN_NUMS[secIdx++] || secIdx}、${title}`;

  const lines: string[] = [
    `# 项目议题：${brief.topic_title}`,
    `- 出品品牌：DAVYLAB（落款统一标注 \`By DAVYLAB\`）`,
    `- 创作者人设：${brief.persona || "深度理性观察者"}`,
    `- 仅需交付形态：${formats.join(" / ")}`,
    ...(channels.length > 0 ? [`- 仅需适配渠道：${channels.join(" / ")}`] : []),
    "",
    nextSec("已核验事实与风控红线（严禁编造）"),
    ...r.fact_check.confirmed_facts.slice(0, 6).map((f) => `- [已证实] ${f}`),
    ...r.fact_check.unverified_claims.slice(0, 3).map((u) => `- [风控提醒] ${u}`),
    "",
    nextSec("核心洞察与切入角"),
    `- 本质判断：${r.deep_logic.core_essence}`,
    `- 受众痛点：${r.emotion_insight.audience_pain_points.slice(0, 3).join("；")}`,
    ...r.deep_logic.contrarian_angles
      .slice(0, 3)
      .map((a, idx) => `- 切入角 ${idx + 1}【${a.angle_title}】：${a.thesis}`),
  ];

  if (formats.includes("微信公众号文章")) {
    lines.push(
      "",
      nextSec("交付要求：微信公众号深度长文"),
      `- 备选标题：${r.wechat_mp.title_candidates.join(" ｜ ")}`,
      `- 核心立意：${r.wechat_mp.core_thesis}`,
      ...r.wechat_mp.outline.map(
        (sec) => `- 章节【${sec.heading}】：${sec.key_points.join("；")}`
      ),
      `- 封面图 Prompt（2.35:1）：${r.wechat_mp.cover_prompt}`
    );
  }

  if (formats.includes("短视频")) {
    lines.push(
      "",
      nextSec(`交付要求：短视频脚本（目标时长 ${r.wechat_video.duration_target}）`),
      `- 前 3 秒黄金钩子：${r.wechat_video.hook_3s}`,
      ...r.wechat_video.storyboard.map(
        (s) =>
          `- [${s.time_range}] 画面：${s.visual_cue} ｜ 口播：${s.voiceover} ｜ 花字：${s.subtitle_highlight}`
      ),
      `- 置顶评论 CTA：${r.wechat_video.pinned_comment_cta}`
    );
  }

  if (formats.includes("微信贴图") && r.wechat_stickers) {
    const pack = r.wechat_stickers;
    const postTitle = pack.post_title || brief.topic_title.slice(0, 16);
    lines.push(
      "",
      nextSec(`交付要求：微信公众号贴图模块（${pack.pack_theme}）`),
      `- 场景定位：微信公众号「贴图（小绿书/图文）」发文，非聊天表情包；须契合资讯主题，兼具强吸睛、高点击率与引流转化特征`,
      `- 贴图标题（硬性要求 ≤16 字）：**${postTitle}**（当前 ${postTitle.length}/16 字）`,
      ...(pack.title_candidates && pack.title_candidates.length > 0
        ? [`- 备选标题（均 ≤16 字）：${pack.title_candidates.join(" ｜ ")}`]
        : []),
      `- 视觉规范：${pack.art_style}`,
      ...(pack.post_caption
        ? ["", "### 贴图配套正文文案（精炼 · 高级 · 吸睛，可直接发布或按同水准润色）", pack.post_caption]
        : []),
      ...(pack.hashtags && pack.hashtags.length > 0
        ? [`- 推荐话题标签：${pack.hashtags.join(" ")}`]
        : []),
      "",
      "### 逐张 3:4 竖版贴图生图指令（1080×1440px，按滑屏叙事节奏出图）",
      ...pack.stickers.map(
        (st) =>
          `- 图 ${st.index}【${st.emotion} / 图上主文案“${st.caption_text}”】(${st.spec})：\`${st.visual_prompt}\``
      )
    );
  }

  if (formats.includes("系列漫画") && r.comic_series) {
    lines.push(
      "",
      nextSec(`交付要求：系列漫画（${r.comic_series.series_title}）`),
      `- 画风规范：${r.comic_series.art_style}`,
      `- 角色一致性设定卡（所有分格严格锁定）：${r.comic_series.character_sheet}`
    );
    for (const ep of r.comic_series.episodes) {
      lines.push(`### ${ep.episode_title}（开篇钩子：${ep.hook}）`);
      for (const p of ep.panels) {
        lines.push(
          `  - 第 ${p.panel_no} 格 [${p.shot_type}]：\`${p.visual_prompt}\` ｜ 对白：${p.dialogue} ｜ 旁白：${p.narration}`
        );
      }
      if (ep.cliffhanger) lines.push(`  - 连载钩子：${ep.cliffhanger}`);
    }
  }

  const filteredChannels = getFilteredChannels(r.channel_matrix, channels);
  if (filteredChannels.length > 0) {
    lines.push("", nextSec(`目标渠道即发适配（仅限：${channels.join(" / ")}）`));
    for (const ch of filteredChannels) {
      lines.push(
        `- **${ch.channel}** (${ch.format_spec})`,
        `  - 标题/Hook：${ch.title_or_hook}`,
        `  - 内容结构：${ch.body_outline}`,
        `  - 标签：${ch.hashtags.join(" ")}`,
        `  - 发布提示：${ch.posting_tip}`
      );
    }
  }

  return lines.join("\n");
}

export function buildAiHandoffPrompt(
  brief: TopicBrief,
  tool: AiHandoffTool,
  formats: string[],
  channels: string[]
): string {
  const safeFormats = formats.length > 0 ? formats : ["微信公众号文章"];
  const deliverables = buildDeliverableSpecs(safeFormats, channels);
  const scopeSummary = deliverables.map((d) => d.shortLabel).join(" + ");
  const core = buildCoreSpecBody(brief, safeFormats, channels);

  if (tool === "Claude") {
    return [
      "<role>",
      `你是 DAVYLAB 首席内容制作总监。请严格依据下方事实与规范，仅针对本次勾选的【${scopeSummary}】输出可直接发布的成品，切勿扩展未勾选的内容形态。`,
      "</role>",
      "",
      "<production_brief>",
      core,
      "</production_brief>",
      "",
      "<execution_rules>",
      "1. 严禁虚构事实或数据，未证实信息必须明确标注。",
      ...deliverables.map((d, i) => `${i + 2}. ${d.rule}。`),
      `${deliverables.length + 2}. 仅输出上述指定交付物，末尾统一署名 By DAVYLAB。`,
      "</execution_rules>",
    ].join("\n");
  }

  if (tool === "Antigravity" || tool === "Codex") {
    return [
      `# [${tool} 精准素材交付任务] ${brief.topic_title}`,
      "",
      "## 执行指令（仅生成本次勾选的交付物，勿生成多余文件）",
      "请在工作区创建 `deliverables/davylab_pack/` 目录，按以下清单生成成品：",
      ...deliverables.map(
        (d, idx) => `${idx + 1}. \`0${idx + 1}_${d.file}\` — ${d.detail}`
      ),
      "",
      "## 约束与验收",
      "- 严格限定在上述清单内，未提及的形态不要额外产出。",
      "- 事实零幻觉，落款统一标注 `By DAVYLAB`。",
      "",
      "---",
      core,
    ].join("\n");
  }

  if (tool === "Gemini") {
    return [
      `【Gemini 精准制片移交指令 · By DAVYLAB】`,
      `本次仅需交付：**${scopeSummary}**（无需额外生成未勾选形态）。请按以下顺序直接输出成品：`,
      ...deliverables.map((d, idx) => `- 第 ${idx + 1} 步：${d.detail}`),
      "",
      core,
    ].join("\n");
  }

  if (tool === "WorkBuddy") {
    return [
      `【WorkBuddy 精准交付任务单 · DAVYLAB 内容工坊】`,
      `本次交付范围：**${scopeSummary}**。请逐项输出可直接复制发布的最终成品（未列出项无需产出）：`,
      ...deliverables.map((d, idx) => `- [ ] 成品 ${idx + 1}：${d.detail}`),
      "",
      core,
    ].join("\n");
  }

  // ChatGPT default
  return [
    `【ChatGPT 精准内容制作指令 · By DAVYLAB】`,
    `请你作为 DAVYLAB 内容总监，基于下方已核验素材，**仅针对以下勾选交付项**直接输出可发布成品（不要额外扩展未勾选形态）：`,
    ...deliverables.map((d, idx) => `${idx + 1}. ${d.detail}`),
    "",
    core,
    "",
    "请直接按上述清单输出完整成品，保持精炼高质，末尾统一标注 By DAVYLAB。",
  ].join("\n");
}

export function buildFullAssetPackageJson(
  brief: TopicBrief,
  tool: AiHandoffTool,
  formats: string[],
  channels: string[]
): string {
  const r = brief.result;
  const trimmedAssets: Record<string, unknown> = {
    fact_check: r.fact_check,
    emotion_insight: r.emotion_insight,
    deep_logic: r.deep_logic,
  };
  if (formats.includes("微信公众号文章")) trimmedAssets.wechat_mp = r.wechat_mp;
  if (formats.includes("短视频")) trimmedAssets.wechat_video = r.wechat_video;
  if (formats.includes("微信贴图") && r.wechat_stickers) {
    trimmedAssets.wechat_stickers = r.wechat_stickers;
  }
  if (formats.includes("系列漫画") && r.comic_series) {
    trimmedAssets.comic_series = r.comic_series;
  }
  const filteredChannels = getFilteredChannels(r.channel_matrix, channels);
  if (filteredChannels.length > 0) {
    trimmedAssets.channel_matrix = filteredChannels;
  }

  return JSON.stringify(
    {
      schema: "davylab.whimsybox.handoff.v2",
      brand: "DAVYLAB",
      target_ai_tool: tool,
      content_formats: formats,
      target_channels: channels,
      topic_title: brief.topic_title,
      generated_at: brief.created_at,
      master_prompt: buildAiHandoffPrompt(brief, tool, formats, channels),
      structured_assets: trimmedAssets,
    },
    null,
    2
  );
}
