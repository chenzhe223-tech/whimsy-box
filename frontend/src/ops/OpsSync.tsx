import { useState } from "react";
import {
  syncUrl,
  syncAuto,
  setSyncUrl,
  setSyncAuto,
  syncOnce,
  AT_KEY,
  MSG_KEY,
} from "./sync";
import type { Save } from "./Ledger";

/** 设置与备份 → 同步中心面板：配置地址、开关自动同步、立即同步。 */
export function OpsSync({
  save,
  notify,
  onSync,
}: {
  save: Save;
  notify: (s: string) => void;
  onSync?: () => void;
}) {
  const [url, U] = useState(syncUrl());
  const [auto, A] = useState(syncAuto());
  const [busy, B] = useState(false);
  const [at, T] = useState(localStorage.getItem(AT_KEY) || "");
  const [msg, M] = useState(localStorage.getItem(MSG_KEY) || "");

  async function now() {
    if (!url.trim()) {
      notify("请先填写同步中心地址");
      return;
    }
    B(true);
    try {
      setSyncUrl(url);
      const r = await syncOnce();
      T(localStorage.getItem(AT_KEY) || "");
      M(localStorage.getItem(MSG_KEY) || "");
      await save(
        (a) => a,
        r.changed ? `已从同步中心更新 ${r.rows} 条作品快照` : "同步完成，已是最新",
      );
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      M("同步失败：" + m);
      notify("同步失败：" + m);
    } finally {
      B(false);
    }
  }

  return (
    <section>
      <h2>经营数据同步中心</h2>
      <p>
        填写同步中心地址后，页面打开时与每 60 秒自动拉取最新快照并合并进本机台账（按
        日期+类型+编号+周期 整行替换，选题与日收入只补缺、不覆盖本地编辑）。地址含读取密钥，只保存在本机浏览器。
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
        <button
          onClick={() => {
            setSyncUrl(url);
            setSyncAuto(auto);
            notify("同步设置已保存");
            onSync?.();
          }}
        >
          保存地址
        </button>
        <button className="primary" disabled={busy} onClick={() => void now()}>
          {busy ? "同步中…" : "立即同步"}
        </button>
      </div>
      <p>
        {at ? "上次同步 " + new Date(at).toLocaleString("zh-CN") : "尚未同步"}
        {msg ? " · " + msg : ""}
      </p>
    </section>
  );
}
