import { extract } from "./read.js";
const $ = (id) => document.getElementById(id);
const info = $("info"),
  send = $("send"),
  target = $("target"),
  status = $("status");
const radar = "https://chenzhe223-tech.github.io/whimsy-box/";
async function deliver(report) {
  if (
    location.origin !== "https://chenzhe223-tech.github.io" ||
    !["/whimsy-box/", "/whimsy-box/index.html"].includes(location.pathname) ||
    !document.querySelector(".ops")
  )
    return false;
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const finish = (ok) => {
      window.removeEventListener("message", ack);
      clearTimeout(timer);
      resolve(ok);
    };
    const ack = (e) => {
      if (
        e.source === window &&
        e.origin === location.origin &&
        e.data?.ack === id
      )
        finish(true);
    };
    const timer = setTimeout(() => finish(false), 3500);
    window.addEventListener("message", ack);
    window.postMessage(
      {
        type: "RADAR_REPORT_V4",
        id,
        ...(Array.isArray(report) ? { rows: report } : { summary: report }),
      },
      location.origin,
    );
  });
}
async function main() {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (tab?.id == null)
    throw Error("未找到当前标签页，请从公众号页面的工具栏打开助手。");
  if (tab.url && new URL(tab.url).origin !== "https://mp.weixin.qq.com")
    throw Error(
      "当前标签不是公众号后台。请切到 mp.weixin.qq.com 的收入数据或内容分析页，再点助手。",
    );
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: extract,
    });
  } catch {
    try {
      results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extract,
      });
    } catch {
      throw Error(
        "没有当前页读取权限。请在扩展管理中允许访问 mp.weixin.qq.com，刷新公众号后重试。也可以在 RADAR 粘贴报表。",
      );
    }
  }
  const found = results.map((x) => x.result).filter(Boolean);
  const report = found.find(Array.isArray) || found[0];
  if (!report)
    throw Error(
      "没有识别到报表。请等数据加载后再试，或在 RADAR 的「连接微信报表」粘贴含表头的明细或阅读总人数。",
    );
  if (Array.isArray(report))
    info.textContent =
      "当前页 " +
      (report.length - 1) +
      " 行\n" +
      report.map((r) => r.join(" · ")).join("\n");
  else {
    info.textContent =
      "区间阅读总人数　" +
      report.reads.toLocaleString() +
      " 人\n请确认已选择「阅读」和「全部」渠道。";
    $("dates").hidden = false;
    $("start").value = report.from;
    $("end").value = report.to;
  }
  const tabs = (await chrome.tabs.query({ url: radar + "*" }))
    .filter((t) =>
      ["/whimsy-box/", "/whimsy-box/index.html"].includes(
        new URL(t.url).pathname,
      ),
    )
    .sort(
      (a, b) =>
        Number(b.windowId === tab.windowId) -
          Number(a.windowId === tab.windowId) || a.index - b.index,
    );
  if (!tabs.length) {
    status.textContent =
      "请在同一浏览器打开 RADAR 今日工作台，再回公众号点助手。";
    return;
  }
  if (tabs.length > 1) {
    target.hidden = false;
    for (const t of tabs)
      target.add(
        new Option(
          (t.windowId === tab.windowId ? "当前窗口" : "窗口 " + t.windowId) +
            " · 第 " +
            (t.index + 1) +
            " 个标签",
          t.id,
        ),
      );
  }
  send.disabled = false;
  send.onclick = async () => {
    if (!Array.isArray(report)) {
      report.from = $("start").value;
      report.to = $("end").value;
      if (!report.from || !report.to || report.from > report.to) {
        status.textContent = "请填入有效的起止日期";
        return;
      }
    }
    send.disabled = true;
    status.textContent = "正在等待工作台响应…";
    try {
      const result = await chrome.scripting.executeScript({
        target: { tabId: target.hidden ? tabs[0].id : Number(target.value) },
        args: [report],
        func: deliver,
      });
      if (!result[0]?.result) throw Error();
      status.textContent = "已送达，请到 RADAR 核对预览并确认保存。";
    } catch {
      status.textContent =
        "工作台未确认接收。请刷新所选 RADAR，停留在今日工作台，先处理已有预览再发送。";
      send.disabled = false;
    }
  };
}
$("retry").onclick = () => location.reload();
main().catch((err) => {
  info.textContent = err.message || "无法读取当前页";
  send.disabled = true;
});
