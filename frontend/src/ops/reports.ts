import { day, parseCSV, type Data } from "./model.ts";
export const slots = [
  "留言区广告",
  "贴图底部推荐流广告",
  "底部广告",
  "常看列表广告",
  "文中广告",
];
export type Daily = {
  date: string;
  income?: number;
  parts?: number[];
  traffic?: Record<string, number>;
  share?: number;
  save?: number;
  posts?: number;
  link?: number;
};
export type Work = {
  date: string;
  title: string;
  counts: Record<string, number>;
};
export type Ad = {
  date: string;
  pulls: number;
  views: number;
  clicks: number;
  ecpm: number;
  income: number;
  exposure: number;
  ctr: number;
};
export type Batch = {
  name: string;
  hash: string;
  kind: string;
  dates: Daily[];
  works: Work[];
  ads: Ad[];
  slot: string;
  span: string;
  warning: string;
  at: string;
};
export type Tags = {
  style: string;
  series: string;
  tool: string;
  minutes: number;
  cost: number;
  cover: string;
  format: string;
  topic: string;
  notes: string;
  hour: string;
  pages: number;
  source: string;
};
export type Local = {
  batches?: Batch[];
  tags?: Record<string, Tags>;
  skip?: string[];
  queue?: import("../types/api").RawItem[];
  profile?: number[];
  mode?: number;
};
export const workKey = (date: string, title: string) =>
  date + "|" + title.trim();
function date(v: unknown) {
  const s =
    v instanceof Date
      ? v.toISOString().slice(0, 10)
      : String(v)
          .trim()
          .replace(/[./]/g, "-")
          .replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
  if (
    !/^\d{4}-\d\d-\d\d$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    day(Date.parse(s)) !== s
  )
    throw Error("无效日期 " + s);
  return s;
}
const num = (v: unknown) => {
  const s = String(v ?? "")
    .trim()
    .replace(/[,¥￥]/g, "");
  if (!/^\d+(\.\d+)?%?$/.test(s) || !Number.isFinite(parseFloat(s)))
    throw Error("无效数字 " + s);
  return parseFloat(s) / (s.endsWith("%") ? 100 : 1);
};
export function parseReport(
  rows: unknown[][],
  name: string,
  hash: string,
): Batch {
  const b: Batch = {
    name,
    hash,
    dates: [],
    works: [],
    kind: "",
    ads: [],
    slot: "未标明",
    span: "",
    warning: "",
    at: new Date().toISOString(),
  };
  const head = rows.findIndex(
    (r) =>
      r.includes("总收入（元）") ||
      r.includes("拉取量") ||
      r.includes("传播渠道"),
  );
  if (head < 0) throw Error("未识别的微信报表，作品模板请使用下方单篇导入");
  const h = rows[head].map((v) =>
    String(v)
      .trim()
      .replace(/（元）/g, ""),
  );
  const list = rows
    .slice(head + 1)
    .filter((r) => r.some((v) => v !== "" && v != null));
  const days = new Map<string, Daily>(),
    works = new Map<string, Work>();
  const daily = (s: string) => {
    if (!days.has(s)) days.set(s, { date: s });
    return days.get(s)!;
  };
  if (h.includes("传播渠道")) {
    b.kind = "内容趋势";
    const a = h.indexOf("日期"),
      c = h.lastIndexOf("日期"),
      e = h.indexOf("传播渠道");
    if (
      a < 0 ||
      c === a ||
      h[a + 1] !== "渠道" ||
      h[a + 2] !== "阅读人数" ||
      h[c + 1] !== "分享人数" ||
      h[c + 3] !== "微信收藏人数" ||
      h[c + 4] !== "发表篇数" ||
      h[e + 2] !== "内容标题" ||
      h[e + 3] !== "阅读人数"
    )
      throw Error("趋势表列顺序变化，请检查原始导出");
    for (const r of list) {
      if (r[a]) {
        const d = daily(date(r[a])),
          source = String(r[a + 1]);
        d.traffic ??= Object.create(null) as Record<string, number>;
        if (source in d.traffic) throw Error("渠道日期重复");
        d.traffic[source] = num(r[a + 2]);
      }
      if (r[c]) {
        const d = daily(date(r[c]));
        if (d.posts != null) throw Error("发表日期重复");
        Object.assign(d, {
          share: num(r[c + 1]),
          link: num(r[c + 2]),
          save: num(r[c + 3]),
          posts: num(r[c + 4]),
        });
      }
      if (r[e] && r[e + 2]) {
        const dt = date(r[e + 1]),
          title = String(r[e + 2]).trim(),
          key = workKey(dt, title);
        if (!works.has(key))
          works.set(key, { date: dt, title, counts: Object.create(null) });
        const w = works.get(key)!,
          channel = String(r[e]);
        if (channel in w.counts) {
          b.warning = "同日同名作品有歧义，仅保留首条渠道值";
          continue;
        }
        w.counts[channel] = num(r[e + 3]);
      }
    }
    b.works = [...works.values()];
    if ([...days.values()].some((d) => d.traffic?.全部 == null))
      throw Error("缺少全部阅读人数，不能叠加渠道推算");
  } else {
    const seen = new Set<string>();
    for (const r of list) {
      const val = (k: string) => num(r[h.indexOf(k)]);
      const dt = date(r[h.indexOf(h.includes("总收入") ? "日期" : "时间")]);
      if (seen.has(dt)) throw Error("同表日期重复 " + dt);
      seen.add(dt);
      if (h.includes("总收入")) {
        b.kind = "收入汇总";
        const income = val("总收入");
        if (
          h.length === 2 &&
          h[0] === "日期" &&
          h[1] === "总收入" &&
          r.length === 2
        ) {
          b.warning = "只有每日总收入，未提供广告位分项。同日已有分项将保留。";
          days.set(dt, { date: dt, income });
          continue;
        }
        const parts = slots.map(val);
        if (Math.abs(income - parts.reduce((a, v) => a + v, 0)) > 0.005)
          b.warning = "广告位分项与总收入存在差额，按微信总收入列入账";
        days.set(dt, { date: dt, income, parts });
      } else {
        b.kind = "广告明细";
        b.ads.push({
          date: dt,
          pulls: val("拉取量"),
          views: val("曝光量"),
          clicks: val("点击量"),
          ecpm: val("eCPM"),
          income: val("收入"),
          exposure: val("曝光率"),
          ctr: val("点击率"),
        });
        b.warning = "仅作曝光诊断，不叠加收入。若已知广告位请在预览中指定";
      }
    }
  }
  b.dates = [...days.values()];
  const dates = [...b.dates, ...b.ads].map((d) => d.date).sort();
  if (!dates.length) throw Error("没有有效记录");
  b.span = dates[0] + " ~ " + dates.at(-1);
  return b;
}
export async function parseFile(f: File) {
  if (f.size > 15_000_000) throw Error("请使用 15 MB 内的报表");
  const bytes = await f.arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
  if (/\.csv$/i.test(f.name)) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("gb18030").decode(bytes);
    }
    return parseReport(parseCSV(text), f.name, hash);
  }
  const XLS = await import("@e965/xlsx");
  const book = XLS.read(bytes, {
    cellDates: true,
    sheets: 0,
    cellHTML: false,
    cellFormula: false,
  });
  const sheet = book.Sheets[book.SheetNames[0]],
    range = XLS.utils.decode_range(sheet["!ref"] || "A1");
  if (range.e.r > 50000 || range.e.c > 150) throw Error("请缩小工作表范围");
  return parseReport(
    XLS.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" }),
    f.name,
    hash,
  );
}
export function aggregate(d: Data) {
  const map = new Map<string, Daily>(),
    ads = new Map<string, Ad & { slot: string }>();
  for (const r of d.daily)
    if (r.account === "公众号")
      map.set(r.date, { date: r.date, income: r.income });
  const periods = new Map<string, Batch>();
  for (const b of d.batches ?? []) {
    for (const v of b.dates) map.set(v.date, { ...map.get(v.date), ...v });
    for (const a of b.ads) ads.set(b.slot + a.date, { ...a, slot: b.slot });
    if (b.works.length) periods.set(b.span, b);
  }
  const days = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  const windows = [...periods.values()].sort(
    (a, b) =>
      b.span.slice(-10).localeCompare(a.span.slice(-10)) ||
      a.span.localeCompare(b.span),
  );
  return { days, ads: [...ads.values()], windows };
}
export const total = (values: (number | undefined | null)[]) => {
  const a = values.filter((v): v is number => v != null);
  return a.length ? Math.round(a.reduce((s, v) => s + v, 0) * 100) / 100 : null;
};
export const efficiency = (d: Daily) =>
  d.income != null && d.traffic?.全部
    ? (1000 * d.income) / d.traffic.全部
    : null;
export function stats(days: Daily[]) {
  const matched = days.filter((d) => efficiency(d) != null);
  const reads = total(days.map((d) => d.traffic?.全部)),
    rec = total(days.map((d) => d.traffic?.推荐));
  return {
    income: total(days.map((d) => d.income)),
    reads,
    rec,
    share: total(days.map((d) => d.share)),
    saves: total(days.map((d) => d.save)),
    posts: total(days.map((d) => d.posts)),
    parts: slots.map((_, i) => total(days.map((d) => d.parts?.[i]))),
    rpm: matched.length
      ? (1000 * total(matched.map((d) => d.income))!) /
        total(matched.map((d) => d.traffic!.全部))!
      : null,
    matched: matched.length,
  };
}
export const shift = (dt: string, n: number) =>
  day(Date.parse(dt) + n * 86400000);
