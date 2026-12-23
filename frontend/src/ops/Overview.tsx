import { fmt, fmtPct, fmtTime, yuan, type Data } from "./model";
import { insights, kpis } from "./insights";
import { syncAt, syncInfo } from "./sync";

/** 总览：4 个核心 KPI + 规则版本周结论 + 数据状态 + 快捷入口。 */
export function Overview({
  d,
  hidden,
  onNav,
}: {
  d: Data;
  hidden: boolean;
  onNav: (center: number, tab?: number) => void;
}) {
  const k = kpis(d);
  const list = insights(d);
  const info = syncInfo();
  const at = syncAt();
  const kpi: [string, string | null][] = [
    ["昨日广告收入", yuan(k.yesterday)],
    ["本月广告收入", yuan(k.month)],
    [
      k.rpm != null ? "近7天千人收入" : "近7天广告收入",
      yuan(k.rpm ?? k.week),
    ],
    ["月目标进度", k.targetPct == null ? null : fmtPct(k.targetPct)],
  ];
  return (
    <>
      <section className="osummary">
        <div className="okpi">
          {kpi.map(([h, v]) => (
            <div key={h}>
              {h}
              <b>{hidden ? "•••" : v ?? "—"}</b>
            </div>
          ))}
        </div>
        <p>
          月目标 ¥{fmt(k.monthTarget)} · 已录 {k.monthDays} 天 · 广告收入数据至{" "}
          {k.incomeTail}
          {k.rpm != null
            ? ` · 近 7 天千人收入按 ${k.rpmDays} 个配对日计算（${yuan(k.rpmIncome)} ÷ ${fmt(k.rpmReads)} 人次 × 1000）`
            : " · 近 7 天缺少收入与阅读配对日，千人收入暂不可算"}
        </p>
      </section>

      <section>
        <div className="orow">
          <h2>本周结论</h2>
          <button onClick={() => onNav(1, 3)}>下轮选题建议 →</button>
          <button onClick={() => onNav(1, 0)}>看分析 →</button>
        </div>
        {hidden ? (
          <p>经营数据已隐藏，点击上方「显示经营数据」查看。</p>
        ) : list.length ? (
          <ul className="oinsight">
            {list.map((x) => (
              <li key={x.tag}>
                <em>{x.tag}</em>
                <span>{x.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>数据还不够生成结论，先去「数据」页同步或补录作品数据。</p>
        )}
      </section>

      <section>
        <div className="orow">
          <h2>数据与待办</h2>
          <button onClick={() => onNav(3, 0)}>数据页 →</button>
          <button onClick={() => onNav(2, 1)}>去选题 →</button>
        </div>
        <p>
          {info.rows
            ? `同步中心：作品记录 ${info.rows} 条 · 账号日收入 ${info.dailyDays ?? 0} 天 · 阅读数据 ${info.trafficDays ?? 0} 天 · 快照 ${fmtTime(info.generatedAt) || "—"}`
            : "尚未配置同步中心，本机数据可能不是最新。"}
          {at ? ` · 上次同步 ${fmtTime(at)}` : ""}
        </p>
        <p>
          {d.plans.filter((p) => p.review && p.review <= new Date().toISOString().slice(0, 10) && p.stage !== "已归档").length
            ? "有选题到了复盘日期，见上方结论或「选题 → 计划与复盘」。"
            : "暂无到期的复盘选题。选题评估后可在「选题 → 计划与复盘」排期。"}
        </p>
      </section>
    </>
  );
}
