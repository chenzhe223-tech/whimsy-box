import { classify, day, fmt, type Data, type Row } from "./model";
import { aggregate, shift } from "./reports";

/** 作品档案：把同一篇作品的「累计 / 7天 / 30天」三行拼成一行，只读派生，不改存储。 */
export type WorkProfile = {
  id: string;
  date: string;
  title: string;
  type: string;
  topic: string;
  series: string;
  url: string;
  reads: number | null;
  like: number | null;
  share: number | null;
  comment: number | null;
  income: number | null;
  reads30: number | null;
  save30: number | null;
  share30: number | null;
  comment30: number | null;
  fans30: number | null;
  rpm: number | null;
  fansPerK: number | null;
  saveRate: number | null;
};

const num = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

export function workProfiles(d: Data): WorkProfile[] {
  const groups = new Map<string, Row[]>();
  for (const r of d.rows) {
    const k = r.date + "|" + r.type + "|" + (r.id || r.title);
    const arr = groups.get(k);
    if (arr) arr.push(r);
    else groups.set(k, [r]);
  }
  const out: WorkProfile[] = [];
  for (const rows of groups.values()) {
    const base = rows.find((r) => r.period === "累计") ?? rows[0];
    const p7 = rows.find((r) => r.period === "7天");
    const p30 = rows.find((r) => r.period === "30天");
    const income = num(p7?.v[1]);
    const reads7 = num(p7?.v[0]);
    const reads30 = num(p30?.v[0]);
    const save30 = num(p30?.v[6]);
    const fans30 = num(p30?.v[3]);
    out.push({
      id: base.id,
      date: base.date,
      title: base.title,
      type: base.type,
      topic: base.topic || classify(base.title),
      series: base.series,
      url: base.url,
      reads: num(base.v[0]),
      like: num(base.v[7]),
      share: num(base.v[5]),
      comment: num(base.v[8]),
      income,
      reads30,
      save30,
      share30: num(p30?.v[5]),
      comment30: num(p30?.v[8]),
      fans30,
      rpm: income != null && reads7 && reads7 > 0 ? (income * 1000) / reads7 : null,
      fansPerK: fans30 != null && reads30 ? (fans30 * 1000) / reads30 : null,
      saveRate: save30 != null && reads30 ? (100 * save30) / reads30 : null,
    });
  }
  return out.sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );
}

export type Kpis = {
  yesterday: number | null;
  incomeDate: string | null;
  fans: number | null;
  fansDate: string | null;
  fansNew: number | null;
  /** 当前粉丝数取自首页实时（含当日），否则为 false（用户分析 T+1） */
  fansLive: boolean;
  reads: number | null;
  share: number | null;
  save: number | null;
  trafficDate: string | null;
  month: number | null;
  monthDays: number;
  week: number | null;
  prevWeek: number | null;
  weekDelta: number | null;
  targetPct: number | null;
  incomeTail: string;
  monthTarget: number;
  rpm: number | null;
  rpmDays: number;
  rpmIncome: number | null;
  rpmReads: number | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 总览 KPI：账号日收入口径（广告收入，元）。无数据的项返回 null，不估算。 */
export function kpis(d: Data): Kpis {
  const merged = aggregate(d);
  const days = merged.days.filter((x) => x.income != null);
  const tail = days.at(-1)?.date ?? day();
  const sum = (a: { income?: number }[]) => {
    const v = a.map((x) => x.income).filter((x): x is number => x != null);
    return v.length ? round2(v.reduce((s, x) => s + x, 0)) : null;
  };
  const monthKey = day().slice(0, 7);
  const month = days.filter((x) => x.date.startsWith(monthKey));
  const y = day(Date.now() - 86400000);
  // 「昨日」取不晚于昨天的最近一天有数日期，缺数时显示实际日期，不补 0、不估算
  const incomeDay = days.filter((x) => x.income != null && x.date <= y).at(-1);
  const trafficDay = merged.days
    .filter((x) => x.date <= y && x.traffic?.全部 != null)
    .at(-1);
  const fansDays = (d.fans ?? [])
    .filter((x) => /^\d{4}-\d\d-\d\d$/.test(x.date) && typeof x.total === "number")
    .sort((a, b) => a.date.localeCompare(b.date));
  const fansDay = fansDays.filter((x) => x.date <= y).at(-1) ?? null;
  // 当前粉丝数优先用首页实时总用户数（含当日新增）；仅当其日期不早于用户分析最新日
  const live = d.fansLive;
  const liveDate =
    live?.date || (live?.captured_at ? day(Date.parse(live.captured_at)) : null);
  const useLive = !!(
    live &&
    typeof live.total === "number" &&
    (!fansDay || !liveDate || liveDate >= fansDay.date)
  );
  const fansNew = fansDay
    ? fansDay.net ??
      (fansDay.new != null
        ? fansDay.new - (fansDay.cancel ?? 0)
        : null)
    : null;
  const week = days.filter((x) => x.date >= shift(tail, -6) && x.date <= tail);
  const prev = days.filter((x) => x.date >= shift(tail, -13) && x.date <= shift(tail, -7));
  const w = sum(week);
  const p = sum(prev);
  const m = sum(month);
  // 千人收入（RPM）：与「近 7 天」标签同口径，只取近 7 天内收入与阅读人数都有记录的日期
  const matched = week.filter(
    (x) => x.income != null && (x.traffic?.全部 ?? 0) > 0,
  );
  const rpmIncome = matched.length ? sum(matched) : null;
  const rpmReads = matched.length
    ? matched.reduce((s, x) => s + (x.traffic?.全部 ?? 0), 0)
    : null;
  const rpm =
    rpmIncome != null && rpmReads
      ? round2((1000 * rpmIncome) / rpmReads)
      : null;
  return {
    yesterday: incomeDay?.income ?? null,
    incomeDate: incomeDay?.date ?? null,
    fans: useLive ? live!.total : fansDay?.total ?? null,
    fansDate: useLive ? liveDate ?? day() : fansDay?.date ?? null,
    fansNew,
    fansLive: useLive,
    reads: trafficDay?.traffic?.全部 ?? null,
    share: trafficDay?.share ?? null,
    save: trafficDay?.save ?? null,
    trafficDate: trafficDay?.date ?? null,
    month: m,
    monthDays: month.length,
    week: w,
    prevWeek: p,
    weekDelta: w != null && p != null && p > 0 ? round2((100 * (w - p)) / p) : null,
    targetPct: m != null && d.target > 0 ? round2((100 * m) / d.target) : null,
    incomeTail: tail,
    monthTarget: d.target,
    rpm,
    rpmDays: matched.length,
    rpmIncome,
    rpmReads,
  };
}

export type Insight = { tag: string; text: string };

const median = (a: number[]) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 规则版「本周结论」：只用有样本支撑的事实，样本不足自动跳过，不编造。 */
export function insights(d: Data): Insight[] {
  const out: Insight[] = [];
  const k = kpis(d);
  const prof = workProfiles(d);

  if (k.month != null) {
    let t = `本月广告收入 ¥${fmt(k.month)}`;
    if (k.targetPct != null) t += `，月目标完成 ${fmt(k.targetPct)}%`;
    if (k.week != null) {
      t += `；近 7 天 ¥${fmt(k.week)}`;
      if (k.weekDelta != null)
        t += `，较前 7 天 ${k.weekDelta >= 0 ? "+" : ""}${fmt(k.weekDelta)}%`;
    }
    out.push({ tag: "收入", text: t + "。" });
  }

  const matured = prof.filter((p) => p.date <= shift(day(), -7));
  const pool = matured.length ? matured : prof;

  const byTopic = new Map<string, WorkProfile[]>();
  for (const p of pool) {
    if (!p.topic) continue;
    const a = byTopic.get(p.topic) ?? [];
    a.push(p);
    byTopic.set(p.topic, a);
  }
  // 只把有 7 天广告收入记录的作品计入中位，避免把「未返回收入」当成 0 元
  const ranked = [...byTopic.entries()]
    .map(([topic, list]) => {
      const incs = list
        .map((x) => x.income)
        .filter((x): x is number => x != null);
      return {
        topic,
        n: incs.length,
        income: incs.length ? median(incs) : null,
        rpm: median(
          list.map((x) => x.rpm).filter((x): x is number => x != null),
        ),
      };
    })
    .filter((x) => x.n >= 3 && x.income != null)
    .sort((a, b) => (b.income ?? 0) - (a.income ?? 0));
  if (ranked.length >= 2) {
    const [a, b] = ranked;
    const times =
      (a.income ?? 0) > 0 && (b.income ?? 0) > 0
        ? `，是「${b.topic}」的 ${fmt((a.income ?? 0) / (b.income ?? 0))} 倍`
        : "";
    out.push({
      tag: "领域",
      text: `发布满 7 天且有 7 天广告收入记录的作品中，「${a.topic}」单篇广告收入中位最高（¥${fmt(a.income)}，${a.n} 篇）${times}。`,
    });
  }

  const inc = pool
    .filter((p) => (p.income ?? 0) > 0)
    .sort((a, b) => (b.income ?? 0) - (a.income ?? 0));
  if (inc.length) {
    const totalInc = inc.reduce((s, x) => s + (x.income ?? 0), 0);
    const top3 = inc.slice(0, 3).reduce((s, x) => s + (x.income ?? 0), 0);
    out.push({
      tag: "作品",
      text: `单篇广告收入最高《${inc[0].title}》¥${fmt(inc[0].income)}；Top 3 作品占这 ${inc.length} 篇有收入作品的 ${fmt((100 * top3) / totalInc)}%。`,
    });
  }

  const fans = pool
    .filter((p) => p.fansPerK != null)
    .sort((a, b) => (b.fansPerK ?? 0) - (a.fansPerK ?? 0));
  if (fans.length >= 3) {
    out.push({
      tag: "涨粉",
      text: `千读涨粉最高《${fans[0].title}》（${fmt(fans[0].fansPerK)} 人/千读，30 天口径）。`,
    });
  }

  const due = d.plans.filter(
    (p) => p.review && p.review <= day() && p.stage !== "已归档",
  );
  if (due.length)
    out.push({
      tag: "待办",
      text: `${due.length} 个选题到了复盘日期：${due
        .slice(0, 2)
        .map((p) => `《${p.title}》`)
        .join("、")}。`,
    });

  return out.slice(0, 5);
}
