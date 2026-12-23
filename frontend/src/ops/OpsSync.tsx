import { useEffect, useState } from "react";
import {
  syncUrl,
  syncAuto,
  syncMsg,
  syncAt,
  syncInfo,
  setSyncUrl,
  setSyncAuto,
  syncOnce,
  type SyncInfo,
} from "./sync";
import type { Save } from "./Ledger";
import { fmtTime } from "./model";

/** 设置与备份 → 同步中心面板：配置地址、开关自动同步、立即同步，并展示同步结果与快照摘要。 */
export function OpsSync({
  save,
  notify,
}: {
  save: Save;
  notify: (s: string) => void;
  onSync?: () => void;
}) {
  const [url, U] = useState(syncUrl());
  const [auto, A] = useState(syncAuto());
  const [busy, B] = useState(false);
  const [at, T] = useState(syncAt());
  const [msg, M] = useState(syncMsg());
  const [info, I] = useState<SyncInfo>(syncInfo());

  // 自动同步（打开页面 / 每 60 秒 / 聚焦）在后台跑，这里定时回读状态，让结果可见。
  useEffect(() => {
    const id = setInterval(() => {
      T(syncAt());
      M(syncMsg());
      I(syncInfo());
    }, 2000);
    return () => clearInterval(id);
  }, []);

  async function run(saveFirst: boolean) {
    if (!url.trim()) {
      notify("请先填写同步中心地址");
      return;
    }
    B(true);
    try {
      if (saveFirst) {
        setSyncUrl(url);
        setSyncAuto(auto);
      }
      const r = await syncOnce();
      T(syncAt());
      M(syncMsg());
      I(syncInfo());
      const parts: string[] = [];
      if (r.added) parts.push(`新增 ${r.added} 条`);
      if (r.updated) parts.push(`更新 ${r.updated} 条`);
      if (r.dailyAdded + r.dailyUpdated)
        parts.push(`日收入 ${r.dailyAdded + r.dailyUpdated} 天`);
      if (r.fansChanged) parts.push("粉丝数据已更新");
      if (r.trafficChanged) parts.push("每日阅读/曝光已更新");
      await save(
        (a) => a,
        parts.length ? "同步完成：" + parts.join("、") : "同步完成：数据已是最新",
      );
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      M("同步失败：" + m);
      notify("同步失败：" + m);
    } finally {
      B(false);
    }
  }

  const failed = msg.startsWith("同步失败");
  return (
    <section>
      <h2>经营数据同步中心</h2>
      <p>
        填写同步中心地址后，页面打开时与每 60 秒自动拉取最新快照并合并进本机台账：作品按
        日期+类型+编号+周期 整行替换，账号日收入与粉丝日数据按日期更新，选题只补缺不覆盖本地编辑。地址含读取密钥，只保存在本机浏览器。
      </p>
      <div className="orow">
        <input
          aria-label="同步中心地址"
          type="url"
          placeholder="https://meridian-ops-sync.chenzhe223.workers.dev/api/ops/snapshot?key=…"
          value={url}
          onChange={(e) => U(e.target.value)}
          style={{ minWidth: 320, flex: 1 }}
        />
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              A(e.target.checked);
              setSyncAuto(e.target.checked);
            }}
          />{" "}
          自动同步
        </label>
        <button className="primary" disabled={busy} onClick={() => void run(true)}>
          {busy ? "同步中…" : "保存并同步"}
        </button>
        <button disabled={busy} onClick={() => void run(false)}>
          立即同步
        </button>
      </div>
      <p style={failed ? { color: "#c0392b" } : undefined}>
        {at ? "上次同步 " + fmtTime(at) : "尚未同步"}
        {msg ? " · " + msg : ""}
      </p>
      {info.rows ? (
        <p>
          快照生成 {fmtTime(info.generatedAt) || "—"} · 作品记录 {info.rows} 条
          {info.dailyDays
            ? ` · 账号日收入 ${info.dailyDays} 天（合计 ¥${info.dailySum ?? 0}）`
            : " · 暂无账号日收入"}
          {info.fansDays ? ` · 粉丝数据 ${info.fansDays} 天` : ""}
          {info.trafficDays ? ` · 阅读数据 ${info.trafficDays} 天` : ""}
          {info.incomeTotal != null ? ` · 流量主累计广告收入 ¥${info.incomeTotal}` : ""}
        </p>
      ) : null}
    </section>
  );
}
