export type VisualStyleId =
  | "nocturne"
  | "swiss"
  | "risograph"
  | "cutpaper"
  | "blueprint"
  | "crosshatch"
  | "bloomberg"
  | "star_tabloid";

export type PaletteId =
  | "obsidian_cobalt"
  | "editorial_warm"
  | "emerald_luxury"
  | "riso_coral"
  | "titanium_violet"
  | "terracotta_sage"
  | "matcha_ink"
  | "velvet_rose";

export type AspectRatioId = "9:16" | "3:4" | "16:9";

export interface VisualStylePreset {
  id: VisualStyleId;
  name: string;
  enName: string;
  inspiration: string;
  desc: string;
}

export interface ColorPalettePreset {
  id: PaletteId;
  name: string;
  bg: string;
  surface: string;
  accent: string;
  accent2: string;
  text: string;
  muted: string;
  border: string;
}

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  width: number;
  height: number;
  usage: string;
}

export interface PublishBullet {
  tag: string;
  title: string;
  score: number;
}

export interface PublishContent {
  kicker: string;
  title: string;
  subtitle: string;
  bullets: PublishBullet[];
  footer: string;
  dateLabel: string;
}

export const VISUAL_STYLES: VisualStylePreset[] = [
  {
    id: "nocturne",
    name: "夜曲极客风",
    enName: "Nocturne Tech",
    inspiration: "vibe-knowledge-film",
    desc: "雷达轨道光环 + 扫描线 + 呼吸感数据进度条，适合科技/AI视频号",
  },
  {
    id: "swiss",
    name: "瑞士杂志编辑风",
    enName: "Swiss Editorial",
    inspiration: "International Typographic",
    desc: "报头粗黑双线 + 黄金网格排版 + 强烈字号对比，适合公众号深度洞察",
  },
  {
    id: "risograph",
    name: "孔版印刷风",
    enName: "Risograph Print",
    inspiration: "cth9191/animate",
    desc: "半调网点矩阵 + 双色套印错位叠色，极具小红书高审美艺术感",
  },
  {
    id: "cutpaper",
    name: "剪纸层叠风",
    enName: "Cut Paper",
    inspiration: "cth9191 + lemo-animi",
    desc: "多层卡纸波浪阴影 + 逐帧停格（On-Twos）动效节奏，立体温和",
  },
  {
    id: "blueprint",
    name: "等轴测蓝图风",
    enName: "Isometric Blueprint",
    inspiration: "cth9191 + Manim",
    desc: "精密坐标网格 + 等轴测线框几何 + 工程标尺，适合具身智能/算力拆解",
  },
  {
    id: "crosshatch",
    name: "钢笔排线手绘风",
    enName: "Crosshatch Ink",
    inspiration: "cth9191/animate",
    desc: "钢笔斜线排线纹理 + 双层手绘边框 + 知识手账感，适合人物/商业评论",
  },
  {
    id: "bloomberg",
    name: "金融情报终端风",
    enName: "Bloomberg Radar",
    inspiration: "Terminal Telemetry",
    desc: "顶部状态条 + 实时情报编号 + 多维热度柱状图，机构研报级专业感",
  },
  {
    id: "star_tabloid",
    name: "星光娱记杂志风",
    enName: "Star Tabloid",
    inspiration: "Vogue / Entertainment Weekly",
    desc: "舞台聚光扫光 + 闪耀星芒 + 爆/沸/热/瓜印章，专为娱乐八卦明星动态定制",
  },
];

export const COLOR_PALETTES: ColorPalettePreset[] = [
  {
    id: "obsidian_cobalt",
    name: "深海曜石",
    bg: "#090E1A",
    surface: "#121A2D",
    accent: "#3B82F6",
    accent2: "#38BDF8",
    text: "#F8FAFC",
    muted: "#94A3B8",
    border: "rgba(148, 163, 184, 0.22)",
  },
  {
    id: "editorial_warm",
    name: "羊皮纸墨韵",
    bg: "#F6F2EA",
    surface: "#FFFFFF",
    accent: "#B91C1C",
    accent2: "#D97706",
    text: "#18181B",
    muted: "#57534E",
    border: "rgba(24, 24, 27, 0.14)",
  },
  {
    id: "emerald_luxury",
    name: "翡翠黑金",
    bg: "#071A15",
    surface: "#0F2B23",
    accent: "#10B981",
    accent2: "#EAB308",
    text: "#ECFDF5",
    muted: "#86EFAC",
    border: "rgba(16, 185, 129, 0.24)",
  },
  {
    id: "riso_coral",
    name: "孔版珊瑚蓝",
    bg: "#FFF7ED",
    surface: "#FFFFFF",
    accent: "#F43F5E",
    accent2: "#1D4ED8",
    text: "#1E1B4B",
    muted: "#64748B",
    border: "rgba(30, 27, 75, 0.14)",
  },
  {
    id: "titanium_violet",
    name: "钛灰极光",
    bg: "#111118",
    surface: "#1B1B27",
    accent: "#8B5CF6",
    accent2: "#22D3EE",
    text: "#F4F4F5",
    muted: "#A1A1AA",
    border: "rgba(139, 92, 246, 0.26)",
  },
  {
    id: "terracotta_sage",
    name: "赤陶暖砂",
    bg: "#F4ECE1",
    surface: "#FBF7F0",
    accent: "#C2410C",
    accent2: "#4D7C0F",
    text: "#292524",
    muted: "#78716C",
    border: "rgba(41, 37, 36, 0.15)",
  },
  {
    id: "matcha_ink",
    name: "京都抹茶",
    bg: "#ECF1E8",
    surface: "#F8FAF6",
    accent: "#2F5D50",
    accent2: "#B45309",
    text: "#1C2520",
    muted: "#526058",
    border: "rgba(47, 93, 80, 0.18)",
  },
  {
    id: "velvet_rose",
    name: "绯红丝绒金",
    bg: "#160912",
    surface: "#24101E",
    accent: "#F43F5E",
    accent2: "#FBBF24",
    text: "#FFF1F2",
    muted: "#FDA4AF",
    border: "rgba(244, 63, 94, 0.28)",
  },
];

export const ASPECT_RATIOS: AspectRatioPreset[] = [
  { id: "9:16", label: "9:16 竖屏视频", width: 720, height: 1280, usage: "微信视频号 / 抖音" },
  { id: "3:4", label: "3:4 图文封面", width: 900, height: 1200, usage: "小红书 / 信息长图" },
  { id: "16:9", label: "16:9 横屏宽幅", width: 1280, height: 720, usage: "公众号头图 / B站" },
];

export function getStylePreset(id: VisualStyleId): VisualStylePreset {
  return VISUAL_STYLES.find((s) => s.id === id) || VISUAL_STYLES[0];
}

export function getPalettePreset(id: PaletteId): ColorPalettePreset {
  return COLOR_PALETTES.find((p) => p.id === id) || COLOR_PALETTES[0];
}

export function getAspectPreset(id: AspectRatioId): AspectRatioPreset {
  return ASPECT_RATIOS.find((r) => r.id === id) || ASPECT_RATIOS[0];
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = "";
  for (const ch of chars) {
    if (ch === "\n") {
      lines.push(current);
      current = "";
      continue;
    }
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && chars.join("").length > lines.join("").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + "…";
  }
  return lines;
}

function drawStyleBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: VisualStyleId,
  p: ColorPalettePreset,
  t: number
) {
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, w, h);

  if (style === "nocturne") {
    // 顶部光晕 + 雷达轨道环
    const grad = ctx.createRadialGradient(w * 0.8, h * 0.16, 20, w * 0.8, h * 0.16, w * 0.72);
    grad.addColorStop(0, `${p.accent}44`);
    grad.addColorStop(0.55, `${p.accent2}16`);
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = `${p.accent2}33`;
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(w * 0.86, h * 0.14, 70 * i + Math.sin(t * Math.PI * 2) * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 微妙扫描线
    ctx.fillStyle = `${p.accent}09`;
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 1);
    }
    ctx.restore();
  } else if (style === "swiss") {
    // 左侧粗色带 + 精密排版细线
    ctx.fillStyle = p.accent;
    ctx.fillRect(0, 0, 18, h);
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(56, 82);
    ctx.lineTo(w - 56, 82);
    ctx.moveTo(56, 88);
    ctx.lineTo(w - 56, 88);
    ctx.stroke();
  } else if (style === "risograph") {
    // 孔版半调网点 + 错位双色圆斑
    ctx.save();
    ctx.fillStyle = `${p.accent}24`;
    ctx.beginPath();
    ctx.arc(w * 0.84, h * 0.14, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `${p.accent2}20`;
    ctx.beginPath();
    ctx.arc(w * 0.84 - 16, h * 0.14 + 14, w * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `${p.accent2}26`;
    for (let x = 28; x < w; x += 26) {
      for (let y = 28; y < h; y += 26) {
        if ((x + y) % 52 === 0) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  } else if (style === "cutpaper") {
    // 多层剪纸波浪卡纸 + 柔和纸张投影
    ctx.save();
    const layers = [
      { yBase: h * 0.78, color: `${p.accent2}22`, amp: 24, phase: 0 },
      { yBase: h * 0.86, color: `${p.accent}28`, amp: 18, phase: 1.8 },
    ];
    for (const layer of layers) {
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = -6;
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y = layer.yBase + Math.sin(x * 0.01 + layer.phase + t * 2) * layer.amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (style === "blueprint") {
    // 工程蓝图坐标网 + 等轴测立方体线框
    ctx.save();
    ctx.strokeStyle = `${p.accent}1C`;
    ctx.lineWidth = 1;
    const step = 36;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // 等轴测六边形线框装饰
    const cx = w * 0.85;
    const cy = h * 0.16;
    const rad = 64;
    ctx.strokeStyle = `${p.accent2}66`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 6 + t * 0.4;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  } else if (style === "crosshatch") {
    // 钢笔排线阴影 + 双层手绘外框
    ctx.save();
    ctx.strokeStyle = `${p.text}12`;
    ctx.lineWidth = 1;
    for (let i = -h; i < w; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h * 0.35, h);
      ctx.stroke();
    }
    ctx.strokeStyle = p.text;
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.lineWidth = 1;
    ctx.strokeRect(31, 31, w - 62, h - 62);
    ctx.restore();
  } else if (style === "bloomberg") {
    // 顶部金融终端状态栏
    ctx.fillStyle = p.surface;
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = p.accent;
    ctx.fillRect(0, 52, w, 3);
    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.fillStyle = p.accent2;
    ctx.fillText("MERIDIAN TERMINAL // LIVE INTELLIGENCE BY DAVYLAB", 44, 33);
  } else if (style === "star_tabloid") {
    // 舞台聚光扫光 + 顶部娱记头版条幅 + 闪耀四角星芒
    ctx.save();
    const beam1 = ctx.createRadialGradient(w * 0.18, 0, 10, w * 0.28, h * 0.35, w * 0.72);
    beam1.addColorStop(0, `${p.accent}38`);
    beam1.addColorStop(1, "transparent");
    ctx.fillStyle = beam1;
    ctx.fillRect(0, 0, w, h);

    const beam2 = ctx.createRadialGradient(w * 0.86, h * 0.12, 10, w * 0.82, h * 0.28, w * 0.6);
    beam2.addColorStop(0, `${p.accent2}30`);
    beam2.addColorStop(1, "transparent");
    ctx.fillStyle = beam2;
    ctx.fillRect(0, 0, w, h);

    // 顶部丝绒杂志条幅
    ctx.fillStyle = p.accent;
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 14px 'Inter', 'PingFang SC', sans-serif";
    ctx.fillText("★  STAR TABLOID  ·  娱乐八卦明星动态头版速报  ·  MERIDIAN BY DAVYLAB  ★", 36, 28);

    // 动态闪烁四角星芒
    const stars: Array<[number, number, number]> = [
      [w * 0.88, h * 0.14, 14 + Math.sin(t * Math.PI * 4) * 3],
      [w * 0.82, h * 0.21, 8 + Math.cos(t * Math.PI * 4) * 2],
      [w * 0.1, h * 0.88, 11 + Math.sin(t * Math.PI * 3) * 2.5],
    ];
    for (const [sx, sy, sr] of stars) {
      ctx.fillStyle = p.accent2;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.quadraticCurveTo(sx, sy, sx + sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + sr);
      ctx.quadraticCurveTo(sx, sy, sx - sr, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - sr);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

export function renderRadarFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  content: PublishContent,
  styleId: VisualStyleId,
  paletteId: PaletteId,
  rawProgress: number
): void {
  const p = getPalettePreset(paletteId);
  // 剪纸风采用 lemo-animi 逐帧停格（on-twos）节拍
  const progress =
    styleId === "cutpaper"
      ? Math.round(rawProgress * 18) / 18
      : Math.max(0, Math.min(1, rawProgress));

  const isWide = width > height;
  const padX = isWide ? 64 : 56;
  const topStart = styleId === "bloomberg" || styleId === "star_tabloid" ? 80 : 64;

  ctx.save();
  drawStyleBackdrop(ctx, width, height, styleId, p, progress);

  // 1. Kicker / Badge
  const kickerAnim = easeOutCubic(progress * 3.2);
  ctx.save();
  ctx.globalAlpha = kickerAnim;
  const kickerText = content.kicker.toUpperCase() || "WHIMSY-BOX RADAR";
  ctx.font = "700 17px 'Inter', 'PingFang SC', sans-serif";
  const kw = ctx.measureText(kickerText).width + 28;
  drawRoundedRect(ctx, padX, topStart + (1 - kickerAnim) * 14, kw, 34, 999);
  ctx.fillStyle = `${p.accent}26`;
  ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = p.accent;
  ctx.fillText(kickerText, padX + 14, topStart + 23 + (1 - kickerAnim) * 14);

  // 右上角日期
  ctx.fillStyle = p.muted;
  ctx.font = "600 15px 'JetBrains Mono', monospace";
  const dateW = ctx.measureText(content.dateLabel).width;
  ctx.fillText(content.dateLabel, width - padX - dateW, topStart + 22);
  ctx.restore();

  // 2. 主标题
  const titleAnim = easeOutCubic((progress - 0.08) * 3.0);
  const titleFontSize = isWide ? 44 : 48;
  ctx.save();
  ctx.globalAlpha = titleAnim;
  ctx.fillStyle = p.text;
  ctx.font = `800 ${titleFontSize}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  const titleLines = wrapLines(ctx, content.title || "全球与中美 AI 热点情报速报", width - padX * 2, 2);
  let cursorY = topStart + 92 + (1 - titleAnim) * 20;
  for (const line of titleLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += titleFontSize * 1.24;
  }

  // 副标题
  ctx.fillStyle = p.muted;
  ctx.font = "500 21px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  const subLines = wrapLines(ctx, content.subtitle || "", width - padX * 2, 2);
  cursorY += 6;
  for (const sLine of subLines) {
    ctx.fillText(sLine, padX, cursorY);
    cursorY += 30;
  }
  ctx.restore();

  // 分割装饰线
  const lineAnim = easeOutCubic((progress - 0.16) * 3.0);
  ctx.fillStyle = p.accent;
  ctx.fillRect(padX, cursorY + 10, (width - padX * 2) * lineAnim, 3);
  cursorY += 34;

  // 3. 核心情报条目卡片（支持多条动画入场 + 热度条增长）
  const bullets = content.bullets.slice(0, isWide ? 3 : 5);
  const availH = height - cursorY - 94;
  const gap = isWide ? 14 : 18;
  const cardH = Math.min(isWide ? 116 : 148, Math.max(84, (availH - gap * (bullets.length - 1)) / Math.max(1, bullets.length)));

  bullets.forEach((b, idx) => {
    const startT = 0.22 + idx * 0.11;
    const anim = easeOutCubic((progress - startT) * 3.2);
    if (anim <= 0.01) return;

    const y = cursorY + idx * (cardH + gap) + (1 - anim) * 24;
    ctx.save();
    ctx.globalAlpha = anim;

    // 卡片底色
    drawRoundedRect(ctx, padX, y, width - padX * 2, cardH, styleId === "swiss" ? 4 : 14);
    ctx.fillStyle = p.surface;
    ctx.fill();
    ctx.strokeStyle = p.border;
    ctx.lineWidth = styleId === "crosshatch" ? 1.8 : 1.2;
    ctx.stroke();

    // 左侧序号徽标
    const badgeSize = isWide ? 42 : 46;
    drawRoundedRect(ctx, padX + 18, y + (cardH - badgeSize) / 2, badgeSize, badgeSize, 10);
    ctx.fillStyle = idx === 0 ? p.accent : `${p.accent2}28`;
    ctx.fill();
    ctx.fillStyle = idx === 0 ? "#FFFFFF" : p.accent2;
    ctx.font = "800 20px 'JetBrains Mono', monospace";
    const numStr = String(idx + 1).padStart(2, "0");
    const nw = ctx.measureText(numStr).width;
    ctx.fillText(numStr, padX + 18 + (badgeSize - nw) / 2, y + (cardH + 14) / 2);

    // 右侧标题与标签
    const textX = padX + 82;
    const textW = width - padX * 2 - 110;
    ctx.fillStyle = p.accent;
    ctx.font = "700 14px 'PingFang SC', sans-serif";
    ctx.fillText(b.tag || "热点情报", textX, y + 30);

    // 星光娱记杂志风专属「爆 / 沸 / 热 / 瓜 / 新」角标印章
    if (styleId === "star_tabloid") {
      const stamps = ["爆", "沸", "热", "瓜", "新"];
      const stLabel = stamps[idx % stamps.length];
      const stX = width - padX - 42;
      const stY = y + 14;
      drawRoundedRect(ctx, stX, stY, 26, 24, 6);
      ctx.fillStyle = idx === 0 ? "#E11D48" : idx === 1 ? "#F97316" : p.accent2;
      ctx.fill();
      ctx.fillStyle = idx <= 1 ? "#FFFFFF" : "#18181B";
      ctx.font = "800 13px 'PingFang SC', sans-serif";
      ctx.fillText(stLabel, stX + 6.5, stY + 17);
    }

    ctx.fillStyle = p.text;
    ctx.font = `700 ${isWide ? 21 : 23}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
    const bLines = wrapLines(ctx, b.title, textW, 2);
    bLines.forEach((bl, li) => {
      ctx.fillText(bl, textX, y + 60 + li * 28);
    });

    // 底部动态热度条
    const barY = y + cardH - 18;
    const barW = textW * 0.72;
    ctx.fillStyle = `${p.muted}2A`;
    drawRoundedRect(ctx, textX, barY, barW, 6, 999);
    ctx.fill();

    const scoreRatio = Math.max(0.18, Math.min(1, (b.score || 75) / 100));
    const fillW = barW * scoreRatio * easeOutCubic((progress - startT - 0.06) * 2.6);
    const barGrad = ctx.createLinearGradient(textX, barY, textX + barW, barY);
    barGrad.addColorStop(0, p.accent);
    barGrad.addColorStop(1, p.accent2);
    ctx.fillStyle = barGrad;
    drawRoundedRect(ctx, textX, barY, Math.max(8, fillW), 6, 999);
    ctx.fill();

    ctx.fillStyle = p.muted;
    ctx.font = "700 13px 'JetBrains Mono', monospace";
    ctx.fillText(`${(b.score || 80).toFixed(1)}`, textX + barW + 12, barY + 7);

    ctx.restore();
  });

  // 4. 底部 MERIDIAN 子午线品牌徽标与落款
  const footerY = height - 38;
  ctx.save();
  const lx = padX;
  const ly = footerY - 17;
  drawRoundedRect(ctx, lx, ly, 22, 22, 6);
  ctx.fillStyle = "#0F1F44";
  ctx.fill();
  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(lx + 11, ly + 11, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(lx + 11, ly + 11, 3.2, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#FBBF24";
  ctx.beginPath();
  ctx.arc(lx + 15.5, ly + 6.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = p.muted;
  ctx.font = "600 15px 'Inter', 'PingFang SC', sans-serif";
  ctx.fillText(content.footer || "MERIDIAN 子午线 · By DAVYLAB", padX + 30, footerY);

  const styleTag = `${getStylePreset(styleId).enName} · ${p.name}`;
  const stW = ctx.measureText(styleTag).width;
  ctx.fillText(styleTag, width - padX - stW, footerY);

  ctx.restore();
}

export function exportPosterPng(canvas: HTMLCanvasElement, filename: string): void {
  const url = canvas.toDataURL("image/png", 1.0);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function recordAnimatedVideo(
  canvas: HTMLCanvasElement,
  renderAtProgress: (progress: number) => void,
  durationMs: number,
  filename: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
    throw new Error("当前浏览器不支持 Canvas MediaRecorder 视频录制，请使用新版 Chrome / Edge。");
  }

  const stream = canvas.captureStream(30);
  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : undefined
  );

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      resolve();
    };
    recorder.onerror = (e) => reject(e);
  });

  recorder.start();
  const startTs = performance.now();

  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      const elapsed = now - startTs;
      // 前 70% 播放入场动画，后 30% 定格展示便于观众阅读
      const norm = Math.min(1, elapsed / durationMs);
      const animP = Math.min(1, norm / 0.72);
      renderAtProgress(animP);
      onProgress?.(Math.round(norm * 100));
      if (elapsed < durationMs) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  await done;
}

export function downloadTextFile(content: string, filename: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 融合 whystrohm/shotkit 标准：导出可执行分镜 JSON（支持 Midjourney/Flux/Veo/Kling/Seedance） */
export function buildShotKitJson(
  content: PublishContent,
  styleId: VisualStyleId,
  paletteId: PaletteId,
  ratioId: AspectRatioId
): string {
  const style = getStylePreset(styleId);
  const palette = getPalettePreset(paletteId);
  const ratio = getAspectPreset(ratioId);
  const shots = [
    {
      shot_id: "S01_HOOK",
      duration_sec: 3,
      camera: "Slow push-in, kinetic typography title reveal",
      visual_prompt: `${style.enName} aesthetic, palette ${palette.bg} / ${palette.accent} / ${palette.accent2}, bold headline "${content.title}", clean editorial composition, aspect ratio ${ratio.id}`,
      narration: content.title,
    },
    ...content.bullets.slice(0, 5).map((b, i) => ({
      shot_id: `S0${i + 2}_ITEM`,
      duration_sec: 4,
      camera: styleId === "cutpaper" ? "Stop-motion on-twos slide" : "Smooth lateral pan with animated data bar",
      visual_prompt: `${style.enName} data card for "${b.title}" (${b.tag}), heat score ${b.score.toFixed(1)}, matching palette ${palette.name}`,
      narration: `${b.tag}方面：${b.title}`,
    })),
    {
      shot_id: "S_OUTRO",
      duration_sec: 2.5,
      camera: "Hold & brand lockup",
      visual_prompt: `Minimalist outro card "${content.footer}" in ${style.enName}`,
      narration: "关注获取每日全球与中美 AI 热点追踪。",
    },
  ];
  return JSON.stringify(
    {
      schema: "shotkit.storyboard.v1",
      generator: "Whimsy-Box Publish Center",
      style: style.enName,
      palette: palette.name,
      aspect_ratio: ratio.id,
      resolution: `${ratio.width}x${ratio.height}`,
      shots,
    },
    null,
    2
  );
}

/** 融合 remotion-dev/remotion 标准：导出可直接编译渲染的 Remotion TSX 工程组件 */
export function buildRemotionTsx(
  content: PublishContent,
  styleId: VisualStyleId,
  paletteId: PaletteId,
  ratioId: AspectRatioId
): string {
  const palette = getPalettePreset(paletteId);
  const ratio = getAspectPreset(ratioId);
  const bulletsJson = JSON.stringify(content.bullets.slice(0, 5), null, 2);
  return `import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

// Generated by Whimsy-Box Publish Center (${styleId} / ${palette.name} / ${ratio.width}x${ratio.height})
const BULLETS = ${bulletsJson};

export const WhimsyRadarVideo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleOpacity = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "${palette.bg}",
        color: "${palette.text}",
        padding: 56,
        fontFamily: "Inter, 'PingFang SC', sans-serif",
      }}
    >
      <div style={{ color: "${palette.accent}", fontWeight: 700, fontSize: 20 }}>
        ${content.kicker} · ${content.dateLabel}
      </div>
      <h1 style={{ fontSize: 48, marginTop: 18, opacity: titleOpacity }}>
        ${content.title.replace(/"/g, '\\"')}
      </h1>
      <p style={{ fontSize: 22, color: "${palette.muted}", marginBottom: 32 }}>
        ${content.subtitle.replace(/"/g, '\\"')}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {BULLETS.map((item, idx) => {
          const s = spring({ frame: frame - (16 + idx * 10), fps, config: { damping: 14 } });
          return (
            <div
              key={idx}
              style={{
                background: "${palette.surface}",
                border: "1px solid ${palette.border}",
                borderRadius: 14,
                padding: "20px 24px",
                transform: \`translateY(\${(1 - s) * 28}px)\`,
                opacity: s,
              }}
            >
              <div style={{ color: "${palette.accent2}", fontSize: 15, fontWeight: 700 }}>{item.tag}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>{item.title}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
`;
}

/** 融合 ManimCommunity/manim 标准：导出可本地 `manim -pqh` 渲染的 Python 动画脚本 */
export function buildManimPy(
  content: PublishContent,
  styleId: VisualStyleId,
  paletteId: PaletteId
): string {
  const palette = getPalettePreset(paletteId);
  const bulletLines = content.bullets
    .slice(0, 5)
    .map((b, i) => `            ("${String(i + 1).padStart(2, "0")}", ${JSON.stringify(b.tag)}, ${JSON.stringify(b.title)}, ${b.score.toFixed(1)}),`)
    .join("\n");

  return `from manim import *

# Generated by Whimsy-Box Publish Center (${styleId} / ${palette.name})
# Run: manim -pqh whimsy_radar_scene.py WhimsyRadarScene

class WhimsyRadarScene(Scene):
    def construct(self):
        self.camera.background_color = "${palette.bg}"

        kicker = Text(${JSON.stringify(content.kicker)}, font_size=22, color="${palette.accent}")
        title = Text(${JSON.stringify(content.title)}, font_size=36, color="${palette.text}", weight=BOLD)
        header = VGroup(kicker, title).arrange(DOWN, aligned_edge=LEFT, buff=0.2).to_edge(UP, buff=0.6)

        self.play(FadeIn(kicker, shift=UP * 0.2), Write(title))

        items = [
${bulletLines}
        ]
        cards = VGroup()
        for num, tag, text, score in items:
            row = Text(f"[{num}] {tag} | {text[:32]} ({score})", font_size=22, color="${palette.text}")
            cards.add(row)
        cards.arrange(DOWN, aligned_edge=LEFT, buff=0.35).next_to(header, DOWN, buff=0.6)

        self.play(LaggedStart(*[FadeIn(c, shift=RIGHT * 0.3) for c in cards], lag_ratio=0.25))
        self.wait(2.5)
`;
}

export function buildPublishMarkdown(content: PublishContent): string {
  const lines = [
    `# ${content.title}`,
    "",
    `> ${content.kicker} ｜ ${content.dateLabel}`,
    `> ${content.subtitle}`,
    "",
    "## 核心情报要点",
    "",
    ...content.bullets.map(
      (b, idx) => `${idx + 1}. **[${b.tag}]** ${b.title}（热度指数 \`${b.score.toFixed(1)}\`）`
    ),
    "",
    "---",
    `*${content.footer}*`,
  ];
  return lines.join("\n");
}
