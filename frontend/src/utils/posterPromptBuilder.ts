import type { RoadbookMapContent } from "./roadbookMapRenderer";
import {
  VIRAL_GOAL_META,
  normalizePriorityOrder,
  type ViralGoalId,
} from "./viralEngine";
import {
  getAspectPreset,
  getPalettePreset,
  getStylePreset,
  type AspectRatioId,
  type PaletteId,
  type PublishContent,
  type VisualStyleId,
} from "./visualThemes";

export type ExternalPosterPlatform =
  | "jimeng"
  | "gpt_gemini"
  | "midjourney"
  | "lovart_canva";

export const EXTERNAL_POSTER_PLATFORMS: Array<{
  id: ExternalPosterPlatform;
  name: string;
  desc: string;
}> = [
  { id: "jimeng", name: "即梦 / 豆包 / 可灵", desc: "中文排版与文字渲染极佳，直接粘贴即可出高清中文海报" },
  { id: "gpt_gemini", name: "ChatGPT / Nano Banana (Gemini)", desc: "精准图文混排与信息图表指令，严格锁定中文字形与网格" },
  { id: "midjourney", name: "Midjourney / Flux", desc: "大师级艺术视觉与构图 Prompt，附带 --ar 画幅参数" },
  { id: "lovart_canva", name: "Lovart / Canva / Claude Artifacts", desc: "设计师级完整版式 Brief，支持一键生成可编辑分层海报" },
];

export function buildExternalPosterPrompt(params: {
  platform: ExternalPosterPlatform;
  engineMode: "poster" | "roadbook";
  content: PublishContent;
  roadbook: RoadbookMapContent;
  styleId: VisualStyleId;
  paletteId: PaletteId;
  ratioId: AspectRatioId;
  viralPriority?: ViralGoalId[];
}): string {
  const { platform, engineMode, content, roadbook, styleId, paletteId, ratioId, viralPriority } =
    params;
  const style = getStylePreset(styleId);
  const palette = getPalettePreset(paletteId);
  const ratio = getAspectPreset(ratioId);
  const vOrder =
    viralPriority && viralPriority.length > 0
      ? normalizePriorityOrder(viralPriority)
      : null;
  const p1Meta = vOrder ? VIRAL_GOAL_META[vOrder[0]] : null;
  const p2Meta = vOrder ? VIRAL_GOAL_META[vOrder[1]] : null;
  const viralGoalBlockZh =
    vOrder && p1Meta && p2Meta
      ? [
          "",
          `【爆款传播视觉目标（P1 ${p1Meta.label} → P2 ${p2Meta.label}）】`,
          `- 构图转化导向：${p1Meta.posterDirection}`,
          `- 协同加分元素：${p2Meta.triggerFormula}`,
        ]
      : [];
  const viralGoalBlockEn =
    vOrder && p1Meta && p2Meta
      ? [
          "",
          `### Viral Conversion Objective (P1 ${p1Meta.label} → P2 ${p2Meta.label})`,
          `- Visual Conversion Focus: ${p1Meta.posterDirection}`,
          `- Secondary Engagement Lever: ${p2Meta.triggerFormula}`,
        ]
      : [];

  const itemsBlock =
    engineMode === "roadbook"
      ? roadbook.nodes
          .map(
            (n, i) =>
              `  ${i + 1}. [${n.time} · ${n.location}]（${n.actor}）：${n.content}`
          )
          .join("\n")
      : content.bullets
          .map(
            (b, i) =>
              `  ${i + 1}. [${b.tag}] ${b.title}（热度 ${b.score.toFixed(1)}）`
          )
          .join("\n");

  const visualDirection =
    engineMode === "roadbook"
      ? `3D 微缩手剪纸艺立体浮岛动态地图海报（Paper-Roadbook 风格）：中心为带海湾、河流、雪山、针叶林与标志性卡通城市建筑剪影的浮空纸艺岛屿，红色虚线弧轨串联各站点，小飞机/探索车沿轨迹飞行，上方飘浮纸艺云朵；下方为整洁的杂志时间轴清单与进度条。`
      : `${style.name}（${style.enName}）高端编辑信息海报：${style.desc}。采用黄金网格布局，清晰信息层级，高呼吸感留白，卡片带精密数据进度条。`;

  if (platform === "jimeng") {
    return [
      `请直接生成一张世界顶级编辑杂志审美的高清中文信息海报，画幅严格为 ${ratio.id}（${ratio.usage}）：`,
      "",
      `【视觉风格与氛围】`,
      visualDirection,
      "",
      `【大师级色板规范（严格遵循）】`,
      `- 主背景色：${palette.bg}（${palette.name}）`,
      `- 卡片底色：${palette.surface}`,
      `- 主强调色：${palette.accent} ｜ 辅助高光色：${palette.accent2}`,
      `- 主文字色：${palette.text} ｜ 次级文字色：${palette.muted}`,
      "",
      `【海报文字内容（请确保中文字体清晰锐利、无错别字、无乱码）】`,
      `- 顶部眉标：${content.kicker} ｜ ${content.dateLabel}`,
      `- 醒目大主标题：${content.title}`,
      `- 副标题导语：${content.subtitle}`,
      `- 核心信息卡片列表：`,
      itemsBlock,
      `- 底部品牌落款：${content.footer || "MERIDIAN 子午线 · By DAVYLAB"}（配精致深海蓝经纬球小徽标）`,
      "",
      `【排版与质量要求】`,
      `瑞士国际排版风格、无水印、超高分辨率、边缘留白充足、文字与背景高对比度、信息一眼可读。`,
      ...viralGoalBlockZh,
    ].join("\n");
  }

  if (platform === "gpt_gemini") {
    return [
      `Create a publication-grade, ultra-crisp editorial infographic poster (${ratio.id} aspect ratio, ${ratio.width}x${ratio.height} layout proportion) with accurate Chinese & English typography.`,
      "",
      `### Art Direction & Style`,
      `- Theme: ${engineMode === "roadbook" ? "3D Hand-Cut Paper Diorama Floating Island Map (Paper-Roadbook Editorial Style) with miniature landmark silhouettes, curved dashed flight routes, fluffy paper clouds, and a clean itinerary timeline below" : `${style.enName} (${style.name}) — ${style.desc}`}`,
      `- Color Palette (${palette.name}): Background ${palette.bg}, Surface Cards ${palette.surface}, Primary Accent ${palette.accent}, Secondary Highlight ${palette.accent2}, Primary Text ${palette.text}, Muted Text ${palette.muted}.`,
      ...viralGoalBlockEn,
      "",
      `### Exact Text to Render (Keep Chinese characters sharp, legible, and faithful)`,
      `- Top Kicker & Date: "${content.kicker}" | "${content.dateLabel}"`,
      `- Main Headline (Bold Display): "${content.title}"`,
      `- Subtitle: "${content.subtitle}"`,
      `- Ranked Intelligence Items:`,
      itemsBlock,
      `- Bottom Brand Lockup: "${content.footer || "MERIDIAN 子午线 · By DAVYLAB"}" with a minimal obsidian meridian-globe emblem on the bottom-left.`,
      "",
      `### Quality Constraints`,
      `Clean Swiss grid alignment, generous margins, zero typos, zero garbled glyphs, no random watermarks, studio-grade editorial polish.`,
    ].join("\n");
  }

  if (platform === "midjourney") {
    const arFlag = ratio.id === "9:16" ? "--ar 9:16" : ratio.id === "16:9" ? "--ar 16:9" : "--ar 3:4";
    return [
      engineMode === "roadbook"
        ? `Editorial 3D hand-cut paper craft diorama floating island map poster, miniature iconic city landmarks, snow-capped mountains, winding turquoise river, curved red dashed route arcs, cute miniature airplane, soft paper clouds, warm luxury editorial framing, clean top space for headline "${content.title}", clean bottom timeline area, palette ${palette.bg} ${palette.accent} ${palette.accent2}, ultra crisp studio lighting, museum print quality ${arFlag} --stylize 250 --v 6.1 --no blurry, messy text, watermark`
        : `High-end ${style.enName} editorial infographic poster layout, Swiss international typographic grid, refined geometric data accents, palette ${palette.bg} background with ${palette.surface} cards and ${palette.accent} / ${palette.accent2} accents, clean typography hierarchy for headline "${content.title}", minimalist luxury financial & tech magazine aesthetic, razor sharp vector lines, generous negative space ${arFlag} --stylize 200 --v 6.1 --no blurry, cluttered, watermark`,
      "",
      `---`,
      `【后置叠加文案清单（用于 Canva / PS / 即梦二次精排）】`,
      `主标题：${content.title}`,
      `副标题：${content.subtitle}`,
      itemsBlock,
      `品牌落款：${content.footer || "MERIDIAN 子午线 · By DAVYLAB"}`,
      ...viralGoalBlockZh,
    ].join("\n");
  }

  // lovart_canva
  return [
    `# 海报设计任务 Brief · MERIDIAN 子午线（By DAVYLAB）`,
    "",
    `- **目标画幅**：${ratio.label}（${ratio.width} × ${ratio.height}，适用 ${ratio.usage}）`,
    `- **视觉模式**：${engineMode === "roadbook" ? "Paper-Roadbook 纸艺微缩地标地图海报" : `${style.name} (${style.enName})`}`,
    `- **品牌规范**：统一落款 \`${content.footer || "MERIDIAN 子午线 · By DAVYLAB"}\`，配深海蓝经纬球 + 黄金脉冲点徽标`,
    ...viralGoalBlockZh,
    "",
    `## 色彩系统（${palette.name}）`,
    `- Background: \`${palette.bg}\``,
    `- Card Surface: \`${palette.surface}\``,
    `- Primary Accent: \`${palette.accent}\``,
    `- Secondary Accent: \`${palette.accent2}\``,
    `- Text / Muted: \`${palette.text}\` / \`${palette.muted}\``,
    "",
    `## 分层文案结构（请按以下层级直接生成可编辑画布）`,
    `1. **Header 眉标**：\`${content.kicker}\` ｜ 日期 \`${content.dateLabel}\``,
    `2. **Hero 主标题**：**${content.title}**`,
    `3. **Subhead 导语**：${content.subtitle}`,
    `4. **Body 核心信息卡片**：`,
    itemsBlock,
    `5. **Footer 品牌落款**：${content.footer || "MERIDIAN 子午线 · By DAVYLAB"}`,
  ].join("\n");
}
