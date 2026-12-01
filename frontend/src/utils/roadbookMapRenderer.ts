import type { RawItem } from "../types/api";
import { getPlatformLabel } from "./exportBrief";
import { getPalettePreset, type PaletteId } from "./visualThemes";

export type RoadbookVehicle = "plane" | "shuttle" | "robot" | "pulse";

export type RoadbookLandmark =
  | "golden_gate"
  | "beijing"
  | "shanghai"
  | "jiangnan"
  | "new_york"
  | "tokyo"
  | "robot_lab"
  | "oil_rig"
  | "cinema_stage"
  | "finance_tower";

export interface RoadbookNode {
  time: string;
  location: string;
  actor: string;
  content: string;
  tag: string;
  x: number; // 0.14 .. 0.86
  y: number; // 0.24 .. 0.78
  landmark: RoadbookLandmark;
}

export interface RoadbookMapContent {
  title: string;
  subtitle: string;
  signature: string;
  summaryBadge: string;
  disclaimer: string;
  vehicle: RoadbookVehicle;
  nodes: RoadbookNode[];
}

interface GeoRule {
  keywords: string[];
  location: string;
  landmark: RoadbookLandmark;
  westBias: number; // 0 = west (US/EU), 1 = east (CN/Asia)
}

const GEO_RULES: GeoRule[] = [
  { keywords: ["硅谷", "旧金山", "openai", "anthropic", "google", "meta", "apple", "nvidia", "英伟达", "tesla", "特斯拉", "figure", "techcrunch", "robot report", "stanford"], location: "旧金山 · 硅谷", landmark: "golden_gate", westBias: 0.1 },
  { keywords: ["纽约", "华尔街", "美股", "纳斯达克", "美联储", "美国", "波士顿"], location: "纽约 · 华尔街", landmark: "new_york", westBias: 0.22 },
  { keywords: ["油田", "石油", "石化", "能源", "大庆", "渤海", "矿山", "工厂"], location: "能源产业基地", landmark: "oil_rig", westBias: 0.55 },
  { keywords: ["浙江", "温州", "湿地", "杭州", "西湖", "宁波", "苏州", "南京", "江南", "宇树", "unitree", "deepseek", "阿里", "通义"], location: "浙江 · 江南", landmark: "jiangnan", westBias: 0.72 },
  { keywords: ["上海", "张江", "浦东", "虹桥", "智元", "b站", "bilibili", "哔哩哔哩", "商汤", "minimax"], location: "上海 · 魔都", landmark: "shanghai", westBias: 0.82 },
  { keywords: ["深圳", "广州", "大湾区", "香港", "港股", "华为", "昇腾", "腾讯", "优必选", "比亚迪"], location: "深圳 · 大湾区", landmark: "finance_tower", westBias: 0.76 },
  { keywords: ["北京", "中关村", "智谱", "百度", "文心", "字节", "豆包", "kimi", "工信部", "央行"], location: "北京", landmark: "beijing", westBias: 0.64 },
  { keywords: ["东京", "日本", "首尔", "韩国", "三星", "任天堂"], location: "东京 · 东亚", landmark: "tokyo", westBias: 0.92 },
];

const KNOWN_ACTORS = [
  "OpenAI", "Anthropic", "NVIDIA", "英伟达", "Tesla", "特斯拉", "Optimus", "Figure",
  "Google", "DeepMind", "Meta", "微软", "苹果", "HuggingFace", "DeepSeek", "深度求索",
  "宇树科技", "宇树", "智元机器人", "智元", "优必选", "华为", "阿里", "通义",
  "字节跳动", "豆包", "腾讯", "百度", "智谱", "Kimi", "小米", "比亚迪", "B站",
  "Robot Report", "央行", "美联储", "马斯克", "雷军", "黄仁勋",
];

function formatNodeTime(iso: string | null): string {
  if (!iso) {
    const now = new Date();
    return `${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")} ${String(
      now.getHours()
    ).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "今日";
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(
    d.getHours()
  ).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function guessActor(title: string, summary: string, fallback: string): string {
  const combined = `${title} ${summary}`;
  const lower = combined.toLowerCase();
  for (const entity of KNOWN_ACTORS) {
    if (lower.includes(entity.toLowerCase())) {
      return entity;
    }
  }
  const bookMatch = title.match(/[《「“]([^》」”]{2,12})[》」”]/);
  if (bookMatch) return bookMatch[1];
  const cnLead = title.match(/^([\u4e00-\u9fffA-Za-z0-9]{2,6})(?:发布|宣布|回应|推出|官宣|曝光|拿下|突破|暴涨|大跌|获)/);
  if (cnLead) return cnLead[1];
  return fallback;
}

function pickThematicZone(item: RawItem, idx: number): { location: string; landmark: RoadbookLandmark; westBias: number } {
  const txt = `${item.title} ${item.summary} ${item.sub_sector || ""} ${item.category}`.toLowerCase();
  if (txt.includes("机器人") || txt.includes("具身") || txt.includes("humanoid") || txt.includes("robot")) {
    return { location: item.region === "US" ? "硅谷 · 具身实验室" : "中国 · 具身智造谷", landmark: "robot_lab", westBias: item.region === "US" ? 0.16 : 0.72 };
  }
  if (txt.includes("油田") || txt.includes("能源") || txt.includes("工业")) {
    return { location: "能源产业基地", landmark: "oil_rig", westBias: 0.56 };
  }
  if (item.category.includes("娱乐") || item.platform === "bilibili" || txt.includes("电影") || txt.includes("综艺") || txt.includes("宇宙")) {
    return { location: "星光文娱港", landmark: "cinema_stage", westBias: 0.48 };
  }
  if (item.category.includes("财经") || txt.includes("融资") || txt.includes("股市") || txt.includes("商业")) {
    return { location: "金融商业中心", landmark: "finance_tower", westBias: 0.62 };
  }
  if (item.category.includes("科技") || item.sub_sector || txt.includes("ai")) {
    return { location: "AI 创客星岛", landmark: "robot_lab", westBias: 0.36 };
  }
  const defaults: Array<{ location: string; landmark: RoadbookLandmark; westBias: number }> = [
    { location: "前沿观察站", landmark: "golden_gate", westBias: 0.2 },
    { location: "创意文化湾", landmark: "cinema_stage", westBias: 0.42 },
    { location: "江南生态港", landmark: "jiangnan", westBias: 0.64 },
    { location: "都市热点城", landmark: "shanghai", westBias: 0.8 },
  ];
  return defaults[idx % defaults.length];
}

// 5 个大跨度 S 型风景观光锚点，彻底杜绝站点重叠
const SCENIC_SLOTS: Array<[number, number]> = [
  [0.19, 0.56],
  [0.36, 0.34],
  [0.52, 0.64],
  [0.69, 0.36],
  [0.83, 0.58],
];

export function extractRoadbookNodesFromItems(items: RawItem[]): RoadbookNode[] {
  const rawList = items.slice(0, 5).map((item, idx) => {
    const combined = `${item.title} ${item.summary} ${item.platform}`.toLowerCase();
    let location = "";
    let landmark: RoadbookLandmark = "beijing";
    let westBias = 0.5;

    for (const rule of GEO_RULES) {
      if (rule.keywords.some((kw) => combined.includes(kw))) {
        location = rule.location;
        landmark = rule.landmark;
        westBias = rule.westBias;
        break;
      }
    }

    if (!location) {
      const zone = pickThematicZone(item, idx);
      location = zone.location;
      landmark = zone.landmark;
      westBias = zone.westBias;
    } else if (
      (combined.includes("机器人") || combined.includes("具身") || combined.includes("humanoid")) &&
      landmark !== "oil_rig"
    ) {
      landmark = "robot_lab";
    }

    const platLabel = getPlatformLabel(item.platform);
    const actor = guessActor(item.title, item.summary, platLabel);
    const tag = [item.region, item.sub_sector || item.category || platLabel]
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ");

    return {
      time: formatNodeTime(item.published_at || item.fetched_at),
      location,
      actor,
      content: item.title,
      tag,
      landmark,
      westBias,
    };
  });

  // 按西 -> 东微排序后，均匀分配到 5 个黄金观光点位，保证画面舒展饱满
  const sorted = [...rawList].sort((a, b) => a.westBias - b.westBias);
  const count = sorted.length;
  const pickSlot = (i: number): [number, number] => {
    if (count === 1) return [0.5, 0.52];
    if (count === 2) return i === 0 ? [0.26, 0.54] : [0.74, 0.48];
    if (count === 3) return ([ [0.22, 0.56], [0.5, 0.36], [0.78, 0.56] ] as Array<[number, number]>)[i];
    if (count === 4) return ([ [0.2, 0.56], [0.41, 0.34], [0.62, 0.62], [0.81, 0.42] ] as Array<[number, number]>)[i];
    return SCENIC_SLOTS[i % SCENIC_SLOTS.length];
  };

  return sorted.map((n, i) => {
    const [x, y] = pickSlot(i);
    return {
      time: n.time,
      location: n.location,
      actor: n.actor,
      content: n.content,
      tag: n.tag,
      x,
      y,
      landmark: n.landmark,
    };
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/** 生成有机手剪纸艺浮岛海岸线路径 */
function traceOrganicIslandPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  offsetY = 0
) {
  const steps = 96;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wobble =
      1 +
      0.055 * Math.sin(theta * 3 + 0.4) +
      0.038 * Math.cos(theta * 5 - 0.9) +
      0.022 * Math.sin(theta * 7 + 1.5);
    const px = cx + Math.cos(theta) * rx * wobble;
    const py = cy + offsetY + Math.sin(theta) * ry * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawPaperCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  fill: string,
  stroke: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.shadowColor = "rgba(0,0,0,0.06)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-40, 12);
  ctx.quadraticCurveTo(-44, -2, -26, -4);
  ctx.quadraticCurveTo(-20, -24, -2, -21);
  ctx.quadraticCurveTo(14, -28, 25, -8);
  ctx.quadraticCurveTo(44, -6, 40, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFlyingBird(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-7, 2);
  ctx.quadraticCurveTo(-3, -4, 0, 1);
  ctx.quadraticCurveTo(3, -4, 7, 2);
  ctx.stroke();
  ctx.restore();
}

function drawTreeCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  dark: boolean
) {
  const offsets: Array<[number, number, number, string]> = [
    [-9, 3, 0.82, dark ? "#0F766E" : "#3E6B5C"],
    [8, 4, 0.78, dark ? "#115E59" : "#2F5D50"],
    [0, -2, 1.0, dark ? "#14B8A6" : "#4E826E"],
  ];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  for (const [ox, oy, ts, col] of offsets) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(ts, ts);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.ellipse(2, 7, 9, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(-9, -2);
    ctx.lineTo(9, -2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(-10, 6);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fill();
    // 微缩积雪/高光点
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(-3, -12);
    ctx.lineTo(3, -12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawMountainRange(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, dark: boolean) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const peaks: Array<[number, number, number, number]> = [
    [-58, 12, 46, 52],
    [48, 16, 42, 44],
    [-4, 18, 62, 74],
  ];
  for (const [px, py, hw, h] of peaks) {
    // 背阴面
    ctx.fillStyle = dark ? "#334155" : "#C9C5C0";
    ctx.beginPath();
    ctx.moveTo(px - hw, py);
    ctx.lineTo(px, py - h);
    ctx.lineTo(px + hw, py);
    ctx.closePath();
    ctx.fill();
    // 向阳面
    ctx.fillStyle = dark ? "#475569" : "#E7E2DC";
    ctx.beginPath();
    ctx.moveTo(px - hw, py);
    ctx.lineTo(px, py - h);
    ctx.lineTo(px - hw * 0.08, py);
    ctx.closePath();
    ctx.fill();
    // 锯齿雪冠
    ctx.fillStyle = dark ? "#94A3B8" : "#FFFFFF";
    ctx.beginPath();
    ctx.moveTo(px, py - h);
    ctx.lineTo(px - hw * 0.34, py - h * 0.62);
    ctx.lineTo(px - hw * 0.12, py - h * 0.7);
    ctx.lineTo(px + hw * 0.06, py - h * 0.58);
    ctx.lineTo(px + hw * 0.32, py - h * 0.66);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 10 套高辨识度卡通实物与标志性建筑剪影绘制器 */
function drawIconicLandmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  landmark: RoadbookLandmark,
  accent: string,
  accent2: string,
  isActive: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  const s = isActive ? 1.18 : 1.0;
  ctx.scale(s, s);

  // 柔和纸艺投影底座
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 10, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 激活时的彩色双层脉冲光环
  if (isActive) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 9, 28, 11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `${accent}1E`;
    ctx.fill();
  }

  const ink = "#1E293B";

  if (landmark === "golden_gate") {
    // 旧金山金门大桥剪影
    ctx.strokeStyle = "#DC2626";
    ctx.fillStyle = "#DC2626";
    ctx.lineWidth = 2.4;
    // 桥面
    ctx.fillRect(-24, 2, 48, 4);
    // 左右双塔
    ctx.fillRect(-14, -22, 4.5, 28);
    ctx.fillRect(10, -22, 4.5, 28);
    ctx.fillRect(-15, -14, 6.5, 2.5);
    ctx.fillRect(9, -14, 6.5, 2.5);
    // 悬索主缆
    ctx.beginPath();
    ctx.moveTo(-24, 2);
    ctx.quadraticCurveTo(-18, -8, -12, -20);
    ctx.quadraticCurveTo(0, 0, 12, -20);
    ctx.quadraticCurveTo(18, -8, 24, 2);
    ctx.stroke();
  } else if (landmark === "beijing") {
    // 北京红墙飞檐 / 天坛剪影
    ctx.fillStyle = "#E11D48";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.fillRect(-16, -4, 32, 13);
    ctx.strokeRect(-16, -4, 32, 13);
    // 拱门
    ctx.fillStyle = "#FEF3C7";
    ctx.beginPath();
    ctx.arc(0, 9, 5, Math.PI, 0);
    ctx.fill();
    // 双层琉璃飞檐屋顶
    ctx.fillStyle = "#1D4ED8";
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.quadraticCurveTo(-10, -8, -13, -14);
    ctx.lineTo(13, -14);
    ctx.quadraticCurveTo(10, -8, 22, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(0, -25);
    ctx.lineTo(14, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 宝顶
    ctx.beginPath();
    ctx.arc(0, -26, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (landmark === "shanghai") {
    // 上海东方明珠 + 浦东摩天楼剪影
    ctx.fillStyle = "#94A3B8";
    ctx.fillRect(8, -12, 10, 21);
    ctx.fillStyle = "#CBD5E1";
    ctx.fillRect(-19, -8, 8, 17);
    // 东方明珠塔身
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-7, 9);
    ctx.lineTo(-1, -18);
    ctx.moveTo(7, 9);
    ctx.lineTo(1, -18);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -32);
    ctx.stroke();
    // 下大球 + 上小球
    ctx.fillStyle = "#F43F5E";
    ctx.beginPath();
    ctx.arc(0, -1, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FB7185";
    ctx.beginPath();
    ctx.arc(0, -16, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (landmark === "jiangnan") {
    // 江南水乡拱桥 + 宝塔 + 小舟剪影
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.ellipse(0, 8, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // 石拱桥
    ctx.fillStyle = "#F5F5F4";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-18, 7);
    ctx.quadraticCurveTo(-5, -6, 8, 7);
    ctx.lineTo(3, 7);
    ctx.quadraticCurveTo(-5, 0, -13, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 迷你雷峰塔
    ctx.fillStyle = "#D97706";
    ctx.fillRect(8, -10, 8, 17);
    ctx.strokeRect(8, -10, 8, 17);
    for (let ty = -10; ty <= 0; ty += 5) {
      ctx.beginPath();
      ctx.moveTo(5, ty);
      ctx.lineTo(12, ty - 4);
      ctx.lineTo(19, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (landmark === "new_york") {
    // 纽约曼哈顿摩天大楼群剪影
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.fillStyle = "#334155";
    ctx.fillRect(-18, -10, 10, 19);
    ctx.strokeRect(-18, -10, 10, 19);
    ctx.fillStyle = "#1E3A8A";
    ctx.fillRect(-7, -24, 14, 33);
    ctx.strokeRect(-7, -24, 14, 33);
    // 帝国大厦尖顶
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, -33);
    ctx.stroke();
    ctx.fillStyle = "#475569";
    ctx.fillRect(8, -15, 10, 24);
    ctx.strokeRect(8, -15, 10, 24);
    // 亮灯小窗
    ctx.fillStyle = "#FDE047";
    for (let wy = -20; wy <= 2; wy += 6) {
      ctx.fillRect(-4, wy, 2.5, 3);
      ctx.fillRect(1.5, wy, 2.5, 3);
    }
  } else if (landmark === "tokyo") {
    // 富士山 + 朱红鸟居剪影
    ctx.fillStyle = "#64748B";
    ctx.beginPath();
    ctx.moveTo(-20, 8);
    ctx.lineTo(-4, -18);
    ctx.lineTo(4, -18);
    ctx.lineTo(20, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.moveTo(-4, -18);
    ctx.lineTo(4, -18);
    ctx.lineTo(9, -8);
    ctx.lineTo(0, -11);
    ctx.lineTo(-9, -8);
    ctx.closePath();
    ctx.fill();
    // 鸟居
    ctx.fillStyle = "#EF4444";
    ctx.fillRect(-10, -4, 3, 13);
    ctx.fillRect(7, -4, 3, 13);
    ctx.fillRect(-14, -6, 28, 3);
    ctx.fillRect(-11, -1, 22, 2);
  } else if (landmark === "robot_lab") {
    // 卡通具身智能人形机器人！
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    // 天线
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(0, -29);
    ctx.stroke();
    ctx.fillStyle = accent2;
    ctx.beginPath();
    ctx.arc(0, -30, 3, 0, Math.PI * 2);
    ctx.fill();
    // 卡通头部
    drawRoundedRect(ctx, -11, -22, 22, 14, 5);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.stroke();
    // 发光护目镜眼睛
    drawRoundedRect(ctx, -8, -19, 16, 7, 3);
    ctx.fillStyle = "#0F172A";
    ctx.fill();
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.arc(-3.5, -15.5, 2, 0, Math.PI * 2);
    ctx.arc(3.5, -15.5, 2, 0, Math.PI * 2);
    ctx.fill();
    // 身体 + 挥动手臂
    drawRoundedRect(ctx, -9, -7, 18, 14, 4);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(-4, -3, 8, 5);
    // 左右机械臂
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-10, -3);
    ctx.lineTo(-16, -9);
    ctx.moveTo(10, -3);
    ctx.lineTo(16, 3);
    ctx.stroke();
  } else if (landmark === "oil_rig") {
    // 卡通油田磕头机 + 工业罐剪影
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    // 底座与支架
    ctx.fillStyle = "#F59E0B";
    ctx.fillRect(-18, 5, 36, 4);
    ctx.beginPath();
    ctx.moveTo(-6, 5);
    ctx.lineTo(0, -16);
    ctx.lineTo(6, 5);
    ctx.stroke();
    // 磕头机游梁 + 驴头
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#DC2626";
    ctx.beginPath();
    ctx.moveTo(-16, -12);
    ctx.lineTo(14, -20);
    ctx.stroke();
    ctx.fillStyle = "#DC2626";
    ctx.beginPath();
    ctx.arc(15, -18, 5, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    // 吊绳
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(18, -16);
    ctx.lineTo(18, 5);
    ctx.stroke();
  } else if (landmark === "cinema_stage") {
    // 娱乐影视打板 + 星光舞台剪影
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, -16, -12, 32, 20, 4);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
    ctx.stroke();
    // 打板顶部斜纹
    ctx.save();
    ctx.translate(-16, -12);
    ctx.rotate(-0.18);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(0, -7, 32, 7);
    ctx.strokeRect(0, -7, 32, 7);
    ctx.fillStyle = "#E11D48";
    for (let sx = 3; sx < 28; sx += 9) {
      ctx.fillRect(sx, -7, 4.5, 7);
    }
    ctx.restore();
    // 中心播放三角
    ctx.fillStyle = "#FDE047";
    ctx.beginPath();
    ctx.moveTo(-4, -6);
    ctx.lineTo(7, -1);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
  } else {
    // 财经 K 线双子金融塔
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-15, -18, 12, 27);
    ctx.strokeRect(-15, -18, 12, 27);
    ctx.fillRect(1, -12, 12, 21);
    ctx.strokeRect(1, -12, 12, 21);
    // 上涨金色箭头折线
    ctx.strokeStyle = "#10B981";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-18, 2);
    ctx.lineTo(-6, -8);
    ctx.lineTo(2, -3);
    ctx.lineTo(16, -21);
    ctx.stroke();
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(16, -21, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawVehicle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  vehicle: RoadbookVehicle,
  accent: string,
  accent2: string
) {
  ctx.save();
  ctx.translate(x, y);

  if (vehicle === "plane") {
    ctx.rotate(angle);
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 10;
    // 卡通红白小飞机
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-9, -11);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-9, 11);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(4, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (vehicle === "shuttle") {
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 8;
    drawRoundedRect(ctx, -15, -10, 30, 18, 5);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = accent2;
    ctx.fillRect(-10, -6, 20, 6);
    ctx.fillStyle = "#F59E0B";
    ctx.fillRect(11, 1, 3, 4);
    ctx.fillStyle = "#1E293B";
    ctx.beginPath();
    ctx.arc(-8, 9, 3.4, 0, Math.PI * 2);
    ctx.arc(8, 9, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (vehicle === "robot") {
    ctx.shadowColor = "rgba(0,0,0,0.24)";
    ctx.shadowBlur = 8;
    drawRoundedRect(ctx, -12, -12, 24, 20, 6);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(-4.5, -3.5, 2.6, 0, Math.PI * 2);
    ctx.arc(4.5, -3.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent2;
    ctx.fillRect(-5, 3, 10, 2.4);
  } else {
    ctx.fillStyle = `${accent}36`;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.restore();
}

function quadBezierPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
): { x: number; y: number; angle: number } {
  const u = 1 - t;
  const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
  const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
  const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx);
  const dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
  return { x, y, angle: Math.atan2(dy, dx) };
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

/**
 * 渲染升级版 Paper-Roadbook 微缩卡通地标动态地图帧
 */
export function renderRoadbookMapFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  content: RoadbookMapContent,
  paletteId: PaletteId,
  rawProgress: number
): void {
  const p = getPalettePreset(paletteId);
  const dark = isDarkHex(p.bg);
  const progress = Math.max(0, Math.min(1, rawProgress));
  const isWide = width > height;

  ctx.save();
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, width, height);

  const nodes = content.nodes.length > 0
    ? content.nodes
    : [
        {
          time: "今日 09:00",
          location: "旧金山 · 硅谷",
          actor: "OpenAI",
          content: "请选择或导入热点素材生成动态地图路书",
          tag: "US · AI",
          x: 0.24,
          y: 0.54,
          landmark: "golden_gate" as RoadbookLandmark,
        },
        {
          time: "今日 14:00",
          location: "浙江 · 杭州",
          actor: "宇树科技",
          content: "具身智能与人形机器人产业加速",
          tag: "CN · 具身智能",
          x: 0.76,
          y: 0.48,
          landmark: "robot_lab" as RoadbookLandmark,
        },
      ];

  const segCount = Math.max(1, nodes.length - 1);
  const journeyPos = progress * segCount;
  const activeSeg = Math.min(segCount - 1, Math.floor(journeyPos));
  const segT = nodes.length === 1 ? 1 : Math.min(1, journeyPos - activeSeg);
  const activeNodeIdx =
    nodes.length === 1
      ? 0
      : Math.min(nodes.length - 1, Math.round(progress * (nodes.length - 1)));

  // 1. 顶部报头
  const headerTop = isWide ? 42 : 58;
  ctx.textAlign = "center";
  ctx.fillStyle = p.text;
  ctx.font = `800 ${isWide ? 36 : 42}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  ctx.fillText(truncateText(ctx, content.title || "全球与中美 · 信息动态地图路书", width - 84), width / 2, headerTop);

  ctx.fillStyle = p.muted;
  ctx.font = `500 ${isWide ? 18 : 21}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  const autoRoute = nodes.map((n) => n.location.split("·")[0].trim()).join(" → ");
  ctx.fillText(
    truncateText(ctx, content.subtitle || autoRoute, width - 84),
    width / 2,
    headerTop + (isWide ? 32 : 38)
  );

  ctx.font = "700 15px 'Inter', 'PingFang SC', sans-serif";
  ctx.fillStyle = p.accent;
  ctx.fillText(content.signature || "By DAVYLAB", width / 2, headerTop + (isWide ? 56 : 68));

  // 2. 中部画廊内框 + 柔和天空渐变
  const mapX = isWide ? 44 : 42;
  const mapY = isWide ? 124 : 152;
  const mapW = isWide ? width * 0.58 : width - 84;
  const mapH = isWide ? height - 186 : height * 0.465;

  drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 16);
  const skyGrad = ctx.createLinearGradient(mapX, mapY, mapX, mapY + mapH);
  if (dark) {
    skyGrad.addColorStop(0, "#0F172A");
    skyGrad.addColorStop(1, "#162033");
  } else {
    skyGrad.addColorStop(0, "#F9FBFE");
    skyGrad.addColorStop(0.55, "#FFFFFF");
    skyGrad.addColorStop(1, "#FBF7F2");
  }
  ctx.fillStyle = skyGrad;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 16);
  ctx.clip();

  // 漂浮云朵 + 卡通飞鸟
  const cloudFill = dark ? "#1E293B" : "#FFF8F2";
  const cloudStroke = dark ? "#475569" : "#D6C5B8";
  drawPaperCloud(ctx, mapX + mapW * 0.18 + progress * 26, mapY + mapH * 0.13, 0.85, cloudFill, cloudStroke);
  drawPaperCloud(ctx, mapX + mapW * 0.54 - progress * 20, mapY + mapH * 0.1, 1.05, cloudFill, cloudStroke);
  drawPaperCloud(ctx, mapX + mapW * 0.84 + progress * 16, mapY + mapH * 0.15, 0.75, cloudFill, cloudStroke);

  const birdColor = dark ? "#94A3B8" : "#9A8478";
  drawFlyingBird(ctx, mapX + mapW * 0.34 + progress * 34, mapY + mapH * 0.19, 0.9, birdColor);
  drawFlyingBird(ctx, mapX + mapW * 0.38 + progress * 34, mapY + mapH * 0.16, 0.72, birdColor);
  drawFlyingBird(ctx, mapX + mapW * 0.72 - progress * 24, mapY + mapH * 0.21, 0.8, birdColor);

  // 3. 有机手剪纸艺立体浮岛（海岸波纹 + 阴影 + 3D 崖壁 + 地形等高线 + 穿岛河流）
  const islandCx = mapX + mapW * 0.5;
  const islandCy = mapY + mapH * 0.59;
  const islandRx = mapW * 0.44;
  const islandRy = mapH * 0.31;

  // 外围海岸淡波纹环
  ctx.save();
  traceOrganicIslandPath(ctx, islandCx, islandCy, islandRx * 1.05, islandRy * 1.06, 8);
  ctx.strokeStyle = dark ? "rgba(56,189,248,0.16)" : "rgba(56,189,248,0.22)";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.restore();

  // 底部浮空阴影
  traceOrganicIslandPath(ctx, islandCx, islandCy, islandRx * 0.97, islandRy * 0.94, 24);
  ctx.fillStyle = dark ? "rgba(0,0,0,0.46)" : "rgba(120, 88, 70, 0.16)";
  ctx.fill();

  // 3D 崖壁厚边
  traceOrganicIslandPath(ctx, islandCx, islandCy, islandRx, islandRy, 13);
  ctx.fillStyle = dark ? "#1E293B" : "#DEC2B3";
  ctx.fill();
  ctx.strokeStyle = dark ? "#334155" : "#C4A18F";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // 浮岛表面
  traceOrganicIslandPath(ctx, islandCx, islandCy, islandRx, islandRy, 0);
  const islandGrad = ctx.createRadialGradient(
    islandCx - islandRx * 0.2,
    islandCy - islandRy * 0.25,
    24,
    islandCx,
    islandCy,
    islandRx * 1.1
  );
  if (dark) {
    islandGrad.addColorStop(0, "#243249");
    islandGrad.addColorStop(1, "#111827");
  } else {
    islandGrad.addColorStop(0, "#FDF3ED");
    islandGrad.addColorStop(0.65, "#F7E3D8");
    islandGrad.addColorStop(1, "#EED1C2");
  }
  ctx.fillStyle = islandGrad;
  ctx.fill();
  ctx.strokeStyle = dark ? "rgba(148,163,184,0.34)" : "#CFA895";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 浮岛内部地貌裁切：等高线 + 蜿蜒穿岛蓝绿河流 + 绿色丘陵草坡
  ctx.save();
  traceOrganicIslandPath(ctx, islandCx, islandCy, islandRx * 0.98, islandRy * 0.98, 0);
  ctx.clip();

  // 柔和草地丘陵色块
  ctx.fillStyle = dark ? "rgba(16,185,129,0.12)" : "rgba(134, 189, 152, 0.20)";
  ctx.beginPath();
  ctx.ellipse(islandCx - islandRx * 0.42, islandCy + islandRy * 0.26, islandRx * 0.34, islandRy * 0.32, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(islandCx + islandRx * 0.45, islandCy - islandRy * 0.18, islandRx * 0.3, islandRy * 0.28, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // 蜿蜒蓝绿河流（从雪山脚流向东南湾）
  ctx.strokeStyle = dark ? "rgba(56,189,248,0.34)" : "rgba(56, 189, 248, 0.42)";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(islandCx + islandRx * 0.06, islandCy - islandRy * 0.62);
  ctx.bezierCurveTo(
    islandCx - islandRx * 0.14,
    islandCy - islandRy * 0.12,
    islandCx + islandRx * 0.28,
    islandCy + islandRy * 0.18,
    islandCx + islandRx * 0.12,
    islandCy + islandRy * 0.98
  );
  ctx.stroke();
  // 河面高光细线
  ctx.strokeStyle = "rgba(255,255,255,0.48)";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.stroke();
  ctx.setLineDash([]);

  // 散落的樱花/暖色小花点缀
  const dotColors = ["#F43F5E", "#F59E0B", "#38BDF8", "#10B981"];
  for (let i = 0; i < 22; i++) {
    const dx = islandCx + Math.sin(i * 2.3) * islandRx * 0.74;
    const dy = islandCy + Math.cos(i * 1.7) * islandRy * 0.68;
    ctx.fillStyle = `${dotColors[i % dotColors.length]}66`;
    ctx.beginPath();
    ctx.arc(dx, dy, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 多层雪峰山脉 + 丰沛针叶林群落
  drawMountainRange(ctx, islandCx + islandRx * 0.08, islandCy - islandRy * 0.68, isWide ? 0.85 : 0.96, dark);
  drawTreeCluster(ctx, islandCx - islandRx * 0.56, islandCy - islandRy * 0.16, 0.75, dark);
  drawTreeCluster(ctx, islandCx - islandRx * 0.18, islandCy - islandRy * 0.34, 0.68, dark);
  drawTreeCluster(ctx, islandCx + islandRx * 0.44, islandCy - islandRy * 0.32, 0.72, dark);
  drawTreeCluster(ctx, islandCx - islandRx * 0.36, islandCy + islandRy * 0.54, 0.74, dark);
  drawTreeCluster(ctx, islandCx + islandRx * 0.36, islandCy + islandRy * 0.48, 0.7, dark);

  // 4. 节点映射到浮岛内部
  const pts = nodes.map((n) => ({
    ...n,
    px: islandCx + (n.x - 0.5) * islandRx * 1.66,
    py: islandCy + (n.y - 0.5) * islandRy * 1.4,
  }));

  // 绘制航迹弧线（先画底层淡虚线，再画已行进的高亮主题虚线）
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const mx = (a.px + b.px) / 2;
    const my = Math.min(a.py, b.py) - 42;

    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = dark ? "rgba(148,163,184,0.34)" : "rgba(120,90,75,0.30)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.quadraticCurveTo(mx, my, b.px, b.py);
    ctx.stroke();

    if (i < activeSeg || (i === activeSeg && segT > 0.01)) {
      const segProgress = i < activeSeg ? 1 : segT;
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      const steps = 28;
      const limit = Math.max(1, Math.floor(steps * segProgress));
      for (let s = 0; s <= limit; s++) {
        const pt = quadBezierPoint(a.px, a.py, mx, my, b.px, b.py, s / steps);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 绘制 10 种标志性卡通/建筑剪影地标 + 地点铭牌
  pts.forEach((pt, idx) => {
    const reached = idx <= activeNodeIdx;
    drawIconicLandmark(ctx, pt.px, pt.py, pt.landmark, p.accent, p.accent2, idx === activeNodeIdx);

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "700 12px 'PingFang SC', sans-serif";
    const locShort = pt.location.split("·")[0].trim();
    const lw = ctx.measureText(locShort).width + 18;
    drawRoundedRect(ctx, pt.px - lw / 2, pt.py + 15, lw, 21, 999);
    ctx.fillStyle = reached ? p.accent : dark ? "#1E293B" : "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = reached ? p.accent : p.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = reached ? "#FFFFFF" : p.text;
    ctx.fillText(locShort, pt.px, pt.py + 29.5);
    ctx.restore();
  });

  // 绘制沿轨移动的趣味载具
  let vehiclePos = { x: pts[0].px, y: pts[0].py, angle: 0 };
  if (pts.length > 1) {
    const a = pts[activeSeg];
    const b = pts[activeSeg + 1];
    const mx = (a.px + b.px) / 2;
    const my = Math.min(a.py, b.py) - 42;
    vehiclePos = quadBezierPoint(a.px, a.py, mx, my, b.px, b.py, segT);
  }
  drawVehicle(ctx, vehiclePos.x, vehiclePos.y - 10, vehiclePos.angle, content.vehicle, p.accent, p.accent2);

  // 当前站点的智能防遮挡信息气泡（置顶居中或自动避让）
  const activePt = pts[activeNodeIdx];
  const bubbleW = Math.min(mapW - 32, 330);
  const bubbleH = 74;
  const bx = Math.max(mapX + 14, Math.min(mapX + mapW - bubbleW - 14, activePt.px - bubbleW / 2));
  const preferTop = activePt.py > mapY + mapH * 0.48;
  const by = preferTop
    ? Math.max(mapY + 12, activePt.py - bubbleH - 42)
    : Math.min(mapY + mapH - bubbleH - 12, activePt.py + 44);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.16)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, bx, by, bubbleW, bubbleH, 12);
  ctx.fillStyle = dark ? "#0F172A" : "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = p.accent;
  ctx.font = "700 12px 'JetBrains Mono', 'PingFang SC', sans-serif";
  ctx.fillText(
    truncateText(ctx, `S0${activeNodeIdx + 1} · ${activePt.time} · ${activePt.location}`, bubbleW - 24),
    bx + 12,
    by + 22
  );
  ctx.fillStyle = p.text;
  ctx.font = "700 14px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.fillText(
    truncateText(ctx, `【${activePt.actor}】${activePt.content}`, bubbleW - 24),
    bx + 12,
    by + 45
  );
  ctx.fillStyle = p.muted;
  ctx.font = "600 11px 'PingFang SC', sans-serif";
  ctx.fillText(truncateText(ctx, activePt.tag || "实时情报节点", bubbleW - 24), bx + 12, by + 63);
  ctx.restore();

  ctx.restore(); // 结束画廊裁切

  // 5. 底部（或横屏右侧）同步高亮时间轴
  const listX = isWide ? mapX + mapW + 24 : 52;
  const listY = isWide ? mapY + 12 : mapY + mapH + 36;
  const listW = isWide ? width - listX - 44 : width - 104;

  ctx.textAlign = isWide ? "left" : "center";
  ctx.fillStyle = p.text;
  ctx.font = `800 ${isWide ? 22 : 25}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  ctx.fillText(
    content.summaryBadge || `${nodes.length} 站 · ${p.name} · 信息动态路书`,
    isWide ? listX : width / 2,
    listY
  );

  const rowStartY = listY + 34;
  const rowGap = isWide ? 62 : 42;

  nodes.forEach((n, idx) => {
    const ry = rowStartY + idx * rowGap;
    const isCurrent = idx === activeNodeIdx;

    if (isCurrent) {
      drawRoundedRect(ctx, listX - 10, ry - 20, listW + 20, isWide ? 46 : 33, 8);
      ctx.fillStyle = `${p.accent}1A`;
      ctx.fill();
    }

    ctx.textAlign = "left";
    ctx.fillStyle = isCurrent ? p.accent : p.muted;
    ctx.beginPath();
    ctx.arc(listX + 6, ry - 4, isCurrent ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `${isCurrent ? 700 : 500} ${isWide ? 14 : 16}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
    ctx.fillStyle = isCurrent ? p.text : p.muted;
    const lineText = `${n.time} · ${n.location}（${n.actor}）：${n.content}`;
    ctx.fillText(truncateText(ctx, lineText, listW - 24), listX + 20, ry);
  });

  // 6. 底部进度条与 DAVYLAB 注脚
  const barY = height - 54;
  const barX = 56;
  const barW = width - 112;
  ctx.fillStyle = dark ? "rgba(148,163,184,0.22)" : "rgba(0,0,0,0.10)";
  drawRoundedRect(ctx, barX, barY, barW, 8, 999);
  ctx.fill();

  ctx.fillStyle = p.accent;
  drawRoundedRect(ctx, barX, barY, Math.max(18, barW * progress), 8, 999);
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = p.muted;
  ctx.font = "500 13px 'PingFang SC', sans-serif";
  ctx.fillText(
    content.disclaimer || "方位真实，距离已压缩，比例不按真实 · By DAVYLAB",
    width / 2,
    height - 22
  );

  ctx.restore();
}
