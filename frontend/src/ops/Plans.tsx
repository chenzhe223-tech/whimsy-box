import { useMemo, useState } from "react";
import { day, fmt, stages, type Data, type Plan } from "./model";
import type { Save } from "./Ledger";
import { workProfiles } from "./insights";
import {
  calibrate,
  nextTid,
  reviewPlan,
  reviewStats,
  type PlanReview,
} from "./topic";

/** 计划与复盘：选题档案状态机 + 自动回填作品 + 预测 vs 实际对比 + 权重校准。 */
export function Plans({ d, save }: { d: Data; save: Save }) {
  const [filter, F] = useState("");
  const prof = useMemo(() => workProfiles(d), [d]);
  const stats = useMemo(() => reviewStats(d.plans, d, prof), [d, prof]);
  const cal = useMemo(() => calibrate(d.plans, d, prof), [d, prof]);
  const reviews = useMemo(() => {
    const m = new Map<string, PlanReview>();
    for (const p of d.plans) {
      const r = reviewPlan(p, d, prof);
      if (r) m.set(p.key + "|" + p.type, r);
    }
    return m;
  }, [d, prof]);
  const list = d.plans
    .filter((p) =>
      [p.title, p.series, p.stage, p.tid, p.topic, p.verdict]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
    )
    .sort((a, b) => (a.review || "z").localeCompare(b.review || "z"));
  const addManual = () => {
    const title = window.prompt("选题标题");
    if (!title?.trim()) return;
    const tid = nextTid(d.plans);
    const plan: Plan = {
      key: tid,
      tid,
      title: title.trim(),
      url: "",
      topic: "",
      type: "公众号文章",
      series: "",
      stage: stages[0],
      link: "",
      review: "",
      angle: "",
    };
    void save((a) => ({ ...a, plans: [plan, ...a.plans] }), `已新建选题 ${tid}`);
  };
  return (
    <>
      <section>
        <div className="orow">
          <h2>计划与复盘 · {d.plans.length}</h2>
          <button onClick={addManual}>新建选题</button>
        </div>
        <input
          value={filter}
          onChange={(e) => F(e.target.value)}
          placeholder="按标题、系列、编号或进度查找"
          style={{ width: "100%" }}
        />
        <p>
          从「可行性评估」或「今日候选」存入的选题会带编号 T-YYYYMMDD-NN 与评估快照。同步中心拉回新作品后，按发布链接或同日同标题自动回填编号与链接，发布满 7 天自动进入「复盘中」，并显示预测 vs 实际对比。
        </p>
        <div className="okpi">
          {[
            ["选题档案", d.plans.length],
            ["已关联作品", reviews.size],
            ["满 7 天复盘", stats.reviewed],
            ["预估命中率", stats.hitRate != null ? stats.hitRate + "%" : "—"],
            ["平均偏差（实际-预测）", stats.avgGap != null ? (stats.avgGap >= 0 ? "+" : "") + stats.avgGap + " 分" : "—"],
          ].map(([h, v]) => (
            <div key={String(h)}>
              {h}
              <b>{v}</b>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>复盘校准权重</h3>
        {cal ? (
          <>
            <p>
              按 {cal.n} 个满 7 天复盘样本，计算六维分与「实际表现分位」的相关性：
              {cal.corr
                .map((r, i) => ["真实需求", "历史变现", "传播潜力", "长期搜索", "读者匹配", "制作效率"][i] + " r=" + r)
                .join("，")}
              。建议权重 {cal.weights.join(" / ")}（当前 {d.w.join(" / ")}）。
            </p>
            <button
              className="primary"
              onClick={() => {
                if (
                  window.confirm(
                    `按复盘样本把六维权重改为 ${cal.weights.join(" / ")}？可在「设置与备份」点「默认权重」恢复。`,
                  )
                )
                  void save((a) => ({ ...a, w: cal.weights }), "已按复盘校准权重");
              }}
            >
              按复盘校准权重（{cal.n} 样本）
            </button>
          </>
        ) : (
          <p>
            满 10 个发布满 7 天且有评估快照的复盘样本后可校准权重（当前 {stats.reviewed}/10）。评分靠不靠谱，要看预估收入区间命中率：当前{" "}
            {stats.hitRate != null ? stats.hitRate + "%" : "样本不足"}。
          </p>
        )}
      </section>
      {!list.length ? (
        <section>
          <p>
            暂无选题。去「可行性评估」输入一个选题并存入，或在「今日候选」里点「存入计划与复盘」。
          </p>
        </section>
      ) : (
        list.map((p) => {
          const r = reviews.get(p.key + "|" + p.type);
          const due = p.review && p.review <= day() && p.stage !== stages[7];
          return (
            <section key={p.key + p.type}>
              <h3>
                {due ? "待复盘 · " : ""}
                {p.tid && <em className="otid">{p.tid}</em>} {p.title}
              </h3>
              <p>
                {p.type}
                {p.topic ? " · " + p.topic : ""}
                {p.verdict
                  ? ` · 评估 ${p.score} 分（${p.verdict}）`
                  : typeof p.score === "number"
                    ? ` · 评估 ${p.score} 分`
                    : ""}
                {p.estLow != null && p.estHigh != null
                  ? ` · 预估 ¥${fmt(p.estLow)}–${fmt(p.estHigh)}`
                  : ""}
                {p.publishedAt ? ` · 发布于 ${p.publishedAt}` : ""}
                {p.msgid ? ` · 作品编号 ${p.msgid}` : ""}
              </p>
              {p.angle && <p>{p.angle}</p>}
              {r && (
                <div className="oreview">
                  <b>
                    复盘对比{r.days < 7 ? `（发布 ${r.days} 天，7 天口径未满）` : `（发布 ${r.days} 天）`}
                  </b>
                  <p>{r.text}</p>
                  <p>
                    <small>
                      实际分位（0-100）：收入 {r.incomePct ?? "—"} / 阅读 {r.readsPct ?? "—"} / 涨粉 {r.fansPct ?? "—"}
                      （同类型作品内；发布未满 7 天不计分位）。账号收入不分摊到单篇。
                    </small>
                  </p>
                </div>
              )}
              <form
                className="orow"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(
                    new FormData(e.currentTarget),
                  ) as Partial<Plan>;
                  void save((a) => ({
                    ...a,
                    plans: a.plans.map((q) =>
                      q.key === p.key && p.type === q.type ? { ...q, ...f } : q,
                    ),
                  }));
                }}
              >
                <select name="stage" defaultValue={p.stage}>
                  {stages.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <input
                  name="series"
                  defaultValue={p.series}
                  placeholder="系列名"
                />
                <input
                  name="link"
                  type="url"
                  defaultValue={p.link}
                  placeholder="发布链接"
                />
                <input
                  name="publishedAt"
                  type="date"
                  defaultValue={p.publishedAt}
                  aria-label="发布日期"
                />
                <input
                  name="review"
                  type="date"
                  defaultValue={p.review}
                  aria-label="复盘日期"
                />
                <button>保存进度</button>
                {p.link && /^https?:\/\//i.test(p.link) && (
                  <a href={p.link} target="_blank" rel="noreferrer">
                    已发布 ↗
                  </a>
                )}
              </form>
            </section>
          );
        })
      )}
      {list.length > 0 && (
        <p>
          <small>
            复盘口径：7 天广告收入 = 后台发布后 7 日内；分位 = 在全部同类型作品中的相对位置。
          </small>
        </p>
      )}
    </>
  );
}
