import { useMemo, useState } from "react";
import { channels, classify, fmt, topics, type Data, type Plan } from "./model";
import type { Save } from "./Ledger";
import type { RawItem } from "../types/api";
import {
  evaluateTopic,
  evaluationText,
  nextTid,
  type EvalInput,
} from "./topic";

const norm = (s: string) =>
  s.replace(/[\s｜|·:：,，。!！?？"'“”‘’()（）【】\[\]\-—]/g, "");

/** 选题 → 可行性评估：输入标题（或从热点选），3 秒给出总分、结论、依据、预估收入。 */
export function TopicEval({
  d,
  save,
  notify,
  items,
}: {
  d: Data;
  save: Save;
  notify: (s: string) => void;
  items: RawItem[];
}) {
  const [title, T] = useState("");
  const [override, O] = useState("");
  const [type, K] = useState(channels[0]);
  const [heat, H] = useState("");
  const topic = override || (title.trim() ? classify(title) : topics[0]);
  const heatNum = heat === "" ? null : Math.max(0, Math.min(100, +heat));
  const input: EvalInput = { title, topic, type, heat: heatNum };
  const ev = useMemo(
    () => (title.trim() ? evaluateTopic(input, d) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [title, topic, type, heat, d],
  );
  const dup = ev
    ? d.plans.find(
        (p) => norm(p.title) === norm(ev.title) && p.type === ev.type,
      )
    : undefined;
  const store = async () => {
    if (!ev) return;
    if (dup) {
      notify("该选题已在计划与复盘中：" + (dup.tid || dup.key));
      return;
    }
    const tid = nextTid(d.plans);
    const plan: Plan = {
      key: tid,
      tid,
      title: ev.title,
      url: "",
      topic: ev.topic,
      type: ev.type,
      series: "",
      stage: "待创作",
      link: "",
      review: "",
      angle: `可行性 ${ev.score} 分 · ${ev.verdict.level}${ev.est ? ` · 预估 ¥${fmt(ev.est.low)}–${fmt(ev.est.high)}` : ""}`,
      score: ev.score,
      verdict: ev.verdict.level,
      dims: ev.dims.map((x) => x.score),
      estLow: ev.est ? ev.est.low : null,
      estHigh: ev.est ? ev.est.high : null,
      heat: ev.heat,
    };
    await save((a) => ({ ...a, plans: [plan, ...a.plans] }), `已存入选题档案 ${tid}`);
  };
  const saved = d.plans
    .filter((p) => p.tid || typeof p.score === "number")
    .slice(0, 8);
  return (
    <>
      <section>
        <h2>选题可行性评估</h2>
        <div className="orow">
          <input
            aria-label="选题标题"
            placeholder="输入选题或文章标题，例如：为什么越来越多航班改飞小城市"
            value={title}
            onChange={(e) => {
              T(e.target.value);
              O("");
            }}
            style={{ flex: "1 1 320px" }}
          />
          {!!items.length && (
            <select
              aria-label="从热点事件选择"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  T(e.target.value);
                  O("");
                }
              }}
            >
              <option value="">从热点事件选择…</option>
              {items.slice(0, 30).map((i) => (
                <option key={i.item_hash || i.url || i.title} value={i.title}>
                  {i.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="orow">
          <select
            aria-label="领域"
            value={topic}
            onChange={(e) => O(e.target.value)}
          >
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="形式"
            value={type}
            onChange={(e) => K(e.target.value)}
          >
            {channels.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <label>
            事件热度 0-100（可选）
            <input
              className="onum"
              aria-label="事件热度"
              type="number"
              min={0}
              max={100}
              value={heat}
              onChange={(e) => H(e.target.value)}
              placeholder="—"
            />
          </label>
          {title && (
            <button onClick={() => { T(""); O(""); H(""); }}>清空</button>
          )}
        </div>
        <p>
          六维评分优先用同领域+同形式的历史作品计算（收藏率、7 天收入、RPM、分享率、长尾比、千读涨粉、耗时），样本不足回退标题规则；结论分强推 / 可做 / 慎做 / 不建议。
        </p>
      </section>
      {ev && (
        <section>
          <div className="orow">
            <h2>{ev.title}</h2>
            <b className={"overdict v" + ["强推", "可做", "慎做", "不建议"].indexOf(ev.verdict.level)}>
              {ev.verdict.level} · {ev.score} 分
            </b>
          </div>
          <p>
            {ev.topic} · {ev.type}
            {ev.heat != null ? ` · 热度 ${ev.heat}` : ""}　|　{ev.verdict.advice}
          </p>
          <div className="obars">
            {ev.dims.map((x) => (
              <div key={x.name} title={x.basis}>
                {x.name}
                <progress max={100} value={x.score ?? 0} />
                <span>{x.score == null ? "—" : x.score}</span>
              </div>
            ))}
          </div>
          <details open>
            <summary>六维依据（每维样本数与计算口径）</summary>
            {ev.dims.map((x) => (
              <p key={x.name}>
                <b>
                  {x.name} {x.score == null ? "—" : x.score} 分
                </b>{" "}
                · {x.source} · 样本 {x.sample}　{x.basis}
              </p>
            ))}
          </details>
          <p>
            <b>
              {ev.est
                ? `预估 7 天广告收入 ¥${fmt(ev.est.low)} ~ ¥${fmt(ev.est.high)}（中位 ¥${fmt(ev.est.mid)}，样本 ${ev.est.n} 篇）`
                : "预估收入：样本不足 3 篇，不给预估"}
            </b>
            {ev.est && <small>　{ev.est.basis}</small>}
          </p>
          {ev.similar.length > 0 && (
            <details>
              <summary>最相似的历史作品（{ev.similar.length}）</summary>
              {ev.similar.map((w) => (
                <p key={w.date + w.title}>
                  {w.date} · {w.title} · 累计阅读 {fmt(w.reads)} · 7 天收入{" "}
                  {w.income != null ? "¥" + fmt(w.income) : "—"} · RPM{" "}
                  {w.rpm != null ? "¥" + fmt(w.rpm) : "—"}
                </p>
              ))}
            </details>
          )}
          {ev.notes.map((n) => (
            <p key={n}>
              <small>{n}</small>
            </p>
          ))}
          <div className="orow">
            <button className="primary" onClick={() => void store()}>
              {dup ? "已在计划与复盘中" : "存入选题档案 · 待创作"}
            </button>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(evaluationText(ev))
                  .then(() => notify("评估已复制"))
                  .catch(() => notify("复制失败，请手动选择文本"))
              }
            >
              复制评估
            </button>
          </div>
        </section>
      )}
      {saved.length > 0 && (
        <section>
          <h3>已存选题档案（最近 {saved.length} 条）</h3>
          {saved.map((p) => (
            <p key={p.key + p.type}>
              <button
                onClick={() => {
                  T(p.title);
                  O(p.topic);
                  K(p.type);
                  H(p.heat != null ? String(p.heat) : "");
                }}
              >
                {p.tid || p.key}
              </button>{" "}
              {p.title} · {p.type} ·{" "}
              {typeof p.score === "number"
                ? `${p.score} 分 ${p.verdict || ""}`
                : "无评估快照"}{" "}
              · {p.stage}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
