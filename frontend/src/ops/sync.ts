import {
  classify,
  key,
  merge,
  type Data,
  type FansDay,
  type FansLive,
  type Plan,
  type Row,
} from "./model";
import type { Batch } from "./reports";
import { commit } from "./vault";
import { linkPlans } from "./topic";
import { loadUnifiedLlmConfig, saveUnifiedLlmConfig } from "../utils/llmClient";

/**
 * 经营数据同步中心客户端。
 * 同步中心：meridian-ops-sync（Cloudflare Worker + KV），快照 schema = davylab.ops.sync.v1。
 * 地址与开关存 localStorage（含读取密钥的完整 URL 只保存在本机浏览器）。
 */
export const URL_KEY = "opsSyncUrl";
export const AUTO_KEY = "opsSyncAuto";
export const AT_KEY = "opsSyncAt";
export const MSG_KEY = "opsSyncMsg";
export const INFO_KEY = "opsSyncInfo";
export const OPS_SYNC_CONFIG_CHANGED_EVENT = "meridian:ops-sync-config-changed";
const PAIR_HASH_PREFIX = "#ops-sync=";

function emitSyncConfigChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPS_SYNC_CONFIG_CHANGED_EVENT));
  }
}

export type TrafficDay = {
  date: string;
  traffic: Record<string, number>;
  share?: number | null;
  link?: number | null;
  save?: number | null;
  posts?: number | null;
};

export type Snapshot = {
  schema: string;
  generated_at?: string;
  received_at?: string;
  source?: string;
  account?: string;
  rows?: Row[];
  plans?: Plan[];
  daily?: { date: string; account: string; income: number }[];
  fans?: FansDay[];
  fans_live?: FansLive;
  traffic?: TrafficDay[];
  meta?: {
    counts?: Record<string, number>;
    income_summary?: Record<string, unknown>;
    notes?: string[];
    [k: string]: unknown;
  };
};

export type SyncInfo = {
  generatedAt?: string;
  receivedAt?: string;
  rows?: number;
  dailyDays?: number;
  dailySum?: number;
  fansDays?: number;
  trafficDays?: number;
  incomeTotal?: number | null;
};

export type SyncResult = {
  changed: boolean;
  added: number;
  updated: number;
  dailyAdded: number;
  dailyUpdated: number;
  fansChanged: boolean;
  trafficChanged: boolean;
  rows: number;
  info: SyncInfo;
};

const TRAFFIC_BATCH = "同步中心 · 内容趋势";

export const syncUrl = () => localStorage.getItem(URL_KEY) || "";
export const syncAuto = () => localStorage.getItem(AUTO_KEY) !== "0";
export const syncMsg = () => localStorage.getItem(MSG_KEY) || "";
export const syncAt = () => localStorage.getItem(AT_KEY) || "";
export const syncInfo = (): SyncInfo => {
  try {
    return JSON.parse(localStorage.getItem(INFO_KEY) || "{}") as SyncInfo;
  } catch {
    return {};
  }
};
export const setSyncUrl = (u: string) => {
  localStorage.setItem(URL_KEY, u.trim());
  emitSyncConfigChanged();
};
export const setSyncAuto = (on: boolean) => {
  localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  emitSyncConfigChanged();
};

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(encoded: string): string {
  const norm = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export interface MobilePairPayload {
  u: string;
  a?: 0 | 1;
  p?: string;
}

/**
 * 生成手机 / iPad 一键配对链接（通过 URL Hash 传递，绝不发往页面托管服务器）。
 */
export function buildMobilePairLink(opts?: {
  url?: string;
  auto?: boolean;
  accessPassword?: string;
}): string {
  const targetUrl = (opts?.url ?? syncUrl()).trim();
  if (!/^https?:\/\/\S+$/i.test(targetUrl)) {
    throw Error("请先填写有效的同步中心地址（https://...）");
  }
  const payload: MobilePairPayload = {
    u: targetUrl,
    a: (opts?.auto ?? syncAuto()) ? 1 : 0,
  };
  const pwd = (opts?.accessPassword || "").trim();
  if (pwd) payload.p = pwd;
  const base =
    typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}`
      : "";
  return `${base}${PAIR_HASH_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

export interface MobilePairConsumeResult {
  paired: boolean;
  syncConfigured: boolean;
  passwordConfigured: boolean;
  error?: string;
}

/**
 * 启动时检测 URL Hash 中的 #ops-sync=... 配对信息，自动落盘并立刻清除地址栏 Hash，
 * 避免密钥残留在浏览器历史或截图中。
 */
export function consumeMobilePairFromHash(): MobilePairConsumeResult {
  if (typeof window === "undefined") {
    return { paired: false, syncConfigured: false, passwordConfigured: false };
  }
  const hash = window.location.hash || "";
  if (!hash.startsWith(PAIR_HASH_PREFIX)) {
    return { paired: false, syncConfigured: false, passwordConfigured: false };
  }
  const raw = hash.slice(PAIR_HASH_PREFIX.length).trim();
  // 无论解析成败都立即清除地址栏 Hash，防止敏感密钥滞留
  try {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  } catch {
    window.location.hash = "";
  }
  if (!raw) {
    return {
      paired: false,
      syncConfigured: false,
      passwordConfigured: false,
      error: "配对链接为空",
    };
  }
  try {
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<MobilePairPayload>;
    const u = typeof parsed.u === "string" ? parsed.u.trim() : "";
    if (!/^https?:\/\/\S+$/i.test(u)) {
      return {
        paired: false,
        syncConfigured: false,
        passwordConfigured: false,
        error: "配对链接中的同步中心地址无效",
      };
    }
    localStorage.setItem(URL_KEY, u);
    localStorage.setItem(AUTO_KEY, parsed.a === 0 ? "0" : "1");
    let passwordConfigured = false;
    if (typeof parsed.p === "string" && parsed.p.trim()) {
      const cfg = loadUnifiedLlmConfig();
      saveUnifiedLlmConfig({ ...cfg, managedAccessPassword: parsed.p.trim() });
      passwordConfigured = true;
    }
    emitSyncConfigChanged();
    return { paired: true, syncConfigured: true, passwordConfigured };
  } catch {
    return {
      paired: false,
      syncConfigured: false,
      passwordConfigured: false,
      error: "无法解析手机/Pad 配对链接，请重新从电脑端生成",
    };
  }
}

const okRow = (r: Row) =>
  !!r &&
  /^\d{4}-\d\d-\d\d$/.test(String(r.date || "")) &&
  !!r.title &&
  !!r.type &&
  !!r.period &&
  Array.isArray(r.v);

/** 快照里的领域为空时，按工作台同一套标题规则补齐，避免「领域」维度空白。 */
const withTopic = (r: Row): Row => (r.topic ? r : { ...r, topic: classify(r.title) });

export async function fetchSnapshot(url: string): Promise<Snapshot> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401) throw Error("同步密钥无效");
  if (!res.ok) throw Error("同步中心返回 " + res.status);
  const s = (await res.json()) as Snapshot;
  if (s?.schema !== "davylab.ops.sync.v1" || !Array.isArray(s.rows))
    throw Error("快照格式不符");
  return s;
}

/**
 * 把快照合并进本机数据：
 * - rows 按 (date,type,id|title,period) 整行替换；同时统计新增 / 更新条数，便于界面给出明确反馈；
 * - plans 只补缺，不覆盖本地编辑；
 * - daily（账号日收入）以同步中心为准按 date+account 更新，后台收入会随时间增长，不能只补缺。
 */
export function applySnapshot(d: Data, s: Snapshot) {
  const rows = (s.rows || []).filter(okRow).map(withTopic);
  const before = new Map(
    d.rows.map((r) => [key(r) + "|" + r.period, JSON.stringify(r)]),
  );
  let added = 0;
  let updated = 0;
  for (const r of rows) {
    const k = key(r) + "|" + r.period;
    if (!before.has(k)) added++;
    else if (before.get(k) !== JSON.stringify(r)) updated++;
  }
  const merged = merge(d.rows, rows);

  const plans = [...d.plans];
  for (const p of s.plans || []) {
    if (p?.key && p?.type && !plans.some((x) => x.key === p.key && x.type === p.type))
      plans.push(p);
  }

  const daily = [...d.daily];
  let dailyAdded = 0;
  let dailyUpdated = 0;
  for (const x of s.daily || []) {
    if (
      !(
        x?.date &&
        x?.account &&
        typeof x.income === "number" &&
        Number.isFinite(x.income)
      )
    )
      continue;
    const i = daily.findIndex((y) => y.date === x.date && y.account === x.account);
    if (i < 0) {
      daily.push({ date: x.date, account: x.account, income: x.income });
      dailyAdded++;
    } else if (daily[i].income !== x.income) {
      daily[i] = { date: x.date, account: x.account, income: x.income };
      dailyUpdated++;
    }
  }

  // 每日阅读/分享/收藏/发表：写入一条「内容趋势」批次，与账号日收入按日期合并，
  // 这样 RPM、千人收入、渠道来源等分析才有分母；同名批次整体替换，不重复累积。
  const trafficDays = (s.traffic || [])
    .filter(
      (x) =>
        x &&
        /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || "")) &&
        x.traffic &&
        typeof x.traffic === "object",
    )
    .map((x) => ({
      date: x.date,
      traffic: x.traffic,
      ...(typeof x.share === "number" ? { share: x.share } : {}),
      ...(typeof x.link === "number" ? { link: x.link } : {}),
      ...(typeof x.save === "number" ? { save: x.save } : {}),
      ...(typeof x.posts === "number" ? { posts: x.posts } : {}),
    }));
  // 粉丝日数据（用户分析·用户增长）：整段以同步中心为准替换，缺失不估算。
  const fans = (s.fans || [])
    .filter(
      (x) =>
        x &&
        /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || "")) &&
        typeof x.total === "number" &&
        Number.isFinite(x.total),
    )
    .map((x) => ({
      date: x.date,
      ...(typeof x.new === "number" ? { new: x.new } : {}),
      ...(typeof x.cancel === "number" ? { cancel: x.cancel } : {}),
      ...(typeof x.net === "number" ? { net: x.net } : {}),
      total: x.total,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  let fansChanged = false;
  if (fans.length && JSON.stringify(fans) !== JSON.stringify(d.fans ?? []))
    fansChanged = true;
  const nextFans = fans.length ? fans : d.fans;
  // 首页实时总用户数（含当日）：以同步中心为准，缺省保留原值
  const liveRaw = s.fans_live;
  const fansLive: FansLive | undefined =
    liveRaw &&
    typeof liveRaw.total === "number" &&
    Number.isFinite(liveRaw.total)
      ? {
          ...(liveRaw.date ? { date: liveRaw.date } : {}),
          ...(liveRaw.captured_at ? { captured_at: liveRaw.captured_at } : {}),
          total: liveRaw.total,
          ...(typeof liveRaw.total_delta === "number"
            ? { total_delta: liveRaw.total_delta }
            : {}),
          ...(liveRaw.yesterday ? { yesterday: liveRaw.yesterday } : {}),
          ...(liveRaw.source ? { source: liveRaw.source } : {}),
        }
      : undefined;
  if (
    fansLive &&
    JSON.stringify(fansLive) !== JSON.stringify(d.fansLive ?? null)
  )
    fansChanged = true;

  let batches = d.batches;
  let trafficChanged = false;
  if (trafficDays.length) {
    const prev = (d.batches ?? []).find((b) => b.name === TRAFFIC_BATCH);
    if (!prev || JSON.stringify(prev.dates) !== JSON.stringify(trafficDays))
      trafficChanged = true;
    const next: Batch = {
      name: TRAFFIC_BATCH,
      hash: "ops-sync",
      kind: "内容趋势",
      dates: trafficDays,
      works: [],
      ads: [],
      slot: "未标明",
      span: trafficDays[0].date + " ~ " + trafficDays[trafficDays.length - 1].date,
      warning: "同步中心自动更新，同名批次整体替换",
      at: new Date().toISOString(),
    };
    batches = [...(d.batches ?? [])];
    const i = batches.findIndex((b) => b.name === TRAFFIC_BATCH);
    if (i < 0) batches.push(next);
    else batches[i] = next;
  }

  // 同步回来的作品自动回填选题档案（链接/编号/发布日期），发布满 7 天进入复盘中
  const base = {
    ...d,
    rows: merged,
    plans,
    daily,
    ...(nextFans ? { fans: nextFans } : {}),
    ...(fansLive ? { fansLive } : {}),
    ...(batches ? { batches } : {}),
  };
  const linked = linkPlans(base);
  const changed =
    merged.length !== d.rows.length ||
    added + updated > 0 ||
    plans.length !== d.plans.length ||
    dailyAdded + dailyUpdated > 0 ||
    fansChanged ||
    trafficChanged ||
    linked.changed;
  return {
    data: { ...base, plans: linked.plans },
    changed,
    added,
    updated,
    dailyAdded,
    dailyUpdated,
    fansChanged,
    trafficChanged,
  };
}

let inflight: Promise<SyncResult> | null = null;

/** 拉一次快照并落库；并发调用复用同一个请求，避免自动同步与手动同步互相抢先。 */
export function syncOnce(): Promise<SyncResult> {
  if (inflight) return inflight;
  inflight = (async () => {
    const url = syncUrl();
    if (!url) throw Error("未配置同步中心地址");
    let s: Snapshot;
    try {
      s = await fetchSnapshot(url);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      localStorage.setItem(MSG_KEY, "同步失败：" + m);
      throw e;
    }
    let r = { changed: false, added: 0, updated: 0, dailyAdded: 0, dailyUpdated: 0, fansChanged: false, trafficChanged: false };
    await commit((cur) => {
      const x = applySnapshot(cur, s);
      r = {
        changed: x.changed,
        added: x.added,
        updated: x.updated,
        dailyAdded: x.dailyAdded,
        dailyUpdated: x.dailyUpdated,
        fansChanged: x.fansChanged,
        trafficChanged: x.trafficChanged,
      };
      return x.data;
    });
    const daily = s.daily || [];
    const info: SyncInfo = {
      generatedAt: s.generated_at || "",
      receivedAt: s.received_at || "",
      rows: s.rows?.length ?? 0,
      dailyDays: daily.length,
      dailySum:
        Math.round(daily.reduce((a, x) => a + (Number(x.income) || 0), 0) * 100) / 100,
      fansDays: (s.fans || []).length,
      trafficDays: (s.traffic || []).length,
      incomeTotal:
        typeof s.meta?.income_summary?.total_income === "number"
          ? (s.meta.income_summary.total_income as number)
          : null,
    };
    const parts: string[] = [];
    if (r.added) parts.push("新增 " + r.added + " 条");
    if (r.updated) parts.push("更新 " + r.updated + " 条");
    if (r.dailyAdded + r.dailyUpdated)
      parts.push("日收入 " + (r.dailyAdded + r.dailyUpdated) + " 天");
    if (r.fansChanged)
      parts.push("粉丝数据 " + (s.fans?.length ?? 0) + " 天");
    if (r.trafficChanged)
      parts.push("每日阅读 " + (s.traffic?.length ?? 0) + " 天");
    const msg = parts.length
      ? "已从同步中心同步：" + parts.join("、")
      : "同步完成，已是最新";
    localStorage.setItem(AT_KEY, new Date().toISOString());
    localStorage.setItem(MSG_KEY, msg);
    localStorage.setItem(INFO_KEY, JSON.stringify(info));
    return {
      changed: r.changed,
      added: r.added,
      updated: r.updated,
      dailyAdded: r.dailyAdded,
      dailyUpdated: r.dailyUpdated,
      fansChanged: r.fansChanged,
      trafficChanged: r.trafficChanged,
      rows: s.rows?.length ?? 0,
      info,
    };
  })();
  return inflight.finally(() => {
    inflight = null;
  });
}
