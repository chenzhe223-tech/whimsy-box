import { fmtTime, unit, yuan, type Data } from "./model";
import { aggregate } from "./reports";
import { OpsSync } from "./OpsSync";
import { syncAt, syncInfo } from "./sync";
import type { Save } from "./Ledger";

/** 数据覆盖摘要：一眼看清同步到了什么、还缺什么。 */
export function DataSummary({ d }: { d: Data }) {
  const dates = d.rows.map((r) => r.date).filter(Boolean).sort();
  const works = new Set(d.rows.map((r) => r.date + "|" + r.type + "|" + (r.id || r.title)));
  const periods = ["累计", "7天", "30天"].map(
    (p) => `${p} ${d.rows.filter((r) => r.period === p).length}`,
  );
  const daily = d.daily.filter((x) => x.account === "公众号");
  const dailyDates = daily.map((x) => x.date).sort();
  const dailySum = dailyDates.length
    ? Math.round(daily.reduce((s, x) => s + x.income, 0) * 100) / 100
    : null;
  const dailyMissing =
    dailyDates.length > 1
      ? Math.max(
          0,
          Math.round(
            (Date.parse(dailyDates[dailyDates.length - 1]) -
              Date.parse(dailyDates[0])) /
              86400000,
          ) +
            1 -
            dailyDates.length,
        )
      : 0;
  const trafficDays = aggregate(d).days.filter((x) => x.traffic?.全部 != null);
  const trafficSum = trafficDays.reduce((s, x) => s + (x.traffic?.全部 ?? 0), 0);
  const fansDays = (d.fans ?? [])
    .filter((x) => /^\d{4}-\d\d-\d\d$/.test(x.date) && typeof x.total === "number")
    .sort((a, b) => a.date.localeCompare(b.date));
  const fansLast = fansDays.at(-1);
  const live = d.fansLive;
  const fansNow =
    live &&
    typeof live.total === "number" &&
    live.date &&
    (!fansLast || live.date >= fansLast.date)
      ? live
      : null;
  const info = syncInfo();
  const at = syncAt();
  const cards: [string, string | null][] = [
    ["作品数", unit(works.size, "篇")],
    ["作品记录", unit(d.rows.length, "条")],
    ["日收入覆盖", unit(dailyDates.length, "天")],
    ["日收入合计", dailySum == null ? null : yuan(dailySum)],
    ["阅读数据覆盖", unit(trafficDays.length, "天")],
    [
      "阅读人数合计",
      trafficDays.length ? unit(trafficSum, "人次") : null,
    ],
    ["粉丝数据覆盖", unit(fansDays.length, "天")],
    [
      "当前粉丝人数",
      fansNow
        ? unit(fansNow.total, "人")
        : fansLast
          ? unit(fansLast.total, "人")
          : null,
    ],
  ];
  const diff =
    dailySum != null && info.incomeTotal != null
      ? Math.round((info.incomeTotal - dailySum) * 100) / 100
      : null;
  return (
    <section>
      <h2>数据覆盖</h2>
      <div className="okpi">
        {cards.map(([h, v]) => (
          <div key={h}>
            {h}
            <b>{v ?? "—"}</b>
          </div>
        ))}
      </div>
      <p>
        作品发布区间 {dates[0] ?? "—"} ~ {dates[dates.length - 1] ?? "—"} · 日收入{" "}
        {dailyDates.length} 天（{dailyDates[0] ?? "—"} ~ {dailyDates[dailyDates.length - 1] ?? "—"}
        {dailyMissing ? `，缺 ${dailyMissing} 天` : ""}）· 阅读{" "}
        {trafficDays.length} 天（{trafficDays[0]?.date ?? "—"} ~{" "}
        {trafficDays[trafficDays.length - 1]?.date ?? "—"}）· 粉丝{" "}
        {fansDays.length} 天（{fansDays[0]?.date ?? "—"} ~{" "}
        {fansLast?.date ?? "—"}，T+1 累计 {fansLast ? unit(fansLast.total, "人") : "—"}
        {fansNow ? `；首页实时 ${unit(fansNow.total, "人")}（${fansNow.date}，含当日）` : ""}）
        {info.generatedAt ? ` · 快照生成 ${fmtTime(info.generatedAt)}` : ""}
        {at ? ` · 上次同步 ${fmtTime(at)}` : " · 尚未同步"}
      </p>
      <p>
        作品记录 = 每篇作品按周期各存一条：{periods.join(" / ")}；日收入=流量主广告收入（不含赞赏/付费/带货）；阅读人数合计为每日阅读人数按日加总（人次，非跨日去重）
        {diff ? `；逐日广告收入合计与流量主概览累计相差 ${yuan(Math.abs(diff))}，以后台两处口径为准，未做调整` : ""}
        。
      </p>
      <p>
        已接入：作品（累计/7天/30天）、账号每日广告收入、流量主收入汇总、每日阅读/分享/收藏/发表（含渠道分项）、每日粉丝增长（新增关注/取消关注/净增/累计关注，全部来源 T+1）+ 首页实时总用户数（含当日）。待补：广告位分项、对标账号。
      </p>
    </section>
  );
}

/** 数据页「同步与覆盖」tab。 */
export function DataSync({ d, save, notify }: { d: Data; save: Save; notify: (s: string) => void }) {
  return (
    <>
      <OpsSync save={save} notify={notify} />
      <DataSummary d={d} />
    </>
  );
}
