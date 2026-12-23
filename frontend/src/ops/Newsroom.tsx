import { useState, useEffect, useMemo } from "react";
import { get, update } from "idb-keyval";
import { day, unit, yuan, type Data } from "./model";
import {
  brief,
  learn,
  pools,
  rankEvents,
  results,
  shortlist,
  type Story,
  type Signal,
  type Feed,
  type Ticket,
} from "./events";
import type { Save } from "./Ledger";
import type { StudioSeed } from "../components/StudioView";
import { download } from "./vault";
import "./newsroom.css";
const edge =
  "https://meridian-radar-edge.chenzhe223.workers.dev/api/items?limit=200";
const base = import.meta.env.BASE_URL + "api/v1/";
const safe = (url?: string) =>
  url && /^https?:\/\//i.test(url) ? url : undefined;
const clock = (ms: number) =>
  new Date(ms).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
type Board = {
  at: number;
  picks: {
    id: string;
    title: string;
    score: number;
    sources: string[];
    rise: number;
  }[];
};
const record = "radar-v4-forward";
const progress = ["观察", "已跳过", "制作中", "待发布", "已发布"];
export function Newsroom({
  d,
  save,
  items,
  studio,
  hidden,
  connect,
}: {
  d: Data;
  save: Save;
  items: Signal[];
  studio: (s: StudioSeed) => void;
  hidden: boolean;
  connect: () => void;
}) {
  const [feed, F] = useState<Feed>(),
    [live, E] = useState<Signal[]>([]),
    [health, H] = useState("正在连接"),
    [tick, T] = useState(0),
    [now, N] = useState(Date.now),
    [view, V] = useState(0),
    [search, Q] = useState(""),
    [limit, L] = useState(15),
    [archive, A] = useState<Board[]>([]),
    [focus, U] = useState(""),
    [message, M] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      const fetchJSON = async (url: string) => {
        const r = await fetch(url, {
          cache: "no-store",
          credentials: "omit",
          signal: AbortSignal.timeout(12000),
        });
        if (!r.ok) throw Error();
        return r.json();
      };
      const [a, b] = await Promise.allSettled([
        fetchJSON(base + "newsroom.json"),
        fetchJSON(edge),
      ]);
      if (!active) return;
      const ok =
        a.status === "fulfilled" &&
        Array.isArray(a.value?.items) &&
        a.value.history;
      const e = b.status === "fulfilled" && Array.isArray(b.value?.items);
      if (e) E(b.value.items);
      if (ok) F(a.value);
      else
        try {
          const fallback = await fetchJSON(base + "radar.json");
          if (active)
            F({
              items: fallback.items.items,
              generated_at: fallback.generated_at,
              history: {},
              feeds: {},
              continued: false,
            });
        } catch {
          /* keep last */
        }
      if (active) {
        H(
          (ok ? "主快照已更新" : "主快照异常 · 使用可用缓存") +
            " / " +
            (e ? "边缘 " + b.value.items.length + " 条" : "边缘未更新"),
        );
        N(Date.now());
      }
    }
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 300000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [tick]);
  const tasks = d.tickets ?? [];
  const all = useMemo(
    () =>
      rankEvents(
        [...(d.leads ?? []), ...(feed?.items ?? items), ...live],
        feed?.history ?? {},
        now,
        learn(d.tickets ?? [], d),
      ),
    [feed, live, items, now, d],
  );
  const current = new Map(all.map((s) => [s.id, s]));
  const handled = new Map(tasks.map((t) => [t.story.id, t]));
  const top = shortlist(all.filter((s) => !handled.has(s.id)));
  useEffect(() => {
    if (!feed || !all.length) return;
    const at = Date.parse(feed.generated_at);
    if (!Number.isFinite(at) || Date.now() - at > 7200000) {
      void get<Board[]>(record)
        .then((a) => A(a ?? []))
        .catch(() => {});
      return;
    }
    const picks = shortlist(all).map(({ id, title, score, sources, rise }) => ({
      id,
      title,
      score,
      sources,
      rise,
    }));
    void update<Board[]>(record, (a = []) =>
      a.some((r) => r.at === at)
        ? a
        : [{ at, picks }, ...a.filter((x) => x.at > at - 30 * 86400000)].slice(
            0,
            720,
          ),
    )
      .then(() => get<Board[]>(record))
      .then((a) => A(a ?? []))
      .catch(() => M("本机回放存储不可用"));
  }, [all, feed]);
  const stale = !!feed && now - Date.parse(feed.generated_at) > 7200000;
  const change = async (
    s: Story,
    status: string,
    extra: Partial<Ticket> = {},
  ) => {
    const at = Date.now();
    await save((data) => {
      const list = data.tickets ?? [],
        old = list.find((t) => t.story.id === s.id);
      const entry: Ticket = {
        story: s,
        created: at,
        taskId: crypto.randomUUID(),
        ...old,
        ...extra,
        status,
        at,
        log: [...(old?.log ?? []), { at, status, score: s.score }],
      };
      return {
        ...data,
        tickets: [entry, ...list.filter((t) => t.story.id !== s.id)],
      };
    }, status + " · 已保存当时的来源和评分");
    if (status === "制作中" || status === "待发布" || status === "已发布") {
      V(6);
      U(s.id);
      Q("");
    }
  };
  const list =
    view === 6
      ? tasks.map((t) => t.story)
      : search || view === 5
        ? all
        : view === 0
          ? top
          : all.filter((s) => s.pool === view - 1);
  const shown = list.filter(
    (s) =>
      !search ||
      [
        s.title,
        s.lens,
        s.id,
        s.due,
        ...s.sources,
        ...s.refs.map((r) => r.summary),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const tabs = ["编辑精选", ...pools, "全部事件", "制作与复盘", "推荐回放"];
  const misses = tasks.filter(
    (t) =>
      t.status === "已跳过" &&
      (current.get(t.story.id)?.score ?? -100) - t.story.score >= 10,
  );
  return (
    <section className="news4">
      <div className="n4head">
        <div>
          <small>RADAR　/　04　　·　　BY DAVYLAB</small>
          <h2>今天，什么值得做？</h2>
          <div>
            {feed ? clock(Date.parse(feed.generated_at)) + " 快照" : "读取中"}　
            {health}
          </div>
        </div>
        <div>
          <strong>{all.length}</strong> 个事件　
          <strong>{new Set(all.flatMap((s) => s.sources)).size}</strong>{" "}
          个来源标签
        </div>
      </div>
      {stale && (
        <p role="alert">
          主快照已超过 2 小时，先查原文时效。榜位变化仅供回看。
        </p>
      )}
      <div className="orow">
        <button onClick={() => T(tick + 1)}>刷新事件池</button>
        <button onClick={connect}>连接微信报表</button>
        <input
          aria-label="检索事件"
          placeholder="搜人物、事件或来源"
          value={search}
          onChange={(e) => {
            Q(e.target.value);
            L(15);
            if (view !== 6) V(5);
          }}
        />
      </div>
      <details>
        <summary>采集状态与排序依据 · 前台每 5 分钟刷新</summary>
        <p>
          主快照 {feed?.items.length ?? 0} 条 ·{" "}
          {feed?.continued ? "已接续历史" : "尚无上次记录"} ·
          专题搜索返回量（去重前）
        </p>
        <p>
          {Object.entries(feed?.feeds ?? {})
            .map(([k, v]) => k + " " + v)
            .join("　") || "暂无专题数据"}
        </p>
        <p>
          精选按不同切入角度取最多 5
          条。分数用于排队，不能预测阅读量。上升仅计算同榜同题间隔 10 分钟至 3
          小时的名次改善。来源标签可能转载同一报道。缺乏明显切入角度的普通资讯保留在全部事件中。7
          天单篇数据满 10 篇且同类满 3 篇后，按每千阅读新增关注最多加 5
          分。无明确日期的预告不排期。
        </p>
      </details>
      <details>
        <summary>＋ 记下现场细节或未来日程</summary>
        <form
          className="orow"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              title = String(f.get("title")).trim(),
              url = String(f.get("url")),
              due = String(f.get("due"));
            if (!title || (url && !safe(url))) {
              M("请填写线索和有效链接");
              return;
            }
            await save(
              (a) => ({
                ...a,
                leads: [
                  {
                    title,
                    url,
                    due,
                    platform: "本机线索",
                    source_id: "note",
                    published_at: null,
                  },
                  ...(a.leads ?? []).filter((x) => x.title !== title),
                ],
              }),
              "线索已保存至本机",
            );
            form.reset();
            V(5);
            Q(title.slice(0, 5));
          }}
        >
          <input
            name="title"
            required
            maxLength={240}
            placeholder="人物、场景、动作或原话"
          />
          <input name="url" type="url" placeholder="原始出处（可选）" />
          <input aria-label="确定的活动日期" type="date" name="due" />
          <button>保存线索</button>
        </form>
        {(d.leads ?? []).map((x) => (
          <p key={x.title}>
            {x.due} {x.title}{" "}
            <button
              onClick={() =>
                save((a) => ({
                  ...a,
                  leads: a.leads?.filter((y) => x.title !== y.title),
                }))
              }
            >
              移除线索
            </button>
          </p>
        ))}
      </details>
      <div className="orow n4tabs">
        {tabs.map((x, i) => (
          <button
            key={x}
            aria-pressed={i === view}
            onClick={() => {
              V(i);
              Q("");
              L(15);
              U("");
              M("");
            }}
          >
            {x}{" "}
            {i === 6
              ? tasks.length
              : i > 0 && i < 5
                ? all.filter((s) => s.pool === i - 1).length
                : ""}
          </button>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      {view === 7 ? (
        <>
          <h3>过去 30 天 · {archive.length} 次本机快照</h3>
          <p>
            仅记录工作台打开时看到的推荐，每版保留第一次结果。跳过后上升至少 10
            分的事件有 {misses.length} 个，不能据此认定错失流量。
          </p>
          {misses.map((t) => (
            <p key={t.taskId}>
              {t.story.title}　{t.story.score} →{" "}
              {current.get(t.story.id)?.score}
            </p>
          ))}
          {archive.slice(0, limit).map((r) => (
            <details key={r.at}>
              <summary>
                {clock(r.at)}　{r.picks[0]?.title || "无推荐"}
              </summary>
              {r.picks.map((x) => (
                <p key={x.id}>
                  {x.title} · 当时 {x.score} → 现在{" "}
                  {current.get(x.id)?.score ?? "已离池"} ·{" "}
                  {x.sources.join(" / ")} ·{" "}
                  {handled.get(x.id)?.status ?? "未选择"}
                </p>
              ))}
            </details>
          ))}
        </>
      ) : (
        <>
          {view === 2 && (
            <p>
              未来 7 天 ·{" "}
              {all
                .filter((s) => s.due && s.pool === 1)
                .sort((a, b) => a.due!.localeCompare(b.due!))
                .map((s) => s.due + " " + s.title)
                .join(" / ") || "尚无明确排期"}
              。从标题提取的日期需核对原文。提前核实背景，活动当天寻找现场细节，次日复查反响。
            </p>
          )}
          {!shown.length && (
            <p>
              {view === 1
                ? "暂无可证明上升 4 位以上的事件，等待下一轮可比榜单。"
                : view === 6
                  ? "确认制作、观察或跳过后，记录会出现在这里。"
                  : "暂无匹配项，可查看全部事件或补充线索。"}
            </p>
          )}
          {shown.slice(0, limit).map((s, i) => {
            const task = handled.get(s.id),
              open = focus === s.id || (!focus && i === 0 && view === 0);
            return (
              <article key={s.id}>
                <button
                  className="n4title"
                  aria-expanded={open}
                  onClick={() => U(open ? "closed" : s.id)}
                >
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <small>
                      {task?.status || pools[s.pool] || "待研判"}　/　{s.lens}
                      　·　
                      {s.sources.length} 来源　
                      {!s.sampled
                        ? "趋势待测"
                        : s.rise
                          ? "升 " + s.rise + " 位"
                          : "未上升"}
                      　
                      {s.ageHours == null
                        ? "发布时间未知"
                        : s.ageHours + " 小时前有报道"}{" "}
                      {s.factors.风险 < 0 ? "· 敏感，须复核" : ""}
                    </small>
                    <b>{s.title}</b>
                  </span>
                  <span>
                    {s.score} {open ? "−" : "+"}
                  </span>
                </button>
                {open && (
                  <div className="n4body">
                    <div>
                      <h3>{s.question}</h3>
                      <p>{s.outline}</p>
                      {s.quote && <p>引号内片段，待核原文　{s.quote}</p>}
                      <small>
                        {Object.entries(s.factors)
                          .map(([k, v]) => k + " " + v)
                          .join("　")}
                      </small>
                      <details>
                        <summary>核对 {s.refs.length} 条线索与出处</summary>
                        {s.refs.map((r, j) => (
                          <p key={j}>
                            {r.platform} ·{" "}
                            <a
                              href={safe(r.url)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {r.title}
                            </a>{" "}
                            {r.summary}
                          </p>
                        ))}
                      </details>
                    </div>
                    <div>
                      <div className="orow">
                        {(!task || progress.indexOf(task.status) < 2) && (
                          <>
                            <button
                              className="primary"
                              onClick={() => change(s, "制作中")}
                            >
                              确认制作
                            </button>
                            <button onClick={() => change(s, "观察")}>
                              观察
                            </button>
                            <button onClick={() => change(s, "已跳过")}>
                              跳过
                            </button>
                          </>
                        )}
                        {task && progress.indexOf(task.status) >= 2 && (
                          <>
                            <button
                              className="primary"
                              onClick={() =>
                                studio({
                                  topicTitle: s.title,
                                  presetFormats: ["微信贴图"],
                                  presetCustomInstruction: brief(s),
                                })
                              }
                            >
                              进入脚本工坊 →
                            </button>
                            <button
                              onClick={() =>
                                download(
                                  "RADAR-" + task.taskId + ".json",
                                  JSON.stringify(
                                    {
                                      action: "CreateTask",
                                      taskId: task.taskId,
                                      title: s.title,
                                      brief: brief(s),
                                      status: task.status,
                                      artifact: task.artifact,
                                    },
                                    null,
                                    2,
                                  ),
                                )
                              }
                            >
                              导出制作单
                            </button>
                            {!task.published && (
                              <label>
                                接收成品回执
                                <input
                                  type="file"
                                  accept=".json"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    try {
                                      const r = JSON.parse(await file.text());
                                      if (
                                        r.taskId !== task.taskId ||
                                        r.action !== "SubmitArtifact" ||
                                        typeof r.url !== "string" ||
                                        !safe(r.url)
                                      )
                                        throw Error();
                                      await change(s, "待发布", {
                                        artifact: r.url,
                                      });
                                    } catch {
                                      M(
                                        "回执需同一 taskId、SubmitArtifact 和有效的 url",
                                      );
                                    }
                                  }}
                                />
                              </label>
                            )}
                            {task.artifact && (
                              <a
                                href={safe(task.artifact)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                查看成品
                              </a>
                            )}
                          </>
                        )}
                      </div>
                      {task && (
                        <>
                          <small>
                            首次记录 {clock(task.created)}　
                            {task.log?.map((l) => l.status).join(" → ")}
                          </small>
                          {progress.indexOf(task.status) >= 2 &&
                            !task.published && (
                              <details>
                                <summary>登记已发布作品</summary>
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const f = new FormData(e.currentTarget),
                                      url = String(f.get("url")),
                                      post = String(f.get("post")).trim(),
                                      published = Date.parse(
                                        f.get("date") + ":00+08:00",
                                      );
                                    if (
                                      !post ||
                                      (url && !safe(url)) ||
                                      !Number.isFinite(published) ||
                                      published > Date.now() ||
                                      tasks.some(
                                        (t) =>
                                          t.published &&
                                          ((url && url === t.url) ||
                                            (t.post === post &&
                                              day(t.published) ===
                                                day(published))),
                                      )
                                    ) {
                                      M(
                                        "请核实标题、链接和北京时间，避免重复登记",
                                      );
                                      return;
                                    }
                                    void change(s, "已发布", {
                                      post,
                                      url,
                                      published,
                                    });
                                  }}
                                >
                                  <input
                                    required
                                    name="post"
                                    defaultValue={s.title}
                                    aria-label="实际发布标题"
                                  />
                                  <input
                                    name="url"
                                    type="url"
                                    placeholder="作品链接"
                                  />
                                  <input
                                    required
                                    type="datetime-local"
                                    name="date"
                                    aria-label="北京时间"
                                  />
                                  <button>确认已发布</button>
                                </form>
                              </details>
                            )}
                          {task.published && (
                            <Review t={task} d={d} hidden={hidden} now={now} />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </>
      )}
      {limit < (view === 7 ? archive.length : shown.length) && (
        <button onClick={() => L(limit + 25)}>加载更多</button>
      )}
    </section>
  );
}
function Review({
  t,
  d,
  hidden,
  now,
}: {
  t: Ticket;
  d: Data;
  hidden: boolean;
  now: number;
}) {
  const rows = results(t, d);
  const seven = rows.find((r) => r.period === "7天");
  // 7 天周期行只有广告收入，没有阅读数；阅读人数取同作品 30 天（或累计）口径
  const readsOf = (ticket: Ticket) => {
    const rr = results(ticket, d);
    return (
      rr.find((r) => r.period === "30天")?.v[0] ??
      rr.find((r) => r.period === "累计")?.v[0] ??
      null
    );
  };
  const myReads = readsOf(t);
  const peers = (d.tickets ?? [])
    .filter((x) => x.taskId !== t.taskId && x.story.lens === t.story.lens)
    .map((x) => ({
      row: results(x, d).find((r) => r.period === "7天"),
      reads: readsOf(x),
    }))
    .filter((x) => !!x.row && !!x.reads);
  const metric = (i: number, tag: string, u: string) => {
    const val = seven?.v[i];
    if (!myReads || val == null) return null;
    const samples = peers
      .flatMap((x) =>
        x.row?.v[i] != null && x.reads ? [(1000 * x.row.v[i]!) / x.reads] : [],
      )
      .sort((a, b) => a - b);
    const mid = Math.floor(samples.length / 2),
      baseline =
        samples.length >= 3
          ? (samples[mid] + samples[Math.floor((samples.length - 1) / 2)]) / 2
          : null;
    return (
      <p key={tag}>
        {tag} {((1000 * val) / myReads).toFixed(2)} {u} ·{" "}
        {baseline == null
          ? "同类对照不足 3 篇"
          : "同类中位数 " +
            baseline.toFixed(2) +
            " " +
            u +
            "（" +
            samples.length +
            " 篇）"}
      </p>
    );
  };
  const work = [...(d.batches ?? [])]
    .reverse()
    .flatMap((b) => b.works)
    .find((w) => w.date === day(t.published!) && w.title === t.post);
  return (
    <div>
      <b>{t.post}</b>
      <p>
        发布于 {clock(t.published!)} · {t.taskId}
      </p>
      {hidden ? (
        "显示经营数据后查看复盘"
      ) : (
        <>
          {(d.wxTotals ?? []).map((x) => {
            const w = x.works?.find(
              (w) => w.title === t.post && w.date === day(t.published!),
            );
            return w ? (
              <p key={x.from + x.to}>
                微信阅读榜 · {x.from} 至 {x.to} · {w.reads.toLocaleString()}{" "}
                人，占 {w.share.toFixed(2)}%（区间数据）
              </p>
            ) : null;
          })}
          {work && (
            <p>
              趋势榜单匹配（各渠道不相加）
              {Object.entries(work.counts)
                .map(([k, n]) => k + " " + n)
                .join(" · ")}
            </p>
          )}
          {[2, 24, 72, 168, 720].map((h, i) => {
            const label = ["2小时", "24小时", "72小时", "7天", "30天"][i],
              row = rows.find((r) => r.period === label);
            return (
              <p key={h}>
                {label} ·{" "}
                {row
                  ? "阅读 " +
                    unit(row.v[0], "人") +
                    " / 新增关注 " +
                    unit(row.v[3], "人") +
                    " / 广告收入 " +
                    yuan(row.v[1])
                  : now < t.published! + h * 3600000
                    ? "未到期"
                    : "待补单篇数据"}
              </p>
            );
          })}
          {seven && myReads && seven.v[1] != null && (
            <div>
              <b>7 天 · 每千阅读表现（7 天广告收入 ÷ 阅读人数 × 1000）</b>
              {metric(1, "广告收入", "元/千读")}
              {metric(3, "新增关注", "人/千读")}
              {metric(5, "分享", "次/千读")}
              <small>阅读人数取 30 天口径（7 天周期行未返回阅读数）</small>
            </div>
          )}
          <small>按编号、链接或同日同标题关联。账号收入不分摊到单篇。</small>
        </>
      )}
    </div>
  );
}
