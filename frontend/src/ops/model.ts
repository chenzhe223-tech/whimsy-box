export const channels = ["公众号文章", "公众号贴图", "独立贴图号"];
export const stages = [
  "观察",
  "待创作",
  "创作中",
  "已发布",
  "复盘中",
  "可更新",
  "可延展",
  "已归档",
];
export const windows = ["2小时", "24小时", "72小时", "7天", "30天", "累计"];
export const fields = [
  "阅读量",
  "广告收入",
  "广告曝光",
  "新增关注",
  "耗时分钟",
  "分享",
  "收藏",
  "点赞",
  "留言",
  "成本",
  "广告拉取",
  "字数",
  "图片数",
];
export const headers = [
  "发布日期",
  "标题",
  "类型",
  "领域",
  "周期",
  "选题编号",
  "系列",
  "链接",
  ...fields,
];
export const goals = [
  "高点赞",
  "高转发",
  "高收藏",
  "高传播",
  "高收益",
  "高涨粉",
  "高长尾",
  "高性价比",
];
export const criteria = [
  "真实需求",
  "历史变现",
  "传播潜力",
  "长期搜索",
  "读者匹配",
  "制作效率",
];
export const weights = [20, 25, 20, 15, 10, 10];
export const topics = [
  "AI 效率",
  "消费科技",
  "财经商业",
  "职场采购",
  "旅行航空",
  "公共议题",
];
export type Row = {
  date: string;
  title: string;
  type: string;
  topic: string;
  period: string;
  id: string;
  series: string;
  url: string;
  v: (number | null)[];
};
export type Plan = {
  key: string;
  title: string;
  url: string;
  topic: string;
  type: string;
  series: string;
  stage: string;
  link: string;
  review: string;
  angle: string;
  layer?:string;
  /** 选题编号 T-YYYYMMDD-NN，创建时生成，贯穿评估 → 发布 → 复盘 */
  tid?: string;
  /** 创建时的评估快照：总分、结论、六维分、预估收入区间（元） */
  score?: number;
  verdict?: string;
  dims?: (number | null)[];
  estLow?: number | null;
  estHigh?: number | null;
  heat?: number | null;
  /** 发布回填：作品 id（rows.id）与发布日期 */
  msgid?: string;
  publishedAt?: string;
};
/** 公众号粉丝日数据（用户分析「用户增长」，全部来源）：new=新增关注，cancel=取消关注，net=净增，total=累计关注 */
export type FansDay = {
  date: string;
  new?: number;
  cancel?: number;
  net?: number;
  total?: number;
};
/** 首页实时总用户数（含当日新增）；fans 是用户分析 T+1 数据（截至昨日） */
export type FansLive = {
  date?: string;
  captured_at?: string;
  total: number;
  total_delta?: number | null;
  yesterday?: {
    reads?: number | null;
    share?: number | null;
    new_fans?: number | null;
    stat_time?: string | null;
  };
  source?: string;
};
export type Data = import("./reports").Local & {
  wxTotals?: import("../../bridge/read.js").Summary[];
  tickets?: import("./events").Ticket[];
  leads?: import("./events").Signal[];
  rows: Row[];
  plans: Plan[];
  daily: { date: string; account: string; income: number }[];
  fans?: FansDay[];
  fansLive?: FansLive;
  w: number[];
  budget: number;
  target: number;
};
export const initial: Data = {
  rows: [],
  plans: [],
  daily: [],
  fans: [],
  w: weights,
  budget: 60,
  target: 300,
};
export function day(ts = Date.now()) {
  return new Date(ts + 8 * 3600000).toISOString().slice(0, 10);
}
export function classify(title: string) {
  const i = [
    /AI|DeepSeek|大模型|智能体|GPT|机器人|大脑芯片|Claude|Gemini/i,
    /苹果|手机|数码|芯片|平板|硬件|小米|华为|iPhone|iPad/i,
    /银行|股|利率|汇率|税|经济|黄金|市场|美元|融资|消费|证券|财报|价格/,
    /成本|采购|职场|报价|招聘|供应商|办公|工资/,
    /乘机|航班|民航|飞机|旅游|旅行|景区|酒店|高铁|签证|航空/,
  ].findIndex((r) => r.test(title));
  return topics[i < 0 ? 5 : i];
}
export const key = (r: Row) =>
  JSON.stringify([r.date, r.type, r.id || r.title]);
export function merge(a: Row[], b: Row[]) {
  return [...new Map([...a, ...b].map((r) => [key(r) + r.period, r])).values()];
}
export function latest(rows: Row[]) {
  return [
    ...new Map(
      [...rows]
        .sort((a, b) => windows.indexOf(a.period) - windows.indexOf(b.period))
        .map((r) => [key(r), r]),
    ).values(),
  ];
}
export function parseCSV(text: string) {
  const sep = text.split(/\r?\n/)[0].includes("\t") ? "\t" : ",";
  let quoted = false,
    c = "",
    row: string[] = [],
    out: string[][] = [];
  for (let i = 0; i < text.length; i++) {
    const x = text[i];
    if (x === '"') {
      if (quoted && text[i + 1] === '"') {
        c += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (x === sep || x === "\n")) {
      row.push(c.trim());
      c = "";
      if (x === "\n") {
        out.push(row);
        row = [];
      }
    } else c += x;
  }
  if (quoted) throw Error("引号未闭合");
  out.push([...row, c.trim()]);
  return out.filter((r) => r.some(Boolean));
}
export function parseRows(src: unknown[][]): Row[] {
  if (src.length < 2) throw Error("请包含表头和作品数据");
  const titles = src[0].map((x) =>
    String(x)
      .trim()
      .replace(/[（(]元[）)]/g, ""),
  );
  const aliases: Record<string, string[]> = {
    发布日期: ["日期", "发布时间"],
    标题: ["文章标题", "作品标题"],
    类型: ["内容类型"],
    阅读量: ["阅读次数"],
    广告收入: ["收入", "预计收入"],
    广告曝光: ["曝光量", "广告曝光量"],
    新增关注: ["新增粉丝"],
    周期: ["统计周期"],
  };
  const col = headers.map((h) =>
    titles.findIndex((t) => t === h || aliases[h]?.includes(t)),
  );
  if (col.slice(0, 3).includes(-1) || col.slice(8).every((c) => c < 0))
    throw Error("需发布日期、标题、类型和至少一项指标。请按模板调整表头");
  return src.slice(1).map((row, i) => {
    const [
      date0,
      title,
      type,
      topic,
      period = "累计",
      id,
      series,
      url,
      ...metrics
    ] = col.map((n) => {
      const a = row[n];
      return a instanceof Date
        ? a.toISOString().slice(0, 10)
        : String(a ?? "").trim();
    });
    const date = date0
      .slice(0, 10)
      .split(" ")[0]
      .replaceAll("/", "-")
      .split("-")
      .map((x) => x.padStart(2, "0"))
      .join("-");
    const err = (m: string) => Error("第 " + (i + 2) + " 行请检查" + m);
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      day(Date.parse(date)) !== date ||
      date > day()
    )
      throw err("发布日期");
    if (
      !title ||
      !channels.includes(type) ||
      !windows.includes(period || "累计")
    )
      throw err("标题、类型或周期");
    const v = metrics.map((s, j) => {
      if (!s || s === "--" || s === "—") return null;
      const clean = s.replace(/[￥¥,，\s]/g, "");
      if (!/^\d+(\.\d+)?$/.test(clean) || !Number.isFinite(+clean))
        throw err(fields[j]);
      return +clean;
    });
    if (v.every((x) => x === null)) throw err("指标");
    return {
      date,
      title,
      type,
      topic: topic || classify(title),
      period: period || "累计",
      id,
      series,
      url,
      v,
    };
  });
}
export function ratio(a: number | null, b: number | null, k = 1000) {
  return a != null && b != null && b > 0 ? (a * k) / b : null;
}
export function rate(rows: Row[], i = 1, j = 0, k = 1000) {
  const paired = rows.filter((r) => r.v[i] != null && Number(r.v[j]) > 0);
  const sum = (index: number) =>
    paired.reduce((n, r) => n + Number(r.v[index]), 0);
  return ratio(sum(i), sum(j), k);
}
export const fmt = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
/** 金额：符号放在数值前，标签不再带 ¥ */
export const yuan = (n: number | null | undefined) =>
  n == null ? "—" : "¥" + fmt(n);
/** 带单位数值：数值与单位之间留一个空格 */
export const unit = (n: number | null | undefined, u: string) =>
  n == null ? "—" : fmt(n) + " " + u;
export const fmtPct = (n: number | null | undefined) =>
  n == null ? "—" : fmt(n) + "%";
/** 北京时间 YYYY-MM-DD HH:mm，与 day() 的时区口径一致 */
export function fmtTime(s?: string) {
  if (!s) return "";
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return "";
  return new Date(t + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ");
}
export function rank(
  title: string,
  base: number[],
  topic: string,
  type: string,
  history: Row[],
  w: number[],
  selected: number[],
) {
  const group = history.filter(
    (r) => r.topic === topic && r.type === type,
  );
  const paid = group.filter((r) => r.period === "7天" && r.v[1] != null);
  const n = paid.length;
  const [, share, save, reach] = base;
  const offTopic = /弹幕|粉圈|爱豆|热剧|影视剧|综艺|八卦|官宣恋情/.test(title);
  const intent =
    !offTopic &&
    /怎么|如何|指南|清单|价格|对比|选购|升级|教程|政策|影响|成本|免费|实测|适配|攻略|哪些|费用/.test(
      title,
    );
  const urgent = /突发|刚刚|今日|现场|救援|事故|速报|直播/.test(title);
  const evergreen = Math.round(save * 0.45 + (intent ? 48 : urgent ? 9 : 25));
  const demand = Math.round(
    save * 0.4 +
      (offTopic
        ? 0
        : intent
          ? topic === topics[5]
            ? 30
            : 55
          : topic === topics[5]
            ? 15
            : 35),
  );
  const normal = (a: number, b: number) => Math.round((100 * a) / (a + b || 1));
  const rpm = rate(paid);
  const peers = history.filter(r => r.type === type);
  const meanIncome = (rows: Row[]) => rows.reduce((sum,r)=>sum+Number(r.v[1]),0)/rows.length;
  const overall = peers.filter(r=>r.period==="7天" && r.v[1]!=null);
  const hist = n >= 5 && meanIncome(overall)>0 ? normal(meanIncome(paid),meanIncome(overall)) : null;
  const fans = group.filter(r=>r.period==="30天" && r.v[3]!=null && Number(r.v[0])>0);
  const growth =
    fans.length >= 5
      ? normal(
          rate(fans, 3)!,
          rate(
            peers.filter(r=>r.period==="30天"),
            3,
          ) || 1,
        )
      : Math.round((save + share) / 2);
  const timed = latest(group).filter((r) => Number(r.v[4]) > 0);
  const minutes =
    timed.length >= 3
      ? Math.ceil(timed.reduce((a, r) => a + Number(r.v[4]), 0) / timed.length)
      : type === channels[0]
        ? 60
        : intent
          ? 30
          : 15;
  const effort = normal(45, minutes);
  const fit = Math.round(
    (topic === topics[5] ? 45 : 78) * 0.55 + growth * 0.45,
  );
  const dimensions = [
    demand,
    hist,
    Math.round((share + reach) / 2),
    evergreen,
    fit,
    effort,
  ];
  const denom = w.reduce((a, b, i) => a + (dimensions[i] == null ? 0 : b), 0);
  const score = denom
    ? Math.round(
        dimensions.reduce<number>((a, b, i) => a + (b ?? 0) * w[i], 0) / denom,
      )
    : demand;
  const income = Math.round(0.4 * reach + 0.6 * (hist ?? demand));
  const scores = [
    ...base,
    income,
    growth,
    evergreen,
    Math.round((income + effort) / 2),
  ];
  const value = selected.length
    ? Math.round(selected.reduce((a, i) => a + scores[i], 0) / selected.length)
    : score;
  return {
    value,
    scores,
    minutes,
    dimensions,
    n,
    rpm,
    intent,
    urgent,
    growthSamples: fans.length,
  };
}
