import { extract, type Summary } from "../../bridge/read.js";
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
  const [summary, S] = useState<Summary>(),
    [paste, P] = useState("");
  const validDate = (s: string) =>
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s;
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
    if (busy || pending.length || summary) return;
    let active = true;
    const receive = (e: MessageEvent) => {
      if (
        e.origin !== location.origin ||
        e.source !== window ||
        e.data?.type !== "RADAR_REPORT_V4" ||
        typeof e.data.id !== "string"
      )
        return;
      const { rows, id, summary: report } = e.data;
      if (
        report?.kind === "reads" &&
        Number.isSafeInteger(report.reads) &&
        report.reads >= 0 &&
        typeof report.from === "string" &&
        typeof report.to === "string" &&
        validDate(report.from) &&
        validDate(report.to) &&
        report.from <= report.to
      ) {
        S({
          kind: "reads",
          reads: report.reads,
          from: report.from,
          to: report.to,
        });
        onOpen();
        N("");
        window.postMessage({ ack: id }, location.origin);
        return;
      }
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
  }, [busy, pending, watch, folder, batches, summary]);

  if (!open)
    return pending.length || summary ? (
      <button onClick={onOpen}>
        发现 {pending.length + Number(!!summary)} 份新报表 · 前往预览
      </button>
    ) : null;
  return (
    <section>
      <h2>微信报表接入</h2>
      <details open>
        <summary>直接粘贴微信数据 · 无需安装插件</summary>
        <p>
          从「财务管理 → 收入数据」复制带表头的当前页明细，或从「内容分析 →
          流量分析」选择阅读、全部渠道，复制含“阅读总人数”的文字。粘贴仅在本机解析。
        </p>
        <textarea
          aria-label="微信报表粘贴区"
          rows={3}
          maxLength={250000}
          style={{ width: "100%", borderRadius: 8, padding: 10 }}
          value={paste}
          onChange={(e) => P(e.target.value)}
          placeholder="在此粘贴表格或阅读总人数，再点识别预览"
        />
        <button
          disabled={!!summary || !!pending.length || busy || !paste.trim()}
          onClick={() => {
            const data = extract(paste);
            if (!data) {
              N(
                "未识别。收入表请连同日期、总收入和五个广告位一起复制，趋势页请复制含阅读总人数的文字。",
              );
              return;
            }
            P("");
            N("");
            if (Array.isArray(data)) {
              void inspect([
                new File(
                  [
                    data
                      .map((r) => r.map((c) => '"' + c + '"').join(","))
                      .join("\n"),
                  ],
                  "微信粘贴报表.csv",
                ),
              ]);
            } else S(data);
          }}
        >
          识别预览
        </button>
      </details>
      <details open>
        <summary>Edge / Chrome 助手 1.1.0</summary>
        <p>
          <a
            href={import.meta.env.BASE_URL + "api/v1/RADAR-Bridge.zip?v=1.1.0"}
            download
          >
            下载 RADAR-Bridge.zip
          </a>
          ，解压覆盖原扩展目录，在扩展管理重新加载并刷新微信。打开今日工作台，在微信收入或流量页面点击助手。多页数据请逐页发送并确认。区间阅读总人数单独保存，不代替每日趋势。
        </p>
      </details>
      {summary && (
        <div className="r-review">
          <b>区间阅读总人数 · {summary.reads.toLocaleString()} 人</b>
          <p>请核对微信已选「全部」渠道和以下区间。相同区间会更新，不累加。</p>
          <input
            type="date"
            aria-label="统计开始日期"
            value={summary.from}
            onChange={(e) => S({ ...summary, from: e.target.value })}
          />{" "}
          至{" "}
          <input
            type="date"
            aria-label="统计结束日期"
            value={summary.to}
            onChange={(e) => S({ ...summary, to: e.target.value })}
          />
          <button
            disabled={
              !validDate(summary.from) ||
              !validDate(summary.to) ||
              summary.from > summary.to
            }
            onClick={async () => {
              await save(
                (a) => ({
                  ...a,
                  wxTotals: [
                    summary,
                    ...(a.wxTotals ?? []).filter(
                      (x) => x.from !== summary.from || x.to !== summary.to,
                    ),
                  ],
                }),
                "已保存区间阅读人数",
              );
              S(undefined);
            }}
          >
            确认保存区间
          </button>
          <button onClick={() => S(undefined)}>取消</button>
        </div>
      )}
      {d.wxTotals?.length ? (
        <details open>
          <summary>微信阅读人数 · 独立区间</summary>
          {d.wxTotals.map((x) => (
            <p key={x.from + x.to}>
              {x.from} 至 {x.to}　{x.reads.toLocaleString()} 人{" "}
              <button
                onClick={() => {
                  if (confirm("移除本机该区间记录？"))
                    void save((a) => ({
                      ...a,
                      wxTotals: a.wxTotals?.filter(
                        (y) => y.from !== x.from || y.to !== x.to,
                      ),
                    }));
                }}
              >
                移除
              </button>
            </p>
          ))}
        </details>
      ) : null}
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
