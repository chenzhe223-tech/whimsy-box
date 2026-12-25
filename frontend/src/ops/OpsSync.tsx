import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  syncUrl,
  syncAuto,
  syncMsg,
  syncAt,
  syncInfo,
  setSyncUrl,
  setSyncAuto,
  syncOnce,
  buildMobilePairLink,
  OPS_SYNC_CONFIG_CHANGED_EVENT,
  type SyncInfo,
} from "./sync";
import { loadUnifiedLlmConfig } from "../utils/llmClient";
import type { Save } from "./Ledger";
import { fmtTime } from "./model";

/** 设置与备份 → 同步中心面板：配置地址、开关自动同步、立即同步，并支持手机 / iPad 扫码一键配对。 */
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
  const [showQr, setShowQr] = useState(false);
  const [includePwd, setIncludePwd] = useState(() =>
    Boolean(loadUnifiedLlmConfig().managedAccessPassword.trim()),
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrErr, setQrErr] = useState("");
  const [copiedPair, setCopiedPair] = useState(false);

  const hasSavedAccessPwd = Boolean(
    loadUnifiedLlmConfig().managedAccessPassword.trim(),
  );

  // 自动同步（打开页面 / 每 60 秒 / 聚焦）在后台跑，这里定时回读状态，让结果可见。
  useEffect(() => {
    const refreshState = () => {
      T(syncAt());
      M(syncMsg());
      I(syncInfo());
    };
    const onCfgChanged = () => {
      U(syncUrl());
      A(syncAuto());
      refreshState();
    };
    const id = setInterval(refreshState, 2000);
    window.addEventListener(OPS_SYNC_CONFIG_CHANGED_EVENT, onCfgChanged);
    return () => {
      clearInterval(id);
      window.removeEventListener(OPS_SYNC_CONFIG_CHANGED_EVENT, onCfgChanged);
    };
  }, []);

  // 本地渲染配对二维码（不请求任何外部二维码接口，密钥绝不外泄）
  useEffect(() => {
    if (!showQr) {
      setQrDataUrl("");
      setQrErr("");
      return;
    }
    const trimmed = url.trim();
    if (!trimmed) {
      setQrDataUrl("");
      setQrErr("请先填写同步中心地址");
      return;
    }
    let cancelled = false;
    try {
      const accessPassword = includePwd
        ? loadUnifiedLlmConfig().managedAccessPassword.trim()
        : "";
      const link = buildMobilePairLink({ url: trimmed, auto, accessPassword });
      void QRCode.toDataURL(link, {
        width: 196,
        margin: 2,
        errorCorrectionLevel: "M",
      })
        .then((dataUrl) => {
          if (!cancelled) {
            setQrDataUrl(dataUrl);
            setQrErr("");
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setQrErr(err instanceof Error ? err.message : "二维码生成失败");
          }
        });
    } catch (e) {
      setQrDataUrl("");
      setQrErr(e instanceof Error ? e.message : String(e));
    }
    return () => {
      cancelled = true;
    };
  }, [showQr, url, auto, includePwd]);

  async function copyPairLink() {
    const trimmed = url.trim();
    if (!trimmed) {
      notify("请先填写同步中心地址");
      return;
    }
    try {
      const accessPassword = includePwd
        ? loadUnifiedLlmConfig().managedAccessPassword.trim()
        : "";
      const link = buildMobilePairLink({ url: trimmed, auto, accessPassword });
      await navigator.clipboard.writeText(link);
      setCopiedPair(true);
      notify("已复制手机 / iPad 专属配对链接（含读取密钥，请仅自用）");
      setTimeout(() => setCopiedPair(false), 2200);
    } catch (e) {
      notify("复制失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }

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
          style={{ minWidth: 0, width: "100%", flex: "1 1 240px" }}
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

      <div
        style={{
          marginTop: 14,
          padding: 12,
          borderRadius: 12,
          border: "1px dashed var(--border-strong)",
          background: "var(--surface-subtle, rgba(15,23,42,0.03))",
        }}
      >
        <div className="orow" style={{ alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <strong>手机 / iPad 一键同步配对</strong>
            <div style={{ fontSize: 12, opacity: 0.78, marginTop: 2 }}>
              在电脑端生成专属配对码或链接，手机 / iPad 扫码（或通过微信文件传输助手打开）后自动保存配置、立即清除地址栏密钥并拉取最新快照。
            </div>
          </div>
        </div>

        <div className="orow" style={{ marginTop: 10, alignItems: "center" }}>
          <button
            type="button"
            disabled={!url.trim()}
            onClick={() => setShowQr((v) => !v)}
          >
            {showQr ? "隐藏配对二维码" : "生成手机 / iPad 配对二维码"}
          </button>
          <button
            type="button"
            disabled={!url.trim()}
            onClick={() => void copyPairLink()}
          >
            {copiedPair ? "✓ 已复制配对链接" : "复制配对链接"}
          </button>
          {hasSavedAccessPwd && (
            <label style={{ fontSize: 12 }}>
              <input
                type="checkbox"
                checked={includePwd}
                onChange={(e) => setIncludePwd(e.target.checked)}
              />{" "}
              一并携带本机 AI 访问密码
            </label>
          )}
        </div>

        {showQr && (
          <div
            style={{
              marginTop: 12,
              display: "flex",
              flexWrap: "wrap",
              gap: 14,
              alignItems: "center",
            }}
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="手机与 iPad 同步配对二维码"
                width={196}
                height={196}
                style={{
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "#ffffff",
                  padding: 4,
                }}
              />
            ) : (
              <span style={{ fontSize: 12, color: "#c0392b" }}>{qrErr || "正在生成二维码…"}</span>
            )}
            <div style={{ flex: "1 1 220px", fontSize: 12, lineHeight: 1.65 }}>
              <div>1. 手机 / iPad 相机扫码或用系统浏览器打开，即可自动绑定同步中心；</div>
              <div>2. 二维码在当前浏览器本地生成，不会上传至任何第三方服务，用完建议点击“隐藏”；</div>
              <div>
                3. <strong>iPhone / iPad Safari 建议</strong>：打开后点击底部“分享 → 添加到主屏幕”，可避免 Safari 7 天未访问自动清理本地存储。
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
