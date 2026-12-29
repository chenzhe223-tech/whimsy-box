import type { RawItem, TopicCluster } from "../types/api";
import { classify, fmt, rate, type Data, type rank } from "./model";
import { workKey, type Work } from "./reports";
export const profiles = [
  "综合经营",
  "收入优先",
  "涨粉优先",
  "爆款优先",
  "长期品牌",
];
export const mix = [
  [35, 40, 25],
  [20, 65, 15],
  [35, 15, 50],
  [70, 15, 15],
  [20, 20, 60],
];
function weighted(a: (number | null | undefined)[], w: number[]) {
  const weights = w.map((v, i) => (a[i] == null ? 0 : v));
  return Math.round(
    a.reduce<number>((s, n, i) => s + Number(n ?? 0) * weights[i], 0) /
      (weights.reduce((a, b) => a + b, 0) || 1),
  );
}
const norm = (v: number, b: number) => Math.round((100 * v) / (v + b || 1));
export function decide(
  item: RawItem,
  r: ReturnType<typeof rank>,
  d: Data,
  type: string,
  works: Work[],
  cluster?: TopicCluster,
) {
  const topic = classify(item.title);
  const similar = works.filter(
    (w) =>
      (d.tags?.[workKey(w.date, w.title)]?.topic || classify(w.title)) ===
      topic,
  );
  const dupe = works.some(
    (w) => w.title.replace(/\s+/g, "") === item.title.replace(/\s+/g, ""),
  );
  const history = d.rows.filter(
    (x) => x.type === type && x.period === "30天" && Number(x.v[0]) > 0,
  );
  const group = history.filter((row) => (row.topic || classify(row.title)) === topic);
  const avg = (a: typeof group) =>
    a.reduce((s, x) => s + Number(x.v[0]), 0) / a.length;
  const listed = similar.filter((w) => w.counts.全部 != null);
  const pool = works.filter((w) => w.counts.全部 != null);
  const mean = (a: Work[]) =>
    a.reduce((s, w) => s + w.counts.全部, 0) / a.length;
  const useList =
    type !== "独立贴图号" && group.length < 5 && listed.length >= 5;
  const reads =
    group.length >= 5
      ? norm(avg(group), avg(history))
      : useList
        ? norm(mean(listed), mean(pool))
        : null;
  const ad = group.filter((x) => x.v[2] != null);
  const [demand, hist, , tail, fit, effort] = r.dimensions;
  const [like, share, save, reach, , growth] = r.scores;
  const heat = Math.min(100, Math.max(0, item.hot_score || reach));
  const series =
    similar.some((w) => d.tags?.[workKey(w.date, w.title)]?.series) || r.intent
      ? 90
      : 50;
  const dims = [
    weighted(
      [
        heat,
        cluster?.scores.velocity,
        cluster?.scores.resonance,
        reads,
        (share + save) / 2,
        dupe ? 0 : cluster?.scores.blue_ocean,
      ],
      [25, 20, 15, 20, 10, 10],
    ),
    weighted(
      [
        hist,
        reach,
        demand,
        ad.length >= 5 ? norm(rate(ad, 2)!, rate(history, 2) || 1) : null,
        tail,
        effort,
      ],
      [30, 20, 15, 15, 10, 10],
    ),
    weighted(
      [r.growthSamples >= 5 ? growth : null, series, save, fit, tail],
      [25, 20, 20, 20, 15],
    ),
  ];
  const combined = weighted(dims, mix[d.mode ?? 0] ?? mix[0]);
  const paid = d.rows
    .filter(x => x.period==="7天" && x.type===type && (x.topic||classify(x.title))===topic && x.v[1]!=null)
    .sort((a, b) => a.date.localeCompare(b.date));
  const amounts = paid.map((x) => x.v[1]!);
  const band = (arr: number[]) => {
    const nums = [...arr].sort((a, b) => a - b);
    return [
      nums[Math.floor(nums.length * 0.1)],
      nums[Math.floor(nums.length * 0.9)],
    ];
  };
  let confidence = "未达 15 篇同类有效样本，不估算金额";
  if (paid.length >= 15) {
    const [low, high] = band(amounts);
    confidence = "历史 7 天收入 P10–P90：¥" + fmt(low) + "–" + fmt(high);
    if (
      paid.length >= 30 &&
      Date.parse(paid.at(-1)!.date) - Date.parse(paid[0].date) >= 28 * 86400000
    ) {
      const split = paid.findIndex((x) => x.date === paid.at(-10)!.date),
        test = amounts.slice(split);
      if (split >= 20) {
        const [a, b] = band(amounts.slice(0, split)),
          hit = test.filter((x) => x >= a && x <= b).length / test.length;
        confidence +=
          " · 留后覆盖 " +
          fmt(hit * 100) +
          "%" +
          (hit >= 0.8 ? "，可作下篇参考区间" : "，暂不外推");
      }
    }
  }
  return {
    dims,
    combined,
    dupe,
    confidence,
    similar: similar
      .sort((a, b) => (b.counts.全部 ?? 0) - (a.counts.全部 ?? 0))
      .slice(0, 4),
    sample: group.length,
    useList,
    cluster: !!cluster,
    like,
  };
}
