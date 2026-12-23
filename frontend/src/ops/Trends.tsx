import { useEffect, useRef, useState } from "react";
import * as ec from "echarts/core";
import { LineChart, BarChart, HeatmapChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { day, fmt, fmtPct, unit, yuan, type Data } from "./model";
import {
  aggregate,
  stats,
  slots,
  efficiency,
  shift,
  total,
  type Daily,
} from "./reports";
ec.use([
  LineChart,
  BarChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  CanvasRenderer,
]);
const charts = [
  "阅读与收入",
  "千人收入",
  "广告位构成",
  "阅读来源",
  "发表与阅读",
  "收入日历",
];
const colors = [
  "#386af6",
  "#c69336",
  "#8969df",
  "#48a9dc",
  "#e76f56",
  "#9babc9",
  "#455275",
];
const sources = [
  "推荐",
  "搜一搜",
  "朋友圈",
  "聊天会话",
  "公众号消息",
  "公众号主页",
  "其他",
];
function Series({
  days,
  tab,
  select,
}: {
  days: Daily[];
  tab: number;
  select: (s: string) => void;
}) {
  const div = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = div.current!;
    if (!days.length) return;
    const chart = ec.init(el),
      labels = days.map((d) => d.date);
    const color =
      getComputedStyle(el).getPropertyValue("--ink-muted").trim() || "#667799";
    const line = (
      name: string,
      f: (d: Daily) => number | null | undefined,
      axis = 0,
      type = "line",
      stack?: string,
    ) => ({
      name,
      type,
      stack,
      yAxisIndex: axis,
      data: days.map((d) => f(d) ?? null),
      barMaxWidth: 26,
      symbolSize: 6,
    });
    const reads = line("阅读人数（人）", (d) => d.traffic?.全部, 0, "bar");
    const series = [
      [reads, line("广告收入（元）", (d) => d.income, 1)],
      [line("千人收入（元/千次阅读）", efficiency)],
      slots.map((s, i) => line(s + "（元）", (d) => d.parts?.[i], 0, "bar", "income")),
      sources.map((s) => line(s + "（人）", (d) => d.traffic?.[s])),
      [reads, line("发表篇数（篇）", (d) => d.posts, 1)],
    ][tab];
    const offset = (new Date(labels[0]).getUTCDay() + 6) % 7;
    const weekly = Array.from(
      { length: Math.ceil((days.length + offset) / 7) },
      (_, i) => shift(labels[0], 7 * i - offset).slice(5),
    );
    chart.setOption({
      color: colors,
      animation: false,
      textStyle: { color },
      grid: { left: 6, right: 10, top: 54, bottom: 12, containLabel: true },
      ...(tab === 5
        ? {
            tooltip: {
              renderMode: "richText",
              formatter: (p: { value: number[] }) =>
                labels[p.value[3]] + "   ¥" + fmt(p.value[2]),
            },
            xAxis: { type: "category", data: weekly },
            yAxis: {
              type: "category",
              inverse: true,
              data: [..."一二三四五六日"],
            },
            visualMap: {
              min: 0,
              max: Math.max(0.01, ...days.map((d) => d.income ?? 0)),
              dimension: 2,
              show: false,
              inRange: { color: ["#dae5ff", "#7598fc", "#183fae"] },
            },
            series: [
              {
                type: "heatmap",
                data: days.flatMap((d, i) =>
                  d.income == null
                    ? []
                    : [
                        [
                          Math.floor((i + offset) / 7),
                          (i + offset) % 7,
                          d.income,
                          i,
                        ],
                      ],
                ),
                itemStyle: { borderWidth: 2, borderColor: "#ffffff" },
              },
            ],
          }
        : {
            tooltip: { trigger: "axis", renderMode: "richText", confine: true },
            legend: { type: "scroll", textStyle: { color }, top: 4 },
            xAxis: {
              type: "category",
              data: labels,
              axisLabel: { formatter: (x: string) => x.slice(5) },
            },
            yAxis: [0, ...(tab === 0 || tab === 4 ? [1] : [])].map((i) => ({
              type: "value",
              axisLabel: { color: i ? colors[1] : color },
              splitLine: { lineStyle: { color: "#98a9c52b" } },
            })),
            series,
          }),
    });
    chart.on("click", (p) =>
      select(
        tab === 5 ? labels[(p.value as number[])[3]] : labels[p.dataIndex],
      ),
    );
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el);
    return () => {
      obs.disconnect();
      chart.dispose();
    };
  }, [days, tab, select]);
  return <div ref={div} style={{ height: 280, width: "100%" }} />;
}
export default function Trends({
  d,
  compact = false,
}: {
  d: Data;
  compact?: boolean;
}) {
  const { days, ads, windows } = aggregate(d);
  const last =
    [...days, ...ads]
      .map((x) => x.date)
      .sort()
      .at(-1) || shift(day(), -1);
  const [span, S] = useState(30),
    [from, F] = useState(shift(last, -29)),
    [to, T] = useState(last),
    [tab, Q] = useState(0),
    [detail, D] = useState(""),
    [slot, U] = useState("");
  const end = span === 1 ? shift(day(), -1) : span ? last : to,
    start = span ? shift(end, 1 - span) : from;
  const filtered = days.filter((r) => r.date >= start && r.date <= end);
  const count =
    Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  const dates = new Map(filtered.map((d) => [d.date, d]));
  const timeline = Array.from({ length: count <= 730 ? count : 0 }, (_, i) => {
    const date = shift(start, i);
    return dates.get(date) ?? { date };
  });
  const s = stats(filtered),
    r = dates.get(detail) ?? filtered.at(-1),
    ratio = s.reads && s.rec != null ? fmtPct((100 * s.rec) / s.reads) : "—";
  const metrics: [string, string | null][] = [
    ["广告收入合计", s.income == null ? null : yuan(s.income)],
    ["阅读人数合计", s.reads == null ? null : unit(s.reads, "人次")],
    ["千人收入", s.rpm == null ? null : yuan(s.rpm)],
    ["推荐占比", ratio],
    ["分享人数", s.share == null ? null : unit(s.share, "人")],
    ["收藏人数", s.saves == null ? null : unit(s.saves, "人")],
    ["发表篇数", s.posts == null ? null : unit(s.posts, "篇")],
    ["贴图推荐流收入", s.parts[1] == null ? null : yuan(s.parts[1])],
  ];
  const sorted = filtered
    .filter((v) => efficiency(v) != null)
    .sort((a, b) => efficiency(b)! - efficiency(a)!);
  const comparable = sorted
    .flatMap((v, i) =>
      sorted
        .slice(i + 1)
        .filter((w) => Math.abs(v.traffic!.全部 / w.traffic!.全部 - 1) < 0.05)
        .map((w) => ({ v, w, delta: efficiency(v)! - efficiency(w)! })),
    )
    .sort((a, b) => b.delta - a.delta)[0];
  const detailAds = ads.filter(
    (a) => a.date >= start && a.date <= end && (!slot || a.slot === slot),
  );
  const sum = total(detailAds.map((a) => a.pulls)),
    views = total(detailAds.map((a) => a.views));
  const win = windows.find((b) => b.span === start + " ~ " + end);
  const best = win?.works
    .slice()
    .sort((a, b) => (b.counts.搜一搜 || 0) - (a.counts.搜一搜 || 0))[0];
  const top = win?.works
    .map((w) => w.counts.全部)
    .filter((v) => v != null)
    .sort((a, b) => b - a)
    .slice(0, 6);
  if (!days.length && !ads.length)
    return (
      <section>暂未导入微信报表，请前往「数据 → 手动补录」导入原始报表。</section>
    );
  return (
    <>
      <section>
        <div className="orow">
          <h2>公众号经营概览</h2>
          {[1, 7, 14, 30, 90, 0].map((n) => (
            <button
              key={n}
              aria-pressed={span === n}
              onClick={() => {
                S(n);
                D("");
              }}
            >
              {n === 1 ? "昨日" : n ? n + "天" : "自定义"}
            </button>
          ))}
        </div>
        {!span && (
          <div className="orow">
            <input
              aria-label="起始日期"
              type="date"
              value={from}
              onChange={(e) => F(e.target.value)}
            />
            <input
              aria-label="结束日期"
              type="date"
              value={to}
              onChange={(e) => T(e.target.value)}
            />
          </div>
        )}
        <p>
          {start} 至 {end} · 默认截至最新记录 · 收入覆盖{" "}
          {filtered.filter((v) => v.income != null).length} 天 · 收入与阅读均有记录的日期{" "}
          {s.matched} 天
        </p>
        <div className="okpi r-kpi">
          {metrics.map(([t, v]) => (
            <div key={t}>
              {t}
              <b>{v ?? "—"}</b>
            </div>
          ))}
        </div>
        <p>
          人数按日加总，渠道可能重叠；千人收入=区间内广告收入÷同期阅读人数×1000（元/千次阅读），仅计算阅读为正且有收入记录的日期，空白不补零。
        </p>
        <div className="orow">
          {charts.map((t, i) => (
            <button key={t} aria-pressed={i === tab} onClick={() => Q(i)}>
              {t}
            </button>
          ))}
        </div>
        {timeline.length && filtered.length ? (
          <Series days={timeline} tab={tab} select={D} />
        ) : (
          <p>暂无可绘数据，请选择 1 至 730 天。</p>
        )}
        {r && (
          <div className="r-review">
            <b>{r.date} · 点击图上数据切换日期</b>
            <p>
              阅读 {unit(r.traffic?.全部, "人")}　推荐 {unit(r.traffic?.推荐, "人")}　分享{" "}
              {unit(r.share, "人")}　收藏 {unit(r.save, "人")}　发表 {unit(r.posts, "篇")}　收入{" "}
              {yuan(r.income)}　千人收入 {yuan(efficiency(r))}
            </p>
            {r.parts && (
              <small>
                {slots
                  .map(
                    (s, i) => s.replace("广告", "") + " " + yuan(r.parts?.[i]),
                  )
                  .join("　")}
              </small>
            )}
          </div>
        )}
      </section>
      <section>
        <h2>经营诊断</h2>
        {comparable && comparable.delta > 0 ? (
          <p>
            阅读规模相差不到 5% 的日期中，千人收入差距最大的一组为{" "}
            {comparable.v.date}（¥{fmt(efficiency(comparable.v))}）与{" "}
            {comparable.w.date}（¥{fmt(efficiency(comparable.w))}
            ）。先对照同广告位曝光和单价，不能据此归因到某篇作品。
          </p>
        ) : (
          <p>暂无阅读规模相近的可比日。</p>
        )}
        {top?.length && s.reads ? (
          <p>
            阅读前 {top.length} 篇占日阅读人数合计的{" "}
            {fmt((100 * total(top)!) / s.reads)}%。
            {best?.counts.搜一搜
              ? "搜索领先作品《" +
                best.title +
                "》带来 " +
                best.counts.搜一搜 +
                " 名搜索读者，可延展为系列。"
              : ""}
          </p>
        ) : null}
        {s.income != null && (
          <p>{slots.map((t, i) => t + " " + yuan(s.parts[i])).join("　")}</p>
        )}
        {!compact && (
          <>
            <h3>广告位明细 · 独立核对</h3>
            <select value={slot} onChange={(e) => U(e.target.value)}>
              <option value="">所有已录广告位</option>
              {["未标明", ...slots].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <p>
              广告拉取 {unit(sum, "次")} · 曝光 {unit(views, "次")} · 曝光率{" "}
              {sum ? fmtPct((100 * Number(views)) / sum) : "—"} · 点击{" "}
              {unit(total(detailAds.map((a) => a.clicks)), "次")}
            </p>
            <div className="oscroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "日期",
                      "广告位",
                      "曝光（次）",
                      "点击率",
                      "eCPM（元/千次曝光）",
                      "收入（元，不累加）",
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {detailAds.map((a) => (
                    <tr key={a.date + a.slot}>
                      <td>{a.date}</td>
                      <td>{a.slot}</td>
                      <td>{a.views}</td>
                      <td>{fmtPct(a.ctr * 100)}</td>
                      <td>{fmt(a.ecpm)}</td>
                      <td>{fmt(a.income)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
