import { useEffect, useState } from "react";
import { createStore, get, set, del } from "idb-keyval";
import { fmt, type Data } from "./model";
import { parseFile, slots, stats, type Batch } from "./reports";
import type { Save } from "./Ledger";
const storage = createStore("meridian-connect", "files");
type Dir = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission: () => Promise<string>;
  requestPermission: () => Promise<string>;
};
const picker = (window as Window & { showDirectoryPicker?: () => Promise<Dir> })
  .showDirectoryPicker;
export function Connect({
  d,
  save,
  open,
  onOpen,
}: {
  d: Data;
  save: Save;
  open: boolean;
  onOpen: () => void;
}) {
  const [pending, B] = useState<Batch[]>([]),
    [msg, N] = useState(""),
    [busy, L] = useState(false),
    [folder, F] = useState<Dir>();
  const batches = d.batches ?? [];
  const [auto, Auto] = useState(
    () => localStorage.getItem("radarAuto") === "1",
  );
  async function inspect(files: File[], valid = () => true, fromDir = false) {
    L(true);
    const found: Batch[] = [],
      notes: string[] = [];
    const seen = new Set(batches.map((b) => b.hash));
    for (const file of files.sort((a, b) => a.lastModified - b.lastModified)) {
      try {
        const b = await parseFile(file);
        if (seen.has(b.hash)) notes.push(file.name + " · 已跳过重复");
        else {
          seen.add(b.hash);
          found.push(b);
        }
      } catch (e) {
        notes.push(file.name + " · " + String(e));
      }
    }
    if (valid()) {
      L(false);
      if (
        fromDir &&
        auto &&
        found.length &&
        found.every((b) => !b.ads.length && !b.warning)
      ) {
        const dates = new Set([
          ...batches.flatMap((b) => b.dates.map((x) => b.kind + x.date)),
          ...d.daily
            .filter((x) => x.account === "公众号")
            .map((x) => "收入汇总" + x.date),
        ]);
        const conflict = found.some((b) =>
          b.dates.some((x) => {
            const k = b.kind + x.date;
            if (dates.has(k)) return true;
            dates.add(k);
            return false;
          }),
        );
        if (!conflict) {
          await save(
            (a) => {
              if (
                (a.batches ?? []).length !== batches.length ||
                a.daily.length !== d.daily.length
              )
                throw Error("数据已变动");
              return { ...a, batches: [...(a.batches ?? []), ...found] };
            },
            "已自动导入无冲突报表 " + found.length + " 份",
          );
          return;
        }
      }
      B(found);
      N(
        notes.join(" / ") ||
          (found.length ? "已解析，确认后写入" : "未发现新报表"),
      );
    }
  }
  async function scan(dir: Dir, manual: boolean, valid = () => true) {
    try {
      if (
        (await dir.queryPermission()) !== "granted" &&
        (!manual || (await dir.requestPermission()) !== "granted")
      ) {
        N("请点击重新扫描以恢复只读授权");
        return;
      }
      const files: File[] = [];
      for await (const f of dir.values())
        if (
          f.kind === "file" &&
          /^(每日收入明细|收入明细|tendency_).*\.(xls[x]?|csv)$/i.test(f.name)
        )
          files.push(await f.getFile());
      if (valid()) await inspect(files, valid, !manual);
    } catch {
      N("文件夹读取失败，请重新授权或拖入文件");
    }
  }
  useEffect(() => {
    let active = true;
    get<Dir>("dir", storage)
      .then((dir) => {
        if (active && dir) {
          F(dir);
          void scan(dir, false, () => active);
        }
      })
      .catch(() => N("当前浏览器请使用文件导入"));
    return () => {
      active = false;
    };
  }, []);
  const [watch, W] = useState(() => localStorage.getItem("radarWatch") === "1");
  useEffect(() => {
    if (busy || pending.length) return;
    let active = true;
    const receive = (e: MessageEvent) => {
      if (
        e.origin !== location.origin ||
        e.source !== window ||
        e.data?.type !== "RADAR_REPORT_V4" ||
        typeof e.data.id !== "string"
      )
        return;
      const { rows, id } = e.data;
      if (
        !Array.isArray(rows) ||
        rows.length < 2 ||
        rows.length > 367 ||
        rows.some(
          (r) =>
            !Array.isArray(r) ||
            r.length > 8 ||
            r.some(
              (x) =>
                typeof x !== "string" || x.length > 60 || /["\n\r]/.test(x),
            ),
        )
      )
        return;
      const csv = rows
        .map((r) => r.map((x: string) => '"' + x + '"').join(","))
        .join("\n");
      window.postMessage({ ack: id }, location.origin);
      onOpen();
      void inspect([new File([csv], "微信可见报表.csv")]);
    };
    window.addEventListener("message", receive);
    const timer =
      watch && folder
        ? window.setInterval(() => {
            if (document.visibilityState === "visible")
              if (active) void scan(folder, false);
          }, 300000)
        : undefined;
    return () => {
      active = false;
      window.removeEventListener("message", receive);
      clearInterval(timer);
    };
  }, [busy, pending, watch, folder, batches]);

  if (!open)
    return pending.length ? (
      <button onClick={onOpen}>
        发现 {pending.length} 份新报表 · 前往预览
      </button>
    ) : null;
  return (
    <section>
      <h2>微信报表接入</h2>
      <details open>
        <summary>免下载报表 · Edge / Chrome 助手</summary>
        <p>
          <a
            href={import.meta.env.BASE_URL + "api/v1/RADAR-Bridge.zip"}
            download
          >
            下载 RADAR-Bridge.zip
          </a>
          ，解压后在扩展管理打开开发者模式，加载已解压的扩展。保持一个 RADAR
          工作台打开，在公众号收入汇总或广告明细表点击助手，核对后发送。仅支持匹配列名的可见表格，趋势表仍需原始文件。
        </p>
      </details>
      <p>
        仅本机解析 ·
        收入汇总按日期覆盖公众号手工日收入，明细只用于曝光分析。重复文件跳过，跨报表同日同指标以最后导入为准。
      </p>
      <div
        className="r-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) void inspect(Array.from(e.dataTransfer.files));
        }}
      >
        <b>{busy ? "正在校验…" : "拖入微信原始 CSV、XLS、XLSX"}</b>
        <input
          aria-label="原始报表"
          type="file"
          accept=".csv,.xls,.xlsx"
          multiple
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void inspect(files);
          }}
        />
      </div>
      <div className="orow">
        {picker ? (
          <button
            disabled={busy}
            onClick={async () => {
              try {
                const dir = await windowPicker();
                await set("dir", dir, storage);
                Auto(false);
                localStorage.removeItem("radarAuto");
                F(dir);
                await scan(dir, true);
              } catch {
                N("未连接文件夹，可继续手动导入");
              }
            }}
          >
            授权专用文件夹
          </button>
        ) : (
          <small>当前浏览器不支持目录授权，可批量选择文件。</small>
        )}
        {folder && (
          <>
            <span>{folder.name}</span>
            <label>
              <input
                type="checkbox"
                checked={watch}
                onChange={(e) => {
                  W(e.target.checked);
                  localStorage.setItem(
                    "radarWatch",
                    e.target.checked ? "1" : "0",
                  );
                }}
              />
              工作台可见时每 5 分钟扫描新文件
            </label>
            <label>
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => {
                  Auto(e.target.checked);
                  localStorage.setItem(
                    "radarAuto",
                    e.target.checked ? "1" : "0",
                  );
                }}
              />
              自动导入无冲突的收入汇总与内容趋势
            </label>
            <button disabled={busy} onClick={() => scan(folder, true)}>
              重新扫描
            </button>
            <button
              disabled={busy}
              onClick={async () => {
                await del("dir", storage);
                Auto(false);
                localStorage.removeItem("radarAuto");
                F(undefined);
                B([]);
                N("已断开目录");
              }}
            >
              断开目录
            </button>
          </>
        )}
      </div>
      <p>
        授权后打开工作台时扫描目录第一层的「收入明细」「每日收入明细」「tendency_」文件，默认预览，重叠日期和广告明细始终需要确认。加密备份不包含目录权限。
      </p>
      <p role="status">{msg}</p>
      {pending.map((b, i) => {
        const s = stats(b.dates);
        return (
          <div className="r-review" key={b.hash}>
            <b>
              {b.kind} · {b.name}
            </b>
            <p>
              {b.span} · {b.dates.length || b.ads.length} 天{" "}
              {s.income != null ? " · ¥" + fmt(s.income) : ""}
              {s.reads != null
                ? " · 阅读人数合计 " +
                  fmt(s.reads) +
                  " · 发表 " +
                  s.posts +
                  " 篇 · 榜单条目 " +
                  b.works.length
                : ""}
            </p>
            {b.ads.length > 0 && (
              <select
                aria-label="明细广告位"
                value={b.slot}
                onChange={(e) =>
                  B(
                    pending.map((x, j) =>
                      j === i ? { ...x, slot: e.target.value } : x,
                    ),
                  )
                }
              >
                {["未标明", ...slots].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )}
            <small>{b.warning}</small>{" "}
            <button onClick={() => B(pending.filter((x) => x !== b))}>
              移除
            </button>
          </div>
        );
      })}
      {!!pending.length && (
        <button
          className="primary"
          onClick={async () => {
            await save((a) => {
              const old = a.batches ?? [];
              return {
                ...a,
                batches: [
                  ...old,
                  ...pending.filter((b) => !old.some((x) => x.hash === b.hash)),
                ],
              };
            }, "已导入微信报表");
            B([]);
            N("");
          }}
        >
          确认导入 {pending.length} 份报表
        </button>
      )}
      {batches.length > 0 && (
        <details>
          <summary>历史与撤销 · {batches.length} 份</summary>
          {[...batches].reverse().map((b) => (
            <p key={b.hash}>
              {b.name} · {b.span}{" "}
              <button
                onClick={() =>
                  confirm("撤销这份报表？同日期将恢复此前数据。") &&
                  save((a) => ({
                    ...a,
                    batches: a.batches?.filter((x) => x.hash !== b.hash),
                  }))
                }
              >
                撤销导入
              </button>
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
function windowPicker() {
  return picker!.call(window);
}
