import { useState } from "react";
import {
  day,
  headers,
  channels,
  windows,
  parseCSV,
  parseRows,
  merge,
  fmt,
  unit,
  yuan,
  rate,
  latest,
  key,
  topics,
  type Data,
  type Row,
} from "./model";
import { download } from "./vault";
export type Save = (fn: (d: Data) => Data, msg?: string) => Promise<void>;
export function Importer({ d, save }: { d: Data; save: Save }) {
  const [input, set] = useState(""),
    [error, warn] = useState(""),
    [draft, show] = useState<Row[]>([]);
  const [edit, change] = useState<string[]>(
    headers.map((_, i) => [day(), "", channels[0], "", "累计"][i] || ""),
  );
  function preview(src: unknown[][]) {
    show([]);
    warn("");
    try {
      const a = parseRows(src);
      if (merge([], a).length !== a.length)
        throw Error("文件包含重复作品和周期，请先合并");
      show(a);
    } catch (e) {
      warn(String(e));
    }
  }
  const replaced = draft.length + d.rows.length - merge(d.rows, draft).length;
  return (
    <>
      <section>
        <h2>导入作品表现</h2>
        <p>
          仅在当前浏览器解析。首行为表头，每行一篇作品的累计表现。空白代表未知，0
          表示实际为零。账号日收入请单独录入。
        </p>
        <div className="orow">
          <button
            onClick={() =>
              download("RADAR.csv", "\uFEFF" + headers.join(",") + "\r\n")
            }
          >
            下载 CSV 模板
          </button>
          <input
            aria-label="导入文件"
            type="file"
            accept=".xlsx,.csv,.tsv,.txt"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              show([]);
              try {
                if (f.size > 10000000)
                  throw Error("请分批导入，每次不超过 10MB");
                preview(
                  /\.xlsx$/i.test(f.name)
                    ? await (await import("read-excel-file")).default(f)
                    : parseCSV(await f.text()),
                );
              } catch (e) {
                warn(String(e));
              }
            }}
          />
        </div>
        <textarea
          rows={4}
          placeholder="可从 Excel 连同表头粘贴，支持制表符或 CSV"
          value={input}
          onChange={(e) => {
            set(e.target.value);
            show([]);
          }}
        />
        <button
          onClick={() => {
            try {
              preview(parseCSV(input));
            } catch (e) {
              show([]);
              warn(String(e));
            }
          }}
        >
          检查粘贴数据
        </button>
        <details>
          <summary>手动录入 / 查看字段</summary>
          <div className="oform">
            {headers.map((h, i) => (
              <label key={h}>
                {h}
                {[0, 1, 2].includes(i) ? " *" : ""}
                {[2, 4].includes(i) ? (
                  <select
                    value={edit[i]}
                    onChange={(e) =>
                      change(edit.map((x, j) => (i === j ? e.target.value : x)))
                    }
                  >
                    {(i === 2 ? channels : windows).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={i === 0 ? "date" : i >= 8 ? "number" : "text"}
                    value={edit[i]}
                    placeholder={i === 3 ? "留空自动归类" : ""}
                    onChange={(e) =>
                      change(edit.map((x, j) => (i === j ? e.target.value : x)))
                    }
                  />
                )}
              </label>
            ))}
          </div>
          <button onClick={() => preview([headers, edit])}>检查本条</button>
        </details>
        <p>
          类型限 {channels.join(" / ")}。周期限 {windows.join(" / ")}
          。领域建议使用 {topics.join("、")}。编号可从「计划与复盘」复制。
        </p>
        {error && <p role="alert">{error}</p>}
        {!!draft.length && (
          <>
            <h3>
              预览 {draft.length} 条 ·
              同日期、类型、编号或标题及周期相同将整行替换 {replaced} 条
            </h3>
            <Table rows={draft.slice(0, 10)} />
            <button
              className="primary"
              onClick={async () => {
                await save(
                  (a) => ({
                    ...a,
                    rows: merge(a.rows, draft),
                    plans: a.plans.map((p) =>
                      draft.some((r) => r.id === p.key && r.type === p.type)
                        ? { ...p, stage: "复盘中" }
                        : p,
                    ),
                  }),
                  "作品已保存",
                );
                show([]);
              }}
            >
              确认导入
            </button>
          </>
        )}
      </section>
      <section>
        <h2>账号日收入</h2>
        <p>用于月度目标，不与单篇收入相加。同一账号同一天仅保留一条。</p>
        <form
          className="orow"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const x = {
              date: String(f.get("date")),
              account: String(f.get("account")),
              income: Number(f.get("income")),
            };
            await save(
              (a) => ({
                ...a,
                daily: [
                  x,
                  ...a.daily.filter(
                    (r) => r.date !== x.date || r.account !== x.account,
                  ),
                ],
              }),
              "日收入已更新",
            );
          }}
        >
          <input
            aria-label="收入日期"
            type="date"
            name="date"
            required
            defaultValue={day(Date.now() - 86400000)}
            max={day()}
          />
          <select name="account">
            <option>公众号</option>
            <option>独立贴图号</option>
          </select>
          <input
            name="income"
            required
            min="0"
            step="0.01"
            type="number"
            placeholder="收入（元）"
          />
          <button>保存日收入</button>
        </form>
        {d.daily.map((x) => (
          <div className="orow" key={x.date + x.account}>
            {x.date} · {x.account} · ¥{fmt(x.income)}
            <button
              onClick={() =>
                confirm("删除这条日收入？") &&
                save((a) => ({
                  ...a,
                  daily: a.daily.filter(
                    (r) => r.date !== x.date || r.account !== x.account,
                  ),
                }))
              }
            >
              删除
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
const tableCols: { h: string; num?: boolean }[] = [
  { h: "作品" },
  { h: "类型 / 领域" },
  { h: "日期 / 周期" },
  { h: "RPM（元/千次阅读）", num: true },
  { h: "eCPM（元/千次曝光）", num: true },
  { h: "每小时收入（元）", num: true },
  { h: "曝光率（%）", num: true },
  { h: "阅读量（人）", num: true },
  { h: "广告收入（元）", num: true },
  { h: "广告曝光（次）", num: true },
  { h: "新增关注（人）", num: true },
  { h: "耗时（分钟）", num: true },
  { h: "分享", num: true },
  { h: "收藏", num: true },
  { h: "点赞", num: true },
  { h: "留言", num: true },
  { h: "成本（元）", num: true },
  { h: "广告拉取（次）", num: true },
  { h: "字数", num: true },
  { h: "图片数", num: true },
  { h: "系列" },
  { h: "编号" },
];
function Table({ rows, save }: { rows: Row[]; save?: Save }) {
  return (
    <div className="oscroll">
      <table className="oleader">
        <thead>
          <tr>
            {tableCols.map((c) => (
              <th key={c.h} className={c.num ? "num" : undefined}>
                {c.h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={key(r) + r.period}>
              <td>
                <div className="otitle">
                  <span>{r.title}</span>
                  {save && (
                    <button
                      className="odel"
                      title="删除这条作品快照"
                      onClick={() =>
                        confirm("删除这条作品快照？") &&
                        save((d) => ({
                          ...d,
                          rows: d.rows.filter(
                            (x) => key(x) !== key(r) || x.period !== r.period,
                          ),
                        }))
                      }
                    >
                      删除
                    </button>
                  )}
                </div>
              </td>
              <td>
                {r.type} · {r.topic}
              </td>
              <td>
                {r.date} · {r.period}
              </td>
              {[
                rate([r]),
                rate([r], 1, 2),
                rate([r], 1, 4, 60),
                rate([r], 2, 10, 100),
                ...r.v,
              ].map((x, i) => (
                <td key={i} className="num">
                  {fmt(x)}
                </td>
              ))}
              <td>{r.series}</td>
              <td>{r.id}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Report({ d, save }: { d: Data; save: Save }) {
  const [type, T] = useState("全部渠道"),
    [period, P] = useState("最新"),
    [sort, S] = useState(0),
    [from, F] = useState("");
  const all = d.rows.filter(
    (x) => (type === "全部渠道" || x.type === type) && x.date >= from,
  );
  const rows =
    period === "最新" ? latest(all) : all.filter((x) => x.period === period);
  // 广告收入按后台口径只记在「7天」周期行（发布后 7 日内），累计行 v[1] 为空；
  // 这里对累计行补取同作品 7天行的收入，避免「作品收入」合计与排行显示为空。
  const incOf = (r: Row) =>
    r.v[1] ?? all.find((x) => key(x) === key(r) && x.period === "7天")?.v[1];
  const income = rows
    .map(incOf)
    .filter((v): v is number => v != null);
  const rankings = [
    "作品明细",
    "广告收入",
    "阅读 RPM",
    "新增关注",
    "每小时收入",
    "7天后收入",
    "高阅读低 RPM",
    "低阅读高 RPM",
    "系列延展",
  ];
  const groups = [...new Set(rows.map((r) => r.type + " · " + r.topic))];
  const median = (list: number[]) =>
    list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const mr = median(
      rows.map((r) => r.v[0]).filter((v): v is number => v != null),
    ),
    mp = median(rows.flatMap((r) => rate([r]) ?? []));
  function metric(r: Row) {
    const a = all.find((x) => key(x) === key(r) && x.period === "7天")?.v[1],
      b = all.find((x) => key(x) === key(r) && x.period === "30天")?.v[1];
    const rpm = rate([r]);
    return [
      0,
      incOf(r),
      rpm,
      r.v[3],
      rate([r], 1, 4, 60),
      a != null && b != null ? b - a : null,
      rpm != null && rpm < mp && Number(r.v[0]) >= mr ? r.v[0] : null,
      rpm != null && rpm >= mp && Number(r.v[0]) < mr ? rpm : null,
      r.series ? rate([r], 3) : null,
    ][sort];
  }
  const best = rows
    .map((r) => ({ r, m: metric(r) }))
    .filter((x) => x.m != null)
    .sort((a, b) => Number(b.m) - Number(a.m))
    .slice(0, sort ? 10 : rows.length);
  return (
    <>
      <section>
        <div className="orow">
          <h2>作品复盘</h2>
          <select value={type} onChange={(e) => T(e.target.value)}>
            {["全部渠道", ...channels].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select value={period} onChange={(e) => P(e.target.value)}>
            {["最新", ...windows].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <label>
            发布自{" "}
            <input
              type="date"
              value={from}
              onChange={(e) => F(e.target.value)}
            />
          </label>
        </div>
        <p>
          最新按累计、30天、7天、24小时顺序取首个可用周期。比率只计算分子和正分母齐全的记录。建议同渠道、同周期比较。作品收入只汇总已返回 7 天广告收入的作品（当前 {income.length} 篇），与账号日收入（含全部作品与长尾）不是同一口径，不要直接对比。
        </p>
        <div className="okpi">
          {(
            [
              [
                "作品 7 天收入合计",
                income.length
                  ? yuan(income.reduce((a, b) => a + Number(b), 0))
                  : null,
              ],
              ["阅读 RPM", rate(rows) == null ? null : yuan(rate(rows))],
              ["广告 eCPM", rate(rows, 1, 2) == null ? null : yuan(rate(rows, 1, 2))],
              [
                "千读涨粉",
                rate(rows, 3) == null ? null : unit(rate(rows, 3), "人/千读"),
              ],
            ] as [string, string | null][]
          ).map(([h, v]) => (
            <div key={h}>
              {h}
              <b>{v ?? "—"}</b>
            </div>
          ))}
        </div>
        {!rows.length ? (
          <p>当前范围没有作品。请在「数据 → 手动补录」添加微信数据。</p>
        ) : (
          <div className="oscroll">
            <table>
              <thead>
                <tr>
                  {[
                    "渠道 · 领域",
                    "样本",
                    "阅读 RPM",
                    "千读涨粉",
                    "元/小时",
                    "建议",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const rs = rows.filter((r) => r.type + " · " + r.topic === g),
                    rpm = rate(rs),
                    base = rate(rows.filter((r) => r.type === rs[0].type));
                  return (
                    <tr key={g}>
                      <td>{g}</td>
                      <td>{rs.length}</td>
                      <td>{fmt(rpm)}</td>
                      <td>{fmt(rate(rs, 3))}</td>
                      <td>{fmt(rate(rs, 1, 4, 60))}</td>
                      <td>
                        {rs.filter((r) => rate([r]) != null).length < 5 ||
                        rpm == null
                          ? "继续采样"
                          : rpm > (base ?? 0)
                            ? "增测同类"
                            : "优化阅读深度"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section>
        <h2>作品榜单</h2>
        <div className="orow">
          {rankings.map((t, i) => (
            <button key={t} aria-pressed={i === sort} onClick={() => S(i)}>
              {t}
            </button>
          ))}
        </div>
        <p>
          榜单取前 10。高低按当前中位数划分，长尾取 30 天减 7
          天收入，系列按千读涨粉排序。
        </p>
        {sort > 0 &&
          best.map(({ r, m }, i) => (
            <p key={key(r)}>
              {i + 1}　{r.title}　<b>{fmt(m)}</b>
            </p>
          ))}
        {best.length ? (
          <Table rows={best.map((x) => x.r)} save={save} />
        ) : (
          <p>缺少可比数据</p>
        )}
      </section>
    </>
  );
}
