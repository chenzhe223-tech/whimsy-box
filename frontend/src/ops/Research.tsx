import { useState } from "react";
import {
  latest,
  fmt,
  unit,
  yuan,
  rate,
  classify,
  channels,
  windows,
  type Data,
} from "./model";
import { aggregate, workKey, total, stats, type Tags } from "./reports";
import type { Save } from "./Ledger";
import { download } from "./vault";
import type { StudioSeed } from "../components/StudioView";
const median = (a: number[]) => {
  a.sort((x, y) => x - y);
  return a.length
    ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
    : null;
};
function structure(t: string) {
  return /怎么|如何|教你|必看|清单|攻略|指南/.test(t)
    ? "实用指南"
    : /？|\?|为何|为什么|谁能/.test(t)
      ? "疑问"
      : /\d/.test(t)
        ? "数字"
        : /我|我们|记忆/.test(t)
          ? "叙事"
          : "陈述";
}
const destinations = ["INKORA", "WorldToon", "Vibe Studio", "KNOWA", "LinkR"];
export function Relay({
  evidence,
  id,
  title,
  goal,
  angle,
}: {
  id: string;
  title: string;
  goal: string;
  angle: string;
  evidence?:string;
}) {
  const [to, T] = useState(0),
    [copied, C] = useState(false);
  const task = [
    "选题研究与文章排版，标注可核实来源",
    "按故事推进逐张制作独立漫画，禁止拼图",
    "创作可实拍的分镜、旁白与时间轴",
    "核对一手数据，列出证据与局限",
    "核对真实位置、交通和旅行动线",
  ][to];
  const pack = {
    schema: "davylab.radar.brief.v3",
    topicId: id,
    workId: id + "|" + destinations[to],
    title,
    goal,
    angle,
    target: destinations[to],
    task: [task,evidence].filter(Boolean).join("\n"),
    brand: "By DAVYLAB",
  };
  return (
    <details>
      <summary>跨应用移交 · 选题与研究材料</summary>
      <div className="orow">
        <select
          value={to}
          onChange={(e) => {
            T(+e.target.value);
            C(false);
          }}
        >
          {destinations.map((x, i) => (
            <option key={x} value={i}>
              {x}
            </option>
          ))}
        </select>
        <button
          onClick={() =>
            download(
              destinations[to].replace(" ", "-") + ".json",
              JSON.stringify(pack, null, 2),
            )
          }
        >
          下载任务包
        </button>
        <button
          onClick={() =>
            navigator.clipboard
              .writeText([title, angle, goal, pack.task, "By DAVYLAB"].join("\n"))
              .then(() => C(true))
              .catch(() =>
                download("brief.txt", pack.task + "\n" + title + "\n" + angle),
              )
          }
        >
          {copied ? "已复制" : "复制任务"}
        </button>
      </div>
      <small>{task} · 手动交接，不自动发送</small>
    </details>
  );
}
const labels = {
  topic: "内容领域",
  format: "内容形式",
  series: "系列名称",
  style: "视觉风格",
  cover: "封面素材链接",
  source: "来源及选题编号",
  tool: "制作工具",
  minutes: "制作分钟",
  cost: "成本（元）",
  pages: "图片数 / 字数",
  hour: "发布时间",
  notes: "后续创作建议",
};
export function Research({
  d,
  save,
  studio,
}: {
  d: Data;
  save: Save;
  studio: (v: StudioSeed) => void;
}) {
  const { windows: reports } = aggregate(d);
  const [span, W] = useState(""),
    [q, Q] = useState(""),
    [group, G] = useState(0),
    [focus, F] = useState(""),
    [channel, C] = useState("全部"),
    [period, P] = useState("7天"),
    [format, U] = useState(channels[0]);
  const report = reports.find((r) => r.span === span) ?? reports[0];
  const records = latest(d.rows);
  const list = (
    report?.works ??
    records.map((r) => ({
      title: r.title,
      date: r.date,
      counts: { 全部: r.v[0] ?? undefined } as Record<string, number>,
    }))
  ).map((w) => {
    const k = workKey(w.date, w.title),
      tags = d.tags?.[k];
    const matched = records.filter(
      (r) => r.title === w.title && r.date === w.date,
    );
    const row = matched.length === 1 ? matched[0] : undefined;
    return {
      ...w,
      k,
      tags,
      row,
      values: [
        structure(w.title),
        tags?.style || "未标注",
        tags?.topic || row?.topic || classify(w.title),
        tags?.series || row?.series || "未标注",
        tags?.format || row?.type || "未标注",
      ],
    };
  });
  const visible = list
    .filter(
      (w) =>
        [w.title, ...w.values]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()) &&
        (channel === "全部条目" || w.counts[channel] != null),
    )
    .sort((a, b) => (b.counts[channel] ?? 0) - (a.counts[channel] ?? 0));
  const current = list.find((w) => w.k === focus) ?? visible[0];
  const data = d.rows.filter((r) => r.type === format && r.period === period);
  const valid = data.filter((r) => rate([r]) != null);
  const mr = median(valid.map((r) => r.v[0]!)),
    mp = median(valid.map((r) => rate([r])!));
  const mean = stats(report?.dates ?? []).reads;
  const groups = [...new Set(visible.map((w) => w.values[group]))];
  return (
    <>
      <section>
        <div className="orow">
          <h2>作品档案 · 爆款研究室</h2>
          <select
            aria-label="榜单周期"
            value={report?.span ?? ""}
            onChange={(e) => {
              W(e.target.value);
              F("");
            }}
          >
            {reports.map((r) => (
              <option key={r.span}>{r.span}</option>
            ))}
          </select>
        </div>
        <p>
          本期 {list.length}{" "}
          个可识别条目。「全部」为全渠道榜单，「全部条目」含仅在分渠道出现的作品。按发布日期和标题合并渠道。榜单可能只覆盖部分作品，区间阅读不代替单篇累计数据。
        </p>
        <div className="orow">
          <input
            placeholder="搜索标题、领域或系列"
            value={q}
            onChange={(e) => {
              Q(e.target.value);
              F("");
            }}
          />
          <select
            aria-label="作品渠道"
            value={channel}
            onChange={(e) => {
              C(e.target.value);
              F("");
            }}
          >
            {[
              ...new Set([
                "全部",
                "全部条目",
                ...list.flatMap((w) => Object.keys(w.counts)),
              ]),
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="对比维度"
            value={group}
            onChange={(e) => G(+e.target.value)}
          >
            {["标题结构", "视觉风格", "内容领域", "系列", "内容形式"].map(
              (x, i) => (
                <option key={x} value={i}>
                  {x}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="oscroll">
          <table>
            <thead>
              <tr>
                {[
                  "维度",
                  "样本（篇）",
                  "篇均阅读（人）",
                  "阅读中位数（人）",
                  "匹配收入（元）",
                  "分享 / 收藏",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const groupRows = visible.filter((w) => w.values[group] === g),
                  v = groupRows
                    .map(
                      (w) =>
                        w.counts[channel === "全部条目" ? "全部" : channel],
                    )
                    .filter((x) => x != null);
                const measure = (i: number) =>
                  fmt(total(groupRows.map((w) => w.row?.v[i])));
                return (
                  <tr key={g}>
                    <td>{g}</td>
                    <td>{v.length}</td>
                    <td>{fmt(v.length ? total(v)! / v.length : null)}</td>
                    <td>{fmt(median(v))}</td>
                    <td>{measure(1)}</td>
                    <td>
                      {measure(5)} / {measure(6)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          收入及互动仅来自唯一匹配的单篇快照，使用最新周期，与渠道榜单统计期可能不同。标题结构采用关键词初分。
        </p>
      </section>
      <div className="osplit">
        <section>
          <h3>
            {channel} · {visible.length} 篇
          </h3>
          <div className="r-list">
            {visible.map((w, i) => (
              <button
                key={w.k}
                className="opick"
                aria-pressed={w === current}
                onClick={() => F(w.k)}
              >
                <em>{i + 1}</em>
                <span>
                  {w.title}
                  <small>
                    {w.date} · {w.values[0]}
                  </small>
                </span>
                <strong>
                  {w.counts[channel === "全部条目" ? "全部" : channel] ?? "—"}
                </strong>
              </button>
            ))}
          </div>
        </section>
        {current && (
          <section key={current.k}>
            <h3>{current.title}</h3>
            <p>
              {Object.entries(current.counts)
                .map(([k, v]) => k + " " + fmt(v))
                .join(" · ")}
            </p>
            <p>
              区间阅读占比{" "}
              {mean && current.counts.全部 != null
                ? fmt((current.counts.全部 * 100) / mean) + "%"
                : "—"}{" "}
              · 单篇收入{" "}
              {current.row?.v[1] != null
                ? yuan(current.row.v[1])
                : "待评估"}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(
                  new FormData(e.currentTarget),
                ) as unknown as Tags;
                for (const k of ["minutes", "cost", "pages"] as const)
                  f[k] = Number(f[k]);
                void save(
                  (a) => ({ ...a, tags: { ...a.tags, [current.k]: f } }),
                  "档案已保存",
                );
              }}
            >
              <div className="oform">
                {(Object.keys(labels) as (keyof Tags)[]).map((k) => (
                  <label key={k}>
                    {labels[k]}
                    <input
                      name={k}
                      type={
                        ["minutes", "cost", "pages"].includes(k)
                          ? "number"
                          : k === "hour"
                            ? "time"
                            : "text"
                      }
                      step={k === "cost" ? ".01" : undefined}
                      min="0"
                      defaultValue={
                        current.tags?.[k] ??
                        (k === "topic"
                          ? current.values[2]
                          : k === "series"
                            ? current.row?.series
                            : k === "format"
                              ? current.row?.type
                              : "")
                      }
                    />
                  </label>
                ))}
              </div>
              <button>保存作品档案</button>
            </form>
            <p>
              延展方向 ·{" "}
              {current.values[0] === "实用指南"
                ? "将最容易混淆的两项做成对照图"
                : "复核后续变化，解释对普通读者的实际影响"}
            </p>
            <button
              className="primary"
              onClick={() =>
                studio({
                  topicTitle: current.title + " · 下一期",
                  presetCustomInstruction:
                    "延展原作《" +
                    current.title +
                    "》，保留" +
                    current.values[0] +
                    "标题结构，补充新事实，避免重复。" +
                    (current.tags?.style || ""),
                })
              }
            >
              策划系列下一期
            </button>
            <Relay
              id={current.k}
              title={current.title}
              angle="保留原作结构，核实新进展"
              goal="系列延展"
            />
          </section>
        )}
      </div>
      <section>
        <div className="orow">
          <h2>阅读与变现四象限</h2>
          <select value={format} onChange={(e) => U(e.target.value)}>
            {channels.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select value={period} onChange={(e) => P(e.target.value)}>
            {windows.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <p>
          同渠道同周期有效 {valid.length} 篇 · 阅读中位数 {unit(mr, "人")} · 千人收入中位数{" "}
          {mp == null ? "—" : yuan(mp) + "（元/千次阅读）"} · 至少 2 条明确归因的有效样本，低于 5
          条仅作初步观察。榜单未匹配收入的作品均待评估。
        </p>
        <div className="r-matrix">
          {[
            "流量型 · 促进关注",
            "明星型 · 延展系列",
            "待优化 · 控制成本",
            "潜力型 · 优化封面",
          ].map((name, i) => {
            const bucket = valid.filter(
              (r) =>
                valid.length > 1 &&
                (r.v[0]! >= mr! ? 0 : 2) + (rate([r])! >= mp! ? 1 : 0) === i,
            );
            return (
              <div key={name}>
                <b>
                  {name} · {bucket.length}
                </b>
                {bucket.map((r, j) => (
                  <p key={j}>
                    {r.title} · 千人收入 {yuan(rate([r]))}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
export function Simulator({ d }: { d: Data }) {
  const records = aggregate(d)
      .days.slice(-7)
      .filter((x) => x.traffic?.全部 != null),
    current = stats(records),
    [v, V] = useState([
      d.target,
      Math.round((current.reads ?? 7000) / (records.length || 7)),
      Number((current.rpm ?? 3).toFixed(2)),
      3,
      30,
      0,
    ]);
  const [goal, read, rpm, freq, time, cost] = v,
    gross = read * rpm * 0.03,
    net = gross - cost,
    hours = time * freq * 0.5;
  return (
    <section>
      <h2>月度增长模拟</h2>
      <p>
        按 30 天估算，采用近 7
        个记录日作为初值，缺失时使用可调整的情景值。净收入仅扣除填写的制作成本。
      </p>
      <div className="okpi r-kpi">
        {(
          [
            ["预计毛收入", yuan(gross)],
            ["扣成本后", yuan(net)],
            ["目标缺口", yuan(Math.max(0, goal - net))],
            ["每小时净收入", hours ? yuan(net / hours) : "—"],
          ] as [string, string | null][]
        ).map(([t, v]) => (
          <div key={t}>
            {t}
            <b>{v ?? "—"}</b>
          </div>
        ))}
      </div>
      {[
        "月净收入目标（元）",
        "每日阅读人数（人）",
        "千人收入（元/千次阅读）",
        "每日发表篇数（篇）",
        "单篇制作分钟（分钟）",
        "每月制作成本（元）",
      ].map((t, i) => (
        <label className="r-slider" key={t}>
          {t}
          {["range", "number"].map((k) => (
            <input
              key={k}
              type={k}
              aria-label={t + k}
              min={0}
              step={i === 2 ? 0.01 : 1}
              max={Math.max(v[i], [5000, 50000, 25, 15, 240, 1500][i])}
              value={v[i]}
              onChange={(e) =>
                V(v.map((x, j) => (i === j ? Math.max(0, +e.target.value) : x)))
              }
            />
          ))}
        </label>
      ))}
      <h3>
        {rpm
          ? "达到目标需日均 " +
            fmt(Math.ceil(((goal + cost) * 1000) / 30 / rpm)) +
            " 名读者"
          : "千人收入为零，无法推算目标"}
      </h3>
      <p>每月投入 {fmt(hours)} 小时。增加发表数量不会自动增加阅读量。</p>
    </section>
  );
}
