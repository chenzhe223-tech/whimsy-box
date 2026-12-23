import { merge, type Data, type Plan, type Row } from "./model";
import { commit } from "./vault";

/**
 * 经营数据同步中心客户端。
 * 同步中心：meridian-ops-sync（Cloudflare Worker + KV），快照 schema = davylab.ops.sync.v1。
 * 地址与开关存 localStorage（含读取密钥的完整 URL 只保存在本机浏览器）。
 */
export const URL_KEY = "opsSyncUrl";
export const AUTO_KEY = "opsSyncAuto";
export const AT_KEY = "opsSyncAt";
export const MSG_KEY = "opsSyncMsg";

export type Snapshot = {
  schema: string;
  generated_at?: string;
  received_at?: string;
  source?: string;
  account?: string;
  rows?: Row[];
  plans?: Plan[];
  daily?: { date: string; account: string; income: number }[];
};

export const syncUrl = () => localStorage.getItem(URL_KEY) || "";
export const syncAuto = () => localStorage.getItem(AUTO_KEY) !== "0";
export const setSyncUrl = (u: string) => localStorage.setItem(URL_KEY, u.trim());
export const setSyncAuto = (on: boolean) =>
  localStorage.setItem(AUTO_KEY, on ? "1" : "0");

const okRow = (r: Row) =>
  !!r &&
  /^\d{4}-\d\d-\d\d$/.test(String(r.date || "")) &&
  !!r.title &&
  !!r.type &&
  !!r.period &&
  Array.isArray(r.v);

export async function fetchSnapshot(url: string): Promise<Snapshot> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401) throw Error("同步密钥无效");
  if (!res.ok) throw Error("同步中心返回 " + res.status);
  const s = (await res.json()) as Snapshot;
  if (s?.schema !== "davylab.ops.sync.v1" || !Array.isArray(s.rows))
    throw Error("快照格式不符");
  return s;
}

/** 把快照合并进本机数据：rows 按 (date,type,id|title,period) 整行替换；plans/daily 只补缺不覆盖本地编辑。 */
export function applySnapshot(d: Data, s: Snapshot) {
  const rows = (s.rows || []).filter(okRow);
  const merged = merge(d.rows, rows);
  const plans = [...d.plans];
  for (const p of s.plans || []) {
    if (p?.key && p?.type && !plans.some((x) => x.key === p.key && x.type === p.type))
      plans.push(p);
  }
  const daily = [...d.daily];
  for (const x of s.daily || []) {
    if (
      x?.date &&
      x?.account &&
      typeof x.income === "number" &&
      !daily.some((y) => y.date === x.date && y.account === x.account)
    )
      daily.push(x);
  }
  const changed =
    JSON.stringify(merged) !== JSON.stringify(d.rows) ||
    plans.length !== d.plans.length ||
    daily.length !== d.daily.length;
  return { data: { ...d, rows: merged, plans, daily }, changed };
}

/** 拉一次快照并落库；返回是否有变化。 */
export async function syncOnce() {
  const url = syncUrl();
  if (!url) throw Error("未配置同步中心地址");
  const s = await fetchSnapshot(url);
  let changed = false;
  await commit((cur) => {
    const r = applySnapshot(cur, s);
    changed = r.changed;
    return r.data;
  });
  localStorage.setItem(AT_KEY, new Date().toISOString());
  localStorage.setItem(
    MSG_KEY,
    changed ? `已同步 ${s.rows?.length ?? 0} 条作品快照` : "已是最新",
  );
  return { changed, rows: s.rows?.length ?? 0 };
}
