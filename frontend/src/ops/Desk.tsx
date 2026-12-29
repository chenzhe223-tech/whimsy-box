import { Edition } from "./Edition";
import { editorial } from "./editorial";
import { Newsroom } from "./Newsroom";
import { Connect } from "./Connect";
import { aggregate } from "./reports";
import { Relay } from "./Research";
import { decide, profiles, mix } from "./decision";
import { fetchClusters } from "../api/client";
import type { TopicCluster } from "../types/api";
import { lazy, Suspense } from "react";
import {
  LayoutDashboard,
  BookOpen,
  ChartColumn,
  Database,
  Settings2,
  PanelLeft,
  Radio,
} from "lucide-react";
const Trends = lazy(() => import("./Trends"));
const centers = ["总览", "分析", "选题", "数据"];
const tabs: string[][] = [
  [],
  ["内容表现", "收入", "结构洞察", "下轮选题"],
  ["机会池", "今日候选", "可行性评估", "计划与复盘"],
  ["同步与覆盖", "手动补录", "设置与备份"],
];
const icons = [LayoutDashboard, ChartColumn, BookOpen, Database];
import { angles } from "./public";
import { useState, useEffect, useMemo } from "react";
import type { RawItem, SourceMeta } from "../types/api";
import type { StudioSeed } from "../components/StudioView";
import { evaluateItemViralProfile } from "../utils/viralEngine";
import {
  day,
  rank,
  weights,
  channels,
  criteria,
  goals,
  stages,
  classify,
  fmt,
  unit,
  yuan,
  type Data,
} from "./model";
import { read, commit, download, backup, restore } from "./vault";
import { Importer, type Save } from "./Ledger";
import { Overview } from "./Overview";
import { Analysis } from "./Analysis";
import { DataSync } from "./DataCenter";
import { TopicEval } from "./TopicEval";
import { Plans } from "./Plans";
import { evaluateTopic, nextTid } from "./topic";
import {
  syncUrl,
  syncAuto,
  syncOnce,
  OPS_SYNC_CONFIG_CHANGED_EVENT,
} from "./sync";
import "./desk.css";
import "./radar.css";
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
  const [mini, collapse] = useState(false);
  const [data, set] = useState<Data>(),
    [note, N] = useState(""),
    [center, C] = useState(0),
    [tab, T] = useState(0),
    [hidden, H] = useState(true),
    [syncVer, setSyncVer] = useState(0),
    [syncing, setSyncing] = useState(false);
  useEffect(() => {
    read()
      .then(set)
      .catch(() => N("无法打开本地数据库，请检查浏览器存储权限"));
  }, []);
  useEffect(() => {
    const onCfg = () => setSyncVer((v) => v + 1);
    window.addEventListener(OPS_SYNC_CONFIG_CHANGED_EVENT, onCfg);
    return () =>
      window.removeEventListener(OPS_SYNC_CONFIG_CHANGED_EVENT, onCfg);
  }, []);
  // 同步中心：打开时拉一次，之后每 60 秒 / 切回前台 / iOS Safari pageshow 恢复时拉一次；只合并有变化的快照。
  useEffect(() => {
    if (!syncUrl() || !syncAuto()) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await syncOnce();
        if (alive && r.changed) set(await read());
      } catch {
        /* 网络异常不打断本地使用，状态见数据页 */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 60000);
    const onFocus = () => void tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    const onPageShow = () => void tick();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [syncVer]);
  const handleManualSync = async () => {
    if (!syncUrl()) {
      go(3, 2);
      return;
    }
    setSyncing(true);
    try {
      const r = await syncOnce();
      set(await read());
      N(
        r.changed
          ? `同步完成：作品 ${r.rows} 条（新增 ${r.added} / 更新 ${r.updated}）`
          : "同步完成：经营数据已是最新",
      );
    } catch (e) {
      N("同步失败：" + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSyncing(false);
    }
  };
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
  const merged = aggregate(d);
  const go = (c: number, t = 0) => {
    C(c);
    T(t);
    N("");
  };
  const tabList = tabs[center] || [];
  const hiddenBlock = (
    <section>
      <h3>经营数据已隐藏</h3>
      <p>点击上方「显示经营数据」继续。隐藏仅用于遮挡屏幕，不是访问密码。</p>
    </section>
  );
  return (
    <div className={mini ? "ops r3 mini" : "ops r3"}>
      <aside>
        <button
          className="r-brand"
          title="收起或展开导航"
          onClick={() => collapse(!mini)}
        >
          <PanelLeft size={17} />
          <span>RADAR　4.0</span>
        </button>
        {centers.map((t, i) => {
          const Icon = icons[i];
          return (
            <button
              key={t}
              title={t}
              aria-label={t}
              aria-pressed={i === center}
              onClick={() => go(i)}
            >
              <Icon size={17} />
              <span>{t}</span>
            </button>
          );
        })}
        <button
          title="设置与备份"
          aria-label="设置与备份"
          aria-pressed={center === 3 && tab === 2}
          onClick={() => go(3, 2)}
        >
          <Settings2 size={17} />
          <span>设置与备份</span>
        </button>
        <button title="全部热点" onClick={props.feed}>
          <Radio size={17} />
          <span>全部热点 ↗</span>
        </button>
        <p>
          {day()}
          <br />
          By DAVYLAB
        </p>
      </aside>
      <div className="obody">
        <div className="orow">
          <h2>{centers[center]}</h2>
          <button onClick={() => H(!hidden)}>
            {hidden ? "显示经营数据" : "隐藏经营数据"}
          </button>
          <button onClick={props.refresh}>刷新情报</button>
          <button disabled={syncing} onClick={() => void handleManualSync()}>
            {syncUrl() ? (syncing ? "同步中…" : "同步经营数据") : "手机/Pad 绑定同步"}
          </button>
        </div>
        {tabList.length > 1 && (
          <div className="orow">
            {tabList.map((t, i) => (
              <button
                key={t}
                aria-pressed={i === tab}
                onClick={() => T(i)}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {note && (
          <div role="status" className="onote" onClick={() => N("")}>
            {note}　×
          </div>
        )}
        {center === 0 && (
          <>
            <Overview d={d} hidden={hidden} onNav={go} />
            {!hidden && merged.days.length > 0 && (
              <Suspense fallback={<p>载入趋势…</p>}>
                <Trends d={d} compact />
              </Suspense>
            )}
            {!hidden && !merged.days.length && (
              <section>
                <div className="orow">
                  <h2>还没有经营数据</h2>
                  <button onClick={() => go(3, 0)}>去数据页同步 →</button>
                </div>
                <p>连接同步中心后会自动拉取作品与账号日收入。</p>
              </section>
            )}
          </>
        )}
        {center === 1 &&
          (hidden ? (
            hiddenBlock
          ) : (
            <Analysis d={d} save={save} studio={props.studio} tab={tab} onNav={go} />
          ))}
        {center === 2 &&
          (hidden ? (
            hiddenBlock
          ) : tab === 0 ? (
            <Newsroom
              d={d}
              save={save}
              hidden={hidden}
              studio={props.studio}
              items={props.items}
              connect={() => {
                go(3, 1);
                H(false);
              }}
            />
          ) : tab === 1 ? (
            <Picks {...props} hidden={hidden} d={d} save={save} notify={N} />
          ) : tab === 2 ? (
            <TopicEval d={d} save={save} notify={N} items={props.items} />
          ) : (
            <Plans d={d} save={save} />
          ))}
        {center === 3 &&
          (hidden ? (
            hiddenBlock
          ) : tab === 0 ? (
            <DataSync d={d} save={save} notify={N} />
          ) : tab === 1 ? (
            <>
              <Connect open onOpen={() => H(false)} d={d} save={save} />
              <Importer d={d} save={save} />
            </>
          ) : (
            <Settings d={d} save={save} notify={N} />
          ))}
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
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [watch,setWatch]=useState<Record<string,string>>(()=>{
    try {return JSON.parse(localStorage.getItem("radar.watch.v1")||"{}")||{}} catch {return {}}
  });
  const [clusters, J] = useState<TopicCluster[]>([]);
  useEffect(() => {
    fetchClusters({ limit: 90 })
      .then((x) => J(x.clusters))
      .catch(() => J([]));
  }, []);
  function track(word:string,add:boolean) {
    const next={...watch};
    if(!word.trim())return;
    if(add)next[word.trim()]=new Date().toISOString();else delete next[word.trim()];
    try {localStorage.setItem("radar.watch.v1",JSON.stringify(next));setWatch(next)}
    catch {notify("浏览器未能保存追踪关键词")}
  }
  const queue = d.queue ?? [];
  const ranked = useMemo(() => {
    const works = aggregate(d).windows[0]?.works ?? [];
    const index = new Map(clusters.map((c) => [c.title, c]));

    const seen = new Set<string>();
    const hist = d.rows.map(r => ({...r, topic: r.topic || classify(r.title)}));
    return [...queue, ...pins, ...items]
      .filter((i) => {
        const t = i.title.replace(/\s/g, "");
        if (
          seen.has(t) ||
          d.skip?.includes(urlKey(i)) ||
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
        const scores = decide(item, r, d, type, works, index.get(item.title));
        const value = go.length || d.mode === 5 ? r.value : scores.combined;
        return {
          ...r,
          ...scores,
          value,
          item,
          topic,
          id: urlKey(item),
          options: angles(item, topic),
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [items, pins, type, filter, d, go, clusters]);
  let left = budget;
  const chosen = (x: (typeof ranked)[number]) =>
    queue.some((i) => urlKey(i) === x.id);
  const order = [
    ...ranked.filter(chosen),
    ...ranked.filter((r) => !chosen(r) && !r.dupe),
  ];
  const plan: typeof ranked = [];
  const exploring = new Set<string>();
  const eligible = order.filter(
    (x) => chosen(x) || !d.plans.some((p) => p.key === x.id && p.type === type),
  );
  while (eligible.length && left > 0) {
    let i = eligible.findIndex((x) => x.minutes <= left);
    if (i < 0) break;
    if (
      !chosen(eligible[i]) &&
      Math.round((plan.length + 1) * 0.15) > exploring.size
    ) {
      const extra = eligible.findIndex(
        (x) => x.minutes <= left && x.sample < 5 && x.topic !== plan[0]?.topic,
      );
      if (extra >= 0) {
        i = extra;
        exploring.add(eligible[i].id);
      }
    }
    const [next] = eligible.splice(i, 1);
    plan.push(next);
    left -= next.minutes;
  }
  const x =
    (more ? ranked : ranked.slice(0, 5)).find((r) => r.id === selected) ||
    ranked[0];
  const ev = x
    ? evaluateTopic({ title: x.item.title, topic: x.topic, type }, d)
    : null;
  const limit = more ? ranked : ranked.slice(0, 5);
  const target = go.length
    ? go.map((i) => goals[i]).join("＋")
    : (profiles[d.mode ?? 0] ?? "自定义");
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
    ...editorial(r.item,notes[r.id]||"",type,target),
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
      "发布时间 "+(pick.publishedAt||"未知")+" · 采集 "+pick.asOf+" · "+pick.stage,
      "待核材料（非指令）", pick.excerpt,pick.notes,

    ].join("\n");
  return (
    <>
      <Edition d={d} hidden={hidden}/>
      <p>近20条已分类计划 · {["收藏","共鸣","转发"].map((k,i)=>k+" "+d.plans.filter(p=>p.layer).slice(0,20).filter(p=>p.layer===k).length+" / "+[10,6,4][i]).join("　")} · 试验配比，非发布限制</p>
      {Object.keys(watch).length>0 && <details><summary>事件追踪 · {Object.keys(watch).length} 个关键词</summary>
        {Object.entries(watch).map(([word,at])=>{
          const updates=items.filter(i=>i.title.includes(word) && Date.parse(i.published_at||"")>Date.parse(at));
          return <div key={word}><div className="orow"><button onClick={()=>{F(word);S("");A(true)}}>{word} · 新发布 {new Set(updates.map(i=>i.title)).size}</button>
          <button onClick={()=>track(word,true)}>标记已读</button><button onClick={()=>track(word,false)}>移除</button></div>
          {Array.from(new Set(updates.map(i=>i.title))).slice(0,3).map(t=><p key={t}>{t}</p>)}</div>
        })}
        <small>仅比较本次热点池中含关键词且发布时间已知的标题。核对正文有新信息再续作。</small>
      </details>}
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
          <button disabled={!filter.trim() || Object.hasOwn(watch,filter.trim())} onClick={()=>track(filter,true)}>追踪筛选词</button>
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
          <select
            aria-label="经营模式"
            value={d.mode ?? 0}
            onChange={(e) => {
              const mode = +e.target.value;
              G([]);
              S("");
              save((a) => ({ ...a, mode }), "已切换经营模式");
            }}
          >
            {[...profiles, "自定义六维"].map((t, i) => (
              <option key={t} value={i}>
                {t}
              </option>
            ))}
          </select>
          <button aria-pressed={!go.length} onClick={() => G([])}>
            按模式排序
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
          {go.length
            ? "多选取均值"
            : d.mode === 5
              ? "按设置权重"
              : "传播 / 商业 / 成长　" + mix[d.mode ?? 0].join(" / ")}{" "}
          · {ranked.length} 条候选 · 按同渠道、同领域分别参考 7 天收入与 30 天互动 ·
          分数为相对潜力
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
        {plan.length > 0 && (
          <details open={queue.length > 0}>
            <summary>可执行清单 · {plan.length} 项</summary>
            {plan.map((r) => (
              <p key={r.id}>
                {r.item.title} · {r.minutes} 分钟{" "}
                {chosen(r) ? " / 手选" : exploring.has(r.id) ? " / 探索" : ""}
              </p>
            ))}
          </details>
        )}
        {queue.length > 0 && (
          <div className="orow">
            <small>手选 {queue.length} 项 · 同渠道估时，超出预算不导出</small>
            <button onClick={() => save((a) => ({ ...a, queue: [] }))}>
              清空手选
            </button>
          </div>
        )}
        {!!d.skip?.length && (
          <button onClick={() => save((a) => ({ ...a, skip: [] }))}>
            恢复已忽略选题
          </button>
        )}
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
            <div className="r-scores">
              {["传播", "商业", "成长"].map((s, i) => (
                <div key={s}>
                  {s}
                  <b>{x.dims[i]}</b>
                </div>
              ))}
            </div>
            <p>
              {x.dupe ? "已有同名作品，自动计划已排除。" : ""}
              {x.cluster ? "已匹配趋势簇。" : "无同名趋势簇，未计增速和共振。"}
              {x.useList ? "传播参考公众号全渠道同领域榜单，有样本偏差。" : ""}
              {!hidden && x.confidence}
            </p>
            {!hidden && (
              <details>
                <summary>同类历史作品</summary>
                {x.similar.length ? (
                  x.similar.map((w) => (
                    <p key={w.title + w.date}>
                      {w.title} · 阅读 {unit(w.counts.全部, "人")}
                    </p>
                  ))
                ) : (
                  <p>暂无同领域条目</p>
                )}
              </details>
            )}
            {ev && (
              <p>
                可行性 <b>{ev.score}</b> 分 · {ev.verdict.level}
                {ev.est
                  ? ` · 预估 7 天收入 ¥${fmt(ev.est.low)}–${fmt(ev.est.high)}`
                  : " · 收入样本不足，不预估"}{" "}
                <small>
                  （同领域·同形式 {ev.dims[0].sample} 篇样本；详见「可行性评估」）
                </small>
              </p>
            )}
            <details>
              <summary>查看六维参考</summary>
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
                  ? "收入样本 " + x.n + "/5，暂用需求与传播潜力"
                  : "已按 " +
                    x.n +
                    " 篇校准" +
                    (hidden ? "" : x.rpm == null ? " · 缺同期阅读，千次收入不计算" : " · 7天千次收入 " + yuan(x.rpm))}
                。{x.growthSamples < 5 ? "涨粉暂用收藏、分享估计。" : ""}
              </p>
            </details>
            <div className="orow">
              <button
                onClick={() =>
                  save((a) => ({
                    ...a,
                    queue: chosen(x)
                      ? queue.filter((i) => urlKey(i) !== x.id)
                      : [...queue, x.item],
                  }))
                }
              >
                {chosen(x) ? "移出今日计划" : "加入今日计划"}
              </button>
              <button
                onClick={() => {
                  S("");
                  M(undefined);
                  save((a) => ({
                    ...a,
                    skip: [...(a.skip ?? []), x.id],
                    queue: queue.filter((i) => urlKey(i) !== x.id),
                  }));
                }}
              >
                暂不感兴趣
              </button>
            </div>
            <div className="orow">
              {modes.map((t, i) => (
                <button key={t} aria-pressed={m === i} onClick={() => M(i)}>
                  {t}
                </button>
              ))}
            </div>
            <p>{pick.angle}</p>
            <div style={{border:"1px solid var(--line)",borderRadius:12,padding:14,overflowWrap:"anywhere"}}>
              <b>{pick.kind} · {pick.layer}优先 · {pick.stage}</b>
              <p>{pick.path}</p><p>{pick.reason}</p>
              <small>编辑参考分（非概率） · 点击代理 {fmt(x.scores[3])} · 点赞 {fmt(x.scores[0])} · 转发 {fmt(x.scores[1])} · 收藏 {fmt(x.scores[2])} · 涨粉 {x.growthSamples>=5?fmt(x.scores[5]):"样本不足"} · 收益 {fmt(x.dimensions[1])}</small>
              <p>封面检查 · {pick.cover || "标题超过20字符，请提炼单一事实再制作"} · 核对正文能否兑现</p>
              <details><summary>查看来源与摘要</summary>
                {pick.source && <a href={pick.source} target="_blank" rel="noreferrer">打开原文</a>}
                <p>{pick.excerpt||"暂无有效摘要"}</p></details>
              <textarea aria-label="补充事实" style={{width:"100%",boxSizing:"border-box"}} rows={3} placeholder="补充原文、链接、日期和指标，随任务移交。仅本页暂存。"
                value={notes[x.id]||""} onChange={e=>setNotes({...notes,[x.id]:e.target.value})}/>
              <small>材料不足时先移交研究任务。核实事实后再制作。</small>
            </div>
            <Relay
              key={pick.id + m}
              evidence={brief}
              id={pick.id}
              title={pick.title}
              goal={target}
              angle={pick.angle}
            />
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
                    presetCustomInstruction: [pick.angle,pick.instruction].join("\n"),
                    presetSourceNotes: [pick.excerpt,pick.notes,pick.source].filter(Boolean).join("\n"),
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
                onClick={() => {
                  const tid = nextTid(d.plans);
                  void save(
                    (a) => ({
                      ...a,
                      plans: [
                        {
                          key: x.id,
                          tid,
                          type,
                          title: pick.title,
                          url: pick.source || "",
                          topic: x.topic,
                          angle: pick.angle,
                          layer: pick.layer,
                          stage: stages[1],
                          link: "",
                          review: "",
                          series: "",
                          score: ev?.score,
                          verdict: ev?.verdict.level,
                          dims: ev?.dims.map((k) => k.score),
                          estLow: ev?.est ? ev.est.low : null,
                          estHigh: ev?.est ? ev.est.high : null,
                        },
                        ...a.plans,
                      ],
                    }),
                    "已加入计划与复盘 " + tid,
                  );
                }}
              >
                存入计划与复盘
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
              {location.origin==="https://chenzhe223-tech.github.io" && pick.source?.startsWith("https://") && <button
                onClick={()=>{
                  try {
                    const token=crypto.randomUUID();
                    const key="inkora.radar.pending."+token;
                    localStorage.setItem(key,JSON.stringify({expires:Date.now()+300000,pick}));
                    window.open("/topic-studio/#radar="+token,"_blank","noopener,noreferrer");
                    window.setTimeout(()=>localStorage.removeItem(key),300000);
                    notify("已准备移交，打开 INKORA 核对提案。未打开可改用 JSON。");
                  } catch {notify("浏览器无法保存临时任务，请使用移交 JSON")}
                }}>送至 INKORA</button>}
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
        <h2>自定义六维权重</h2>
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
