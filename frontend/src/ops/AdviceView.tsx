import { fmt, fmtPct, unit, yuan, type Data } from "./model";
import { topicAdvice, type Level } from "./advice";

const lvClass: Record<Level, string> = {
  加码: "lv-a",
  潜力: "lv-b",
  维持: "lv-c",
  观察: "lv-d",
  收缩: "lv-e",
  空白: "lv-d",
};

const num = (v: number | null, f: (n: number | null) => string) =>
  v == null ? "—" : f(v);

/** 分析 → 下轮选题：根据已发作品数据给出下一轮的方向、篇数与标题写法建议。 */
export function TopicAdvice({
  d,
  onNav,
}: {
  d: Data;
  onNav?: (center: number, tab?: number) => void;
}) {
  const a = topicAdvice(d);
  if (!a.total)
    return (
      <section>
        <h2>下轮选题建议</h2>
        <p>还没有作品数据，请先到「数据 → 同步与覆盖」拉取快照。</p>
      </section>
    );
  return (
    <>
      <section>
        <div className="orow">
          <h2>下轮选题建议</h2>
          <button onClick={() => onNav?.(2, 2)}>去选题中心评估 →</button>
        </div>
        <p>
          依据已发 {a.total} 篇作品（{a.withIncome} 篇有 7 天广告收入、
          {a.with30} 篇有 30 天阅读）。领域按标题关键词自动归类；指数 50
          为全站基准，小样本会向基准收缩，仅用于定方向，不保证单篇结果。
        </p>
        <p className="oadvhead">{a.headline}</p>
        <div className="oadvlist">
          {a.topics.map((t) => (
            <article className="oadv" key={t.topic}>
              <div className="oadv-top">
                <b>{t.topic}</b>
                <span className={"olv " + lvClass[t.level]}>{t.level}</span>
                <span className="oscore">
                  指数 <strong>{t.score ?? "—"}</strong>
                </span>
                <small>
                  {t.n} 篇 · {t.sample}
                </small>
              </div>
              <dl className="oadv-kpi">
                <div>
                  <dt>7 天收入中位</dt>
                  <dd>
                    {num(t.incomeMed, yuan)}
                    <small>{t.incN} 篇有记录</small>
                  </dd>
                </div>
                <div>
                  <dt>{t.reachBasis}中位</dt>
                  <dd>
                    {unit(
                      t.reachBasis === "30 天阅读" ? t.reads30Med : t.readsMed,
                      "人",
                    )}
                    <small>{t.reachBasis === "30 天阅读" ? `${t.r30N} 篇` : "抓取日快照"}</small>
                  </dd>
                </div>
                <div>
                  <dt>RPM 中位</dt>
                  <dd>{num(t.rpmMed, yuan)}</dd>
                </div>
                <div>
                  <dt>千读涨粉中位</dt>
                  <dd>{unit(t.fpkMed, "人/千读")}</dd>
                </div>
                <div>
                  <dt>收藏率中位</dt>
                  <dd>{fmtPct(t.saveRateMed)}</dd>
                </div>
                <div>
                  <dt>占已发作品</dt>
                  <dd>{fmtPct(t.share)}</dd>
                </div>
              </dl>
              <p className="oadv-text">{t.advice}</p>
              {!!t.tops.length && (
                <p className="oadv-tops">
                  代表作品：
                  {t.tops
                    .map(
                      (w) =>
                        `《${w.title}》` +
                        (w.income != null ? ` 7天 ${yuan(w.income)}` : "") +
                        (w.reads30 != null
                          ? ` · 30天阅读 ${fmt(w.reads30)} 人`
                          : w.reads != null
                            ? ` · 累计阅读 ${fmt(w.reads)} 人`
                            : ""),
                    )
                    .join("；")}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2>标题结构怎么选</h2>
        <p>
          按标题关键词初分（与「结构洞察」同一套规则），比较各写法的阅读中位与涨粉、收藏表现。
        </p>
        <div className="oscroll">
          <table className="opattern">
            <thead>
              <tr>
                <th>标题结构</th>
                <th className="num">样本（篇）</th>
                <th className="num">累计阅读中位（人）</th>
                <th className="num">30天阅读中位（人）</th>
                <th className="num">7天收入中位（元）</th>
                <th className="num">千读涨粉中位（人/千读）</th>
                <th className="num">收藏率中位</th>
                <th>建议</th>
              </tr>
            </thead>
            <tbody>
              {a.patterns.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="num">{p.n}</td>
                  <td className="num">{fmt(p.readsMed)}</td>
                  <td className="num">{fmt(p.reads30Med)}</td>
                  <td className="num">{fmt(p.incomeMed)}</td>
                  <td className="num">{fmt(p.fpkMed)}</td>
                  <td className="num">{fmt(p.saveRateMed)}</td>
                  <td className="otext">{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          全站基准：7 天收入中位 {yuan(a.base.income)}、30 天阅读中位{" "}
          {unit(a.base.reads30, "人")}、累计阅读中位 {unit(a.base.reads, "人")}
          、千读涨粉中位 {unit(a.base.fpk, "人/千读")}、收藏率中位{" "}
          {fmtPct(a.base.saveRate)}。
        </p>
      </section>
    </>
  );
}
