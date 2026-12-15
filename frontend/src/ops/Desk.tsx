import { angles } from "./public";
import { useState, useEffect, useMemo } from "react";
import type { RawItem, SourceMeta } from "../types/api";
import type { StudioSeed } from "../components/StudioView";
import { evaluateItemViralProfile } from "../utils/viralEngine";
import {
  day,
  rank,
  latest,
  weights,
  channels,
  criteria,
  goals,
  stages,
  classify,
  fmt,
  rate,
  type Data,
  type Plan,
} from "./model";
import { read, commit, download, backup, restore } from "./vault";
import { Importer, Report, type Save } from "./Ledger";
import "./desk.css";
const nav = ["今日工作台", "内容资产", "经营分析", "数据录入", "设置与备份"];
const modes = ["热点快讯", "深度解读", "实用指南", "系列开发"];
const safe = (s: string) => (/^https?:\/\//i.test(s) ? s : undefined);
const urlKey = (i: RawItem) => i.item_hash || i.url || i.title;
type Props = {
  items: RawItem[];
  sources: SourceMeta[];
  last?: string | null;
  pins: RawItem[];
  toggle: (i: RawItem) => void;
  studio: (s: StudioSeed) => void;
  feed: () => void;
  refresh: () => void;
};
export default function Desk(props: Props) {
  const [data, set] = useState<Data>(),
    [note, N] = useState(""),
    [page, P] = useState(0),
    [hidden, H] = useState(true);
  useEffect(() => {
    read()
      .then(set)
      .catch(() => N("无法打开本地数据库，请检查浏览器存储权限"));
  }, []);
  const save: Save = async (fn, msg = "已保存至本机") => {
    try {
      await commit(fn);
      set(await read());
      N(msg);
    } catch {
      N("保存失败，请检查存储空间，保留原始文件");
    }
  };
  if (!data) return <p>{note || "正在读取本机工作台…"}</p>;
  const d = data;
  const month = d.daily.filter((r) => r.date.startsWith(day().slice(0, 7))),
    yesterday = d.daily.filter((r) => r.date === day(Date.now() - 86400000));
  const sum = (a: Data["daily"]) =>
    a.length ? a.reduce((x, r) => x + r.income, 0) : null;
  const today = sum(month);
  const stale = !props.last || Date.now() - Date.parse(props.last) > 7200000;
  return (
    <div className="ops">
      <aside>
        <strong>
          MERIDIAN <small> / 运营</small>
        </strong>
        {nav.map((t, i) => (
          <button
            key={t}
            aria-pressed={i === page}
            onClick={() => {
              N("");
              P(i);
            }}
          >
            {t}
          </button>
        ))}
        <button onClick={props.feed}>全部热点 ↗</button>
        <p>
          北京时间
          <br />
          {day()}
          <br />
          By DAVYLAB
        </p>
      </aside>
      <div className="obody">
        <div className="orow">
          <h2>{nav[page]}</h2>
          <button onClick={() => H(!hidden)}>
            {hidden ? "显示经营数据" : "隐藏经营数据"}
          </button>
          <button onClick={props.refresh}>刷新情报</button>
        </div>
        {note && (
          <div role="status" className="onote" onClick={() => N("")}>
            {note}　×
          </div>
        )}
        {page === 0 && (
          <>
            <section className="osummary">
              <div className="okpi">
                {["昨日收入 ¥", "本月已录 ¥", "作品阅读 RPM", "月目标进度"].map(
                  (h, i) => (
                    <div key={h}>
                      {h}
                      <b>
                        {hidden
                          ? "•••"
                          : [
                              fmt(sum(yesterday)),
                              fmt(today),
                              fmt(rate(latest(d.rows))),
                              today == null
                                ? "—"
                                : fmt((100 * today) / d.target) + "%",
                            ][i]}
                      </b>
                    </div>
                  ),
                )}
              </div>
              <p>
                月目标按账号日收入计算 · 已录{" "}
                {new Set(month.map((r) => r.date)).size} 天 ·
                {stale ? "情报时间待核实，请刷新" : "情报最近两小时内更新"} ·
                {props.sources.filter((s) => s.last_status === "ok").length}/
                {props.sources.length} 信源正常
              </p>
            </section>
            <Picks {...props} hidden={hidden} d={d} save={save} notify={N} />
          </>
        )}
        {page > 0 && hidden ? (
          <section>
            <h3>经营数据已隐藏</h3>
            <p>
              点击上方「显示经营数据」继续。隐藏仅用于遮挡屏幕，不是访问密码。
            </p>
          </section>
        ) : (
          <>
            {page === 1 && <Assets d={d} save={save} />}
            {page === 2 && <Report d={d} save={save} />}
            {page === 3 && <Importer d={d} save={save} />}
            {page === 4 && <Settings d={d} save={save} notify={N} />}
          </>
        )}
      </div>
    </div>
  );
}
function Picks({
  items,
  pins,
  toggle,
  studio,
  hidden,
  d,
  save,
  notify,
}: Props & {
  hidden: boolean;
  d: Data;
  save: Save;
  notify: (s: string) => void;
}) {
  const [go, G] = useState<number[]>([]),
    [filter, F] = useState(""),
    [type, T] = useState(channels[0]),
    [selected, S] = useState(""),
    [mode, M] = useState<number>(),
    [more, A] = useState(false),
    [budget, B] = useState(d.budget);
  const ranked = useMemo(() => {
    const seen = new Set<string>();
    const hist = d.rows.filter((r) => r.period === "7天");
    return [...pins, ...items]
      .filter((i) => {
        const t = i.title.replace(/\s/g, "");
        if (
          seen.has(t) ||
          !i.title.toLowerCase().includes(filter.toLowerCase())
        )
          return false;
        seen.add(t);
        return true;
      })
      .map((item) => {
        const topic = classify(item.title),
          { scores: s } = evaluateItemViralProfile(item);
        const r = rank(
          item.title,
          [s.like, s.share, s.save, s.reach],
          topic,
          type,
          hist,
          d.w,
          go,
        );
        return {
          ...r,
          item,
          topic,
          id: urlKey(item),
          options: angles(item, topic),
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [items, pins, type, filter, d.rows, d.w, go]);
  let left = budget;
  const plan = ranked.filter((x) => {
    if (
      x.minutes > left ||
      d.plans.some((p) => p.key === x.id && p.type === type)
    )
      return false;
    left -= x.minutes;
    return true;
  });
  const x =
    (more ? ranked : ranked.slice(0, 5)).find((r) => r.id === selected) ||
    ranked[0];
  const limit = more ? ranked : ranked.slice(0, 5);
  const target = go.length
    ? go.map((i) => goals[i]).join("＋")
    : "综合经营价值";
  const packet = (r: typeof x, m: number) => ({
    schema: "davylab.radar.handoff.v1",
    id: r.id,
    title: r.item.title,
    source: safe(r.item.url),
    platform: r.item.platform,
    asOf: r.item.fetched_at,
    topic: r.topic,
    format: type,
    goal: target,
    angle: r.options[m],
    mode: modes[m],
    instruction:
      (type === channels[0]
        ? "公众号文章，先给结论，再给依据与适用边界。"
        : "微信贴图，3:4 竖版，逐张独立制作，禁止拼图。") +
      "核验原始来源和日期，区分事实与判断，不诱导广告点击。By DAVYLAB",
  });
  const m = mode ?? (x?.urgent ? 0 : x?.intent ? 2 : 1);
  const pick = x && packet(x, m);
  const brief =
    pick &&
    [
      pick.title,
      pick.format + " · " + pick.goal,
      pick.angle,
      pick.instruction,
      pick.source || "需补原始来源",
    ].join("\n");
  return (
    <>
      <section>
        <div className="orow">
          <h2>今日优先选题</h2>
          <select
            aria-label="创作渠道"
            value={type}
            onChange={(e) => T(e.target.value)}
          >
            {channels.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <input
            placeholder="筛选当前热点和选题篮"
            value={filter}
            onChange={(e) => {
              F(e.target.value);
              S("");
              M(undefined);
            }}
          />
        </div>
        <div className="orow">
          <button aria-pressed={!go.length} onClick={() => G([])}>
            综合经营
          </button>
          {goals.map((g, i) => (
            <button
              key={g}
              aria-pressed={go.includes(i)}
              onClick={() =>
                G(go.includes(i) ? go.filter((v) => v !== i) : [...go, i])
              }
            >
              {g}
            </button>
          ))}
        </div>
        <p>
          多选取均值 · {ranked.length} 条候选 · 按同渠道、同领域的 7 天快照校准
          · 分数为相对潜力
        </p>
        <div className="orow">
          可用分钟{" "}
          <input
            className="onum"
            type="number"
            min={0}
            max={1440}
            value={budget}
            onChange={(e) => B(Math.max(0, Math.min(1440, +e.target.value)))}
          />
          <button onClick={() => save((a) => ({ ...a, budget }))}>
            设为默认
          </button>
          <button
            disabled={!plan.length}
            onClick={() =>
              download(
                "radar-plan.json",
                JSON.stringify(
                  plan.map((r) => packet(r, r.urgent ? 0 : r.intent ? 2 : 1)),
                  null,
                  2,
                ),
              )
            }
          >
            导出计划 · {plan.length} 项 / {budget - left} 分钟
          </button>
        </div>
        {!plan.length && <p>暂无能排入预算的新选题，可增加时间或切换渠道。</p>}
      </section>
      {!x ? (
        <section>暂无匹配情报，请刷新或在热点流调整筛选。</section>
      ) : (
        <div className="osplit">
          <section>
            {limit.map((r, i) => (
              <button
                className="opick"
                key={r.id}
                aria-pressed={x === r}
                onClick={() => {
                  S(r.id);
                  if (matchMedia("(max-width:820px)").matches)
                    document
                      .getElementById("radar-angle")
                      ?.scrollIntoView({ behavior: "smooth" });
                  M(undefined);
                }}
              >
                <em>{String(i + 1).padStart(2, "0")}</em>
                <span>
                  {r.item.title}
                  <small>
                    {r.topic} · {r.minutes} 分钟 · {r.item.platform}{" "}
                    {plan.includes(r) ? " / 已排入" : ""}
                  </small>
                </span>
                <strong>{r.value}</strong>
              </button>
            ))}
            {ranked.length > 5 && (
              <button onClick={() => A(!more)}>
                {more ? "收起" : "查看全部 " + ranked.length + " 条"}
              </button>
            )}
          </section>
          <section className="odetail" id="radar-angle">
            <small>
              {type}　/　{target}
            </small>
            <h2>{x.item.title}</h2>
            <p>
              建议形式 ·{" "}
              {x.intent && x.scores[2] >= x.scores[1]
                ? "微信贴图，突出对照与步骤"
                : x.urgent
                  ? "快讯贴图，保留时间和来源"
                  : x.scores[3] > 85
                    ? "短视频，先交代事件经过"
                    : "公众号文章，补充背景和影响"}
              。当前按{type}移交。
            </p>
            <p>
              {x.urgent
                ? "时效优先，发布前复核最新进展"
                : x.intent
                  ? "具有决策需求，适合整理清单"
                  : "建议先解释与读者的关系"}{" "}
              ·{" "}
              {x.urgent
                ? "当日追踪"
                : type === channels[0]
                  ? "晚间试发"
                  : "午间试发"}
            </p>
            {safe(x.item.url) && (
              <a href={x.item.url} target="_blank" rel="noreferrer">
                查看来源 ↗
              </a>
            )}{" "}
            <small>待人工核实 · {x.item.fetched_at?.slice(0, 10)}</small>
            <div className="obars">
              {criteria.map((c, i) => (
                <div key={c}>
                  {c}
                  <progress max={100} value={x.dimensions[i] ?? 0} />
                  {fmt(x.dimensions[i])}
                </div>
              ))}
            </div>
            <p>
              {x.n < 5
                ? "收益样本 " + x.n + "/5，暂用需求与传播潜力"
                : "已按 " +
                  x.n +
                  " 篇校准" +
                  (hidden ? "" : " · RPM " + fmt(x.rpm))}
              。{x.growthSamples < 5 ? "涨粉暂用收藏、分享估计。" : ""}
            </p>
            <div className="orow">
              {modes.map((t, i) => (
                <button key={t} aria-pressed={m === i} onClick={() => M(i)}>
                  {t}
                </button>
              ))}
            </div>
            <p>{pick.angle}</p>
            <div className="orow">
              <button
                className="primary"
                onClick={() =>
                  studio({
                    topicTitle: pick.title,
                    itemHashes: [pick.id],
                    presetFormats: [
                      type === channels[0] ? "微信公众号文章" : "微信贴图",
                    ],
                    presetCustomInstruction: brief,
                  })
                }
              >
                进入脚本工坊 →
              </button>
              <button onClick={() => toggle(x.item)}>
                {pins.some((i) => urlKey(i) === x.id)
                  ? "移出选题篮"
                  : "加入选题篮"}
              </button>
              <button
                disabled={d.plans.some(
                  (p) => p.key === x.id && p.type === type,
                )}
                onClick={() =>
                  save(
                    (a) => ({
                      ...a,
                      plans: [
                        {
                          key: x.id,
                          type,
                          title: pick.title,
                          url: pick.source || "",
                          topic: x.topic,
                          angle: pick.angle,
                          stage: stages[1],
                          link: "",
                          review: "",
                          series: "",
                        },
                        ...a.plans,
                      ],
                    }),
                    "已加入内容资产",
                  )
                }
              >
                存入内容资产
              </button>
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(brief)
                    .then(() => notify("已复制，可粘贴到 INKORA"))
                    .catch(() => download("INKORA.txt", brief))
                }
              >
                复制给 INKORA
              </button>
              <button
                onClick={() =>
                  download("INKORA.json", JSON.stringify(pick, null, 2))
                }
              >
                移交 JSON
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
function Assets({ d, save }: { d: Data; save: Save }) {
  const [filter, F] = useState("");
  return (
    <>
      <section>
        <h2>系列与进度 · {d.plans.length}</h2>
        <input
          value={filter}
          onChange={(e) => F(e.target.value)}
          placeholder="按标题、系列或进度查找"
        />
        <p>
          从今日工作台存入选题。用编号关联作品数据，设置复盘日期后，到期会在这里提示。
        </p>
      </section>
      {d.plans
        .filter((p) => [p.title, p.series, p.stage].join(" ").includes(filter))
        .sort((a, b) => (a.review || "z").localeCompare(b.review || "z"))
        .map((p) => (
          <section key={p.key + p.type + p.stage}>
            <h3>
              {p.review && p.review <= day() && p.stage !== stages[7]
                ? "待复盘 · "
                : ""}
              {p.title}
            </h3>
            <p>
              {p.type} · {p.topic} · 编号 {p.key}
            </p>
            <p>{p.angle}</p>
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
              <input name="review" type="date" defaultValue={p.review} />
              <button>保存进度</button>
              {safe(p.link) && (
                <a href={p.link} target="_blank" rel="noreferrer">
                  已发布 ↗
                </a>
              )}
            </form>
          </section>
        ))}
    </>
  );
}
function Settings({
  d,
  save,
  notify,
}: {
  d: Data;
  save: Save;
  notify: (s: string) => void;
}) {
  const [w, W] = useState(d.w),
    [password, K] = useState(""),
    [target, T] = useState(d.target);
  return (
    <>
      <section>
        <h2>综合评分权重</h2>
        <p>
          缺失的历史变现项自动排除，剩余权重按比例折算。手动多选目标时使用等权均值。
        </p>
        <div className="oform">
          {criteria.map((t, i) => (
            <label key={t}>
              {t} · {w[i]}
              <input
                type="range"
                min="0"
                max="100"
                value={w[i]}
                onChange={(e) =>
                  W(w.map((v, j) => (i === j ? +e.target.value : v)))
                }
              />
            </label>
          ))}
        </div>
        <div className="orow">
          月目标 ¥
          <input
            className="onum"
            type="number"
            min="1"
            value={target}
            onChange={(e) => T(+e.target.value)}
          />
          <button onClick={() => W(weights)}>默认权重</button>
          <button
            disabled={!w.some(Boolean) || target <= 0}
            onClick={() => save((a) => ({ ...a, w, target }))}
          >
            保存设置
          </button>
        </div>
      </section>
      <section>
        <h2>跨设备迁移</h2>
        <p>
          本机 IndexedDB
          不自动上传。同源网页可能访问，公共电脑请勿录入。导出文件使用 AES-GCM
          加密，在另一台设备导入可恢复全部经营数据。忘记密码无法恢复。
        </p>
        <input
          type="password"
          autoComplete="new-password"
          placeholder="备份密码，至少 10 位"
          value={password}
          onChange={(e) => K(e.target.value)}
        />
        <button
          onClick={async () => {
            try {
              download("RADAR-" + day() + ".vault", await backup(d, password));
              K("");
            } catch (e) {
              notify(String(e));
            }
          }}
        >
          导出加密备份
        </button>
        <input
          aria-label="恢复备份"
          type="file"
          accept=".vault"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              try {
                const b = await restore(await f.text(), password);
                if (
                  confirm(
                    "用备份中的 " +
                      b.rows.length +
                      " 条作品快照、" +
                      b.plans.length +
                      " 个选题及 " +
                      b.daily.length +
                      " 条日收入覆盖本机经营数据？",
                  )
                ) {
                  await save(() => b);
                  W(b.w);
                  T(b.target);
                  K("");
                }
              } catch {
                notify("密码错误或备份损坏，未覆盖本机数据");
              }
          }}
        />
      </section>
    </>
  );
}
