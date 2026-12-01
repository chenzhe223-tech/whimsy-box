import type { TopicBrief } from "../types/api";

export type AiHandoffTool =
  | "ChatGPT"
  | "Codex"
  | "Claude"
  | "Gemini"
  | "Antigravity"
  | "WorkBuddy";

export const AI_HANDOFF_TOOLS: Array<{ id: AiHandoffTool; label: string; protocol: string }> = [
  { id: "ChatGPT", label: "ChatGPT", protocol: "结构化总控 + DALL·E/生图分步成稿" },
  { id: "Claude", label: "Claude", protocol: "XML 标签协议 · 长文与系列漫画强一致性" },
  { id: "Gemini", label: "Gemini", protocol: "多模态生图/Veo视频 + 全球双语渠道包" },
  { id: "Antigravity", label: "Antigravity", protocol: "Agentic 工作区全量文件交付 + 验收清单" },
  { id: "Codex", label: "Codex", protocol: "工程化目录脚本 + 自动化资产生成规范" },
  { id: "WorkBuddy", label: "WorkBuddy", protocol: "SOP 协作任务拆解 + 即发成稿交付" },
];

export const CONTENT_FORMAT_OPTIONS = [
  "微信贴图",
  "系列漫画",
  "微信公众号文章",
  "短视频",
];

export const CHANNEL_OPTIONS = ["微信", "抖音", "小红书", "X", "INS"];

function buildCoreSpecBody(
  brief: TopicBrief,
  formats: string[],
  channels: string[]
): string {
  const r = brief.result;
  const lines: string[] = [
    `# 项目议题：${brief.topic_title}`,
    `- 出品品牌：DAVYLAB（所有视觉作品与正文落款须统一标注 \`By DAVYLAB\`）`,
    `- 创作者人设：${brief.persona || "深度理性观察者"}`,
    `- 本次交付内容形态：${formats.join(" / ")}`,
    `- 目标上传渠道：${channels.join(" / ")}`,
    "",
    "## 一、已核验事实与风控红线（严禁编造事实）",
    ...r.fact_check.confirmed_facts.map((f) => `- [已证实] ${f}`),
    ...r.fact_check.unverified_claims.map((u) => `- [风控提醒] ${u}`),
    "",
    "## 二、核心洞察与差异化切入角",
    `- 本质判断：${r.deep_logic.core_essence}`,
    `- 受众痛点：${r.emotion_insight.audience_pain_points.join("；")}`,
    ...r.deep_logic.contrarian_angles.map(
      (a, idx) => `- 切入角 ${idx + 1}【${a.angle_title}】：${a.thesis}`
    ),
  ];

  if (formats.includes("微信公众号文章")) {
    lines.push(
      "",
      "## 三、交付物 A：微信公众号深度长文（成稿要求）",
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
      `## 四、交付物 B：全平台短视频脚本（抖音 / 小红书 / 微信视频号，时长 ${r.wechat_video.duration_target}）`,
      `- 前 3 秒黄金钩子：${r.wechat_video.hook_3s}`,
      ...r.wechat_video.storyboard.map(
        (s) =>
          `- [${s.time_range}] 画面：${s.visual_cue} ｜ 口播：${s.voiceover} ｜ 花字：${s.subtitle_highlight}`
      ),
      `- 置顶评论 CTA：${r.wechat_video.pinned_comment_cta}`
    );
  }

  if (formats.includes("微信贴图") && r.wechat_stickers) {
    lines.push(
      "",
      `## 五、交付物 C：微信贴图与表情配图包（${r.wechat_stickers.pack_theme}）`,
      `- 统一画风：${r.wechat_stickers.art_style}`,
      ...r.wechat_stickers.stickers.map(
        (st) =>
          `- 贴图 #${st.index}【${st.emotion} / 配文“${st.caption_text}”】(${st.spec})：Prompt: \`${st.visual_prompt}\``
      )
    );
  }

  if (formats.includes("系列漫画") && r.comic_series) {
    lines.push(
      "",
      `## 六、交付物 D：漫画与系列漫画（${r.comic_series.series_title}）`,
      `- 画风规范：${r.comic_series.art_style}`,
      `- 角色一致性设定卡（所有分格严格锁定）：${r.comic_series.character_sheet}`
    );
    for (const ep of r.comic_series.episodes) {
      lines.push(`### ${ep.episode_title}（开篇钩子：${ep.hook}）`);
      for (const p of ep.panels) {
        lines.push(
          `  - 第 ${p.panel_no} 格 [${p.shot_type}]：Prompt: \`${p.visual_prompt}\` ｜ 对白：${p.dialogue} ｜ 旁白：${p.narration}`
        );
      }
      if (ep.cliffhanger) lines.push(`  - 连载钩子：${ep.cliffhanger}`);
    }
  }

  if (r.channel_matrix && r.channel_matrix.length > 0) {
    lines.push("", "## 七、多渠道上传分发矩阵（请按渠道分别输出即发版本）");
    for (const ch of r.channel_matrix) {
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
  const core = buildCoreSpecBody(brief, formats, channels);

  if (tool === "Claude") {
    return [
      "<role>",
      "你是 DAVYLAB 首席内容制作总监与多模态编剧。请严格依据下方已核验事实与分镜规范，一次性产出可直接发布的全量成稿与生图指令。",
      "</role>",
      "",
      "<production_brief>",
      core,
      "</production_brief>",
      "",
      "<execution_rules>",
      "1. 严禁虚构事实或数据，未证实传闻必须明确标注。",
      "2. 公众号文章请输出完整正文（含小标题、金句高亮与配图位置标记）；短视频输出逐字口播稿；漫画严格保持角色服装与色板一致；贴图保持透明底+粗白边规范。",
      "3. 为每个勾选渠道（微信/抖音/小红书/X/INS）输出可直接复制粘贴的最终标题、正文/Thread 与 Hashtags。",
      "4. 所有产出末尾统一署名为 By DAVYLAB。",
      "</execution_rules>",
    ].join("\n");
  }

  if (tool === "Antigravity" || tool === "Codex") {
    return [
      `# [${tool} Agentic 全量素材交付任务] ${brief.topic_title}`,
      "",
      "## 执行指令（请直接在当前工作区创建以下交付目录与全量成品文件）",
      "请在工作区创建 `deliverables/davylab_pack/` 目录，并按以下清单逐一生成可直接发布的全量资产：",
      "1. `01_wechat_mp_article.md` — 微信公众号完整深度长文（含 5 个备选标题 + 完整正文 + 配图槽位与封面 Prompt）",
      "2. `02_short_video_scripts.md` — 抖音 / 小红书 / 微信视频号三端适配口播脚本与分秒分镜表",
      "3. `03_wechat_stickers_prompts.json` — 6 枚微信贴图生图提示词、文案与尺寸规范（并调用生图工具生成 PNG）",
      "4. `04_comic_series_storyboard.md` — 系列漫画角色一致性设定卡 + 逐话四格分镜与生图 Prompt（可调用生图工具逐格出图）",
      "5. `05_channel_publish_kit.md` — 微信、抖音、小红书、X (Twitter 英文 Thread)、Instagram (INS Carousel + Reels) 即发成稿包",
      "",
      "## 验收标准",
      "- 所有文字与图片提示词均体现 `By DAVYLAB` 品牌统一调性。",
      "- 事实核查零幻觉，不编造未提供的数据。",
      "",
      "---",
      core,
    ].join("\n");
  }

  if (tool === "Gemini") {
    return [
      `【Gemini 多模态全量内容制片移交指令 · By DAVYLAB】`,
      "请发挥你在长文撰写、Imagen 图像生成、Veo 短视频分镜及中英双语全球化分发上的优势，严格按以下全量需求依次交付：",
      "- 第一步：输出完整的微信公众号长文 + 抖音/小红书/视频号短视频逐字稿。",
      "- 第二步：按贴图与系列漫画 Prompt 逐一生成高清视觉图（或输出优化后的 Imagen/Midjourney 英文精修 Prompt，确保漫画角色跨格完全一致）。",
      "- 第三步：输出微信、抖音、小红书（中文）及 X、Instagram（地道英文）的即发文案与 Hashtag 组合。",
      "",
      core,
    ].join("\n");
  }

  if (tool === "WorkBuddy") {
    return [
      `【WorkBuddy 协作交付任务单 · DAVYLAB 内容工坊】`,
      "请作为我的全链路内容搭档，将下方选题包拆解为可执行的成稿流水线，并逐项输出可直接复制发布的最终成品：",
      "- [ ] 成品 1：微信公众号完整成稿（含排版建议与封面图 Prompt）",
      "- [ ] 成品 2：抖音 / 小红书 / 视频号短视频逐字口播稿 + 字幕花字表",
      "- [ ] 成品 3：微信贴图 6 枚完整生图指令与文案",
      "- [ ] 成品 4：系列漫画角色设定 + 逐格台词与画面指令",
      "- [ ] 成品 5：微信 / 抖音 / 小红书 / X / INS 五渠道一键上传文案包",
      "",
      core,
    ].join("\n");
  }

  // ChatGPT default
  return [
    `【ChatGPT 全量内容制片总控指令 · By DAVYLAB】`,
    "请你作为 DAVYLAB 全渠道内容总监，基于以下已核验的深度选题包，分模块直接输出可发布成稿（文字成稿 + 可直接调用 Image Gen 生成的贴图与系列漫画提示词 + 五大平台即发文案）：",
    "",
    core,
    "",
    "请先确认交付清单，然后立即从交付物 A 开始依次输出完整成品，不要省略细节。",
  ].join("\n");
}

export function buildFullAssetPackageJson(
  brief: TopicBrief,
  tool: AiHandoffTool,
  formats: string[],
  channels: string[]
): string {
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
      structured_assets: brief.result,
    },
    null,
    2
  );
}
