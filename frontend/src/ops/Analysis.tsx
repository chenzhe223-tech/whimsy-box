import { lazy, Suspense, useMemo, useState } from "react";
import { channels, day, fmt, topics, type Data } from "./model";
import { workProfiles } from "./insights";
import { Report, type Save } from "./Ledger";
import { Research, Simulator } from "./Research";
import { TopicAdvice } from "./AdviceView";
import { download } from "./vault";
import type { StudioSeed } from "../components/StudioView";

const Trends = lazy(() => import("./Trends"));

/** 作品档案列定义：标题列自适应（超长省略），其余列固定宽度，数字右对齐。 */
const cols: {
  label: string;
  unit?: string;
  num?: boolean;
  w?: number;
}[] = [
  { label: "发布日期", w: 92 },
  { label: "标题" },
  { label: "类型", w: 84 },
  { label: "领域", w: 72 },
  { label: "累计阅读", unit: "人", num: true, w: 70 },
  { label: "点赞", num: true, w: 44 },
  { label: "分享", num: true, w: 44 },
  { label: "留言", num: true, w: 44 },
  { label: "7天广告收入", unit: "元", num: true, w: 96 },
  { label: "30天阅读", unit: "人", num: true, w: 70 },
  { label: "30天收藏", num: true, w: 66 },
  { label: "30天新增关注", unit: "人", num: true, w: 94 },
  { label: "RPM", unit: "元/千次阅读", num: true, w: 78 },
  { label: "千读涨粉", unit: "人/千读", num: true, w: 72 },
];
const colTitle = (c: (typeof cols)[number]) =>
  c.unit ? `${c.label}（${c.unit}）` : c.label;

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
      cols.map((c) => esc(colTitle(c))).join(","),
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
          <table className="owork">
            <colgroup>
              {cols.map((c, i) => (
                <col key={c.label} style={i === 1 ? undefined : { width: c.w }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.label} className={c.num ? "num" : undefined}>
                    {c.label}
                    {c.unit && <small>{c.unit}</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.date + p.type + p.title}>
                  <td className="odate">{p.date}</td>
                  <td>
                    <div className="owt" title={p.title}>
                      {p.url ? (
                        <a href={p.url} target="_blank" rel="noreferrer">
                          {p.title}
                          <span aria-hidden="true"> ↗</span>
                        </a>
                      ) : (
                        p.title
                      )}
                    </div>
                  </td>
                  <td>{p.type}</td>
                  <td className="omuted">{p.topic || "—"}</td>
                  <td className="num">{cell(p.reads)}</td>
                  <td className="num">{cell(p.like)}</td>
                  <td className="num">{cell(p.share)}</td>
                  <td className="num">{cell(p.comment)}</td>
                  <td className="num">{cell(p.income)}</td>
                  <td className="num">{cell(p.reads30)}</td>
                  <td className="num">{cell(p.save30)}</td>
                  <td className="num">{cell(p.fans30)}</td>
                  <td className="num">{cell(p.rpm)}</td>
                  <td className="num">{cell(p.fansPerK)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** 分析中心：内容表现 / 收入 / 结构洞察 / 下轮选题 四个 tab。 */
export function Analysis({
  d,
  save,
  studio,
  tab,
  onNav,
}: {
  d: Data;
  save: Save;
  studio: (s: StudioSeed) => void;
  tab: number;
  onNav?: (center: number, tab?: number) => void;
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
  if (tab === 3) return <TopicAdvice d={d} onNav={onNav} />;
  return (
    <>
      <WorkTable d={d} />
      <Report d={d} save={save} />
    </>
  );
}
