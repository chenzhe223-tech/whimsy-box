import { fmt, type Data } from "./model";
import { aggregate } from "./reports";
import { OpsSync } from "./OpsSync";
import { syncAt, syncInfo } from "./sync";
import type { Save } from "./Ledger";

const fmtTime = (s?: string) =>
  s && Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString("zh-CN") : "";

/** 数据覆盖摘要：一眼看清同步到了什么、还缺什么。 */
export function DataSummary({ d }: { d: Data }) {
  const dates = d.rows.map((r) => r.date).filter(Boolean).sort();
  const works = new Set(d.rows.map((r) => r.date + "|" + r.type + "|" + (r.id || r.title)));
  const daily = d.daily.filter((x) => x.account === "公众号");
  const dailyDates = daily.map((x) => x.date).sort();
  const trafficDays = aggregate(d).days.filter((x) => x.traffic?.全部 != null);
  const trafficSum = trafficDays.reduce((s, x) => s + (x.traffic?.全部 ?? 0), 0);
  const info = syncInfo();
  const at = syncAt();
  return (
    <section>
      <h2>数据覆盖</h2>
      <div className="okpi">
        {[
          ["作品数", works.size],
          ["作品行数", d.rows.length],
          ["账号日收入", dailyDates.length + " 天"],
          ["日收入合计 ¥", dailyDates.length ? fmt(daily.reduce((s, x) => s + x.income, 0)) : null],
          ["每日阅读", trafficDays.length + " 天"],
          ["阅读合计", trafficDays.length ? fmt(trafficSum) : null],
        ].map(([h, v]) => (
          <div key={String(h)}>
            {h}
            <b>{v == null ? "—" : typeof v === "number" ? fmt(v) : v}</b>
          </div>
        ))}
      </div>
      <p>
        作品区间 {dates[0] ?? "—"} ~ {dates.at(-1) ?? "—"} · 日收入区间{" "}
        {dailyDates[0] ?? "—"} ~ {dailyDates.at(-1) ?? "—"}
        {trafficDays.length
          ? ` · 每日阅读 ${trafficDays[0].date} ~ ${trafficDays[trafficDays.length - 1].date}`
          : ""}
        {info.generatedAt ? ` · 快照生成 ${fmtTime(info.generatedAt)}` : ""}
        {at ? ` · 上次同步 ${fmtTime(at)}` : " · 尚未同步"}
      </p>
      <p>
        已接入：作品（累计/7天/30天）、账号每日广告收入、流量主收入汇总、每日阅读/分享/收藏/发表（含渠道分项）。待补：广告位分项、对标账号。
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
