import { lazy, Suspense, useMemo, useState } from "react";
import { channels, day, fmt, topics, type Data } from "./model";
import { workProfiles } from "./insights";
import { Report, type Save } from "./Ledger";
import { Research, Simulator } from "./Research";
import { download } from "./vault";
import type { StudioSeed } from "../components/StudioView";

const Trends = lazy(() => import("./Trends"));

const cols = [
  "发布日期",
  "标题",
  "类型",
  "领域",
  "累计阅读（人）",
  "点赞",
  "分享",
  "留言",
  "7天广告收入（元）",
  "30天阅读（人）",
  "30天收藏",
  "30天新增关注（人）",
  "RPM（元/千次阅读）",
  "千读涨粉（人/千读）",
];

/** 作品档案：每篇作品一行，把累计/7天/30天三种口径并排展示，只读派生。 */
export function WorkTable({ d }: { d: Data }) {
  const all = useMemo(() => workProfiles(d), [d]);
  const [topic, T] = useState("全部领域"),
    [type, K] = useState("全部类型"),
    [q, Q] = useState(""),
    [sort, S] = useState(0);
  const list = all
    .filter(
      (p) =>
        (topic === "全部领域" || p.topic === topic) &&
        (type === "全部类型" || p.type === type) &&
        (!q || p.title.toLowerCase().includes(q.toLowerCase())),
    )
    .sort((a, b) => {
      if (sort === 0) return b.date.localeCompare(a.date);
      const key = (
        ["income", "reads", "rpm", "fansPerK"] as const
      )[sort - 1];
      return ((b[key] ?? -1) as number) - ((a[key] ?? -1) as number);
    });
  const cell = (v: number | null) => (v == null ? "—" : fmt(v));
  function exportCSV() {
    const esc = (s: string) => '"' + s.replaceAll('"', '""') + '"';
    const lines = [
      cols.map(esc).join(","),
      ...list.map((p) =>
        [
          p.date,
          p.title,
          p.type,
          p.topic,
          p.reads,
          p.like,
          p.share,
          p.comment,
          p.income,
          p.reads30,
          p.save30,
          p.fans30,
          p.rpm == null ? null : p.rpm.toFixed(2),
          p.fansPerK == null ? null : p.fansPerK.toFixed(2),
        ]
          .map((v) => esc(v == null ? "" : String(v)))
          .join(","),
      ),
    ];
    download("DAVYLAB_作品档案_" + day() + ".csv", "\ufeff" + lines.join("\n"));
  }
  return (
    <section>
      <div className="orow">
        <h2>作品档案</h2>
        <select value={topic} onChange={(e) => T(e.target.value)}>
          {["全部领域", ...topics].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select value={type} onChange={(e) => K(e.target.value)}>
          {["全部类型", ...channels].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select value={sort} onChange={(e) => S(+e.target.value)}>
          {["按日期", "按7天收入", "按累计阅读", "按RPM", "按千读涨粉"].map((t, i) => (
            <option key={t} value={i}>
              {t}
            </option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => Q(e.target.value)}
          placeholder="搜索标题"
        />
        <button onClick={exportCSV} disabled={!list.length}>
          导出 CSV
        </button>
      </div>
      <p>
        共 {list.length} 篇（每篇一行）。累计=抓取日快照；7 天广告收入=后台发布后 7 日内口径（元）；30 天=详情页口径（阅读人数/收藏/新增关注）；RPM=7 天广告收入÷30 天阅读人数×1000（元/千次阅读，两个统计窗口不同，仅作横向参考）；千读涨粉=30 天新增关注÷30 天阅读人数×1000（人/千读）；分子分母齐全时才计算。
      </p>
      {!list.length ? (
        <p>暂无作品数据，请先同步或导入。</p>
      ) : (
        <div className="oscroll">
          <table>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.date + p.type + p.title}>
                  <td>{p.date}</td>
                  <td>
                    {p.url ? (
                      <a href={p.url} target="_blank" rel="noreferrer">
                        {p.title} ↗
                      </a>
                    ) : (
                      p.title
                    )}
                  </td>
                  <td>{p.type}</td>
                  <td>{p.topic || "—"}</td>
                  <td>{cell(p.reads)}</td>
                  <td>{cell(p.like)}</td>
                  <td>{cell(p.share)}</td>
                  <td>{cell(p.comment)}</td>
                  <td>{cell(p.income)}</td>
                  <td>{cell(p.reads30)}</td>
                  <td>{cell(p.save30)}</td>
                  <td>{cell(p.fans30)}</td>
                  <td>{cell(p.rpm)}</td>
                  <td>{cell(p.fansPerK)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** 分析中心：内容表现 / 收入 / 结构洞察 三个 tab。 */
export function Analysis({
  d,
  save,
  studio,
  tab,
}: {
  d: Data;
  save: Save;
  studio: (s: StudioSeed) => void;
  tab: number;
}) {
  if (tab === 1)
    return (
      <>
        <Suspense fallback={<p>载入趋势…</p>}>
          <Trends d={d} />
        </Suspense>
        <Simulator d={d} />
      </>
    );
  if (tab === 2) return <Research d={d} save={save} studio={studio} />;
  return (
    <>
      <WorkTable d={d} />
      <Report d={d} save={save} />
    </>
  );
}
