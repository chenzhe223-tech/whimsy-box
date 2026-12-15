import { extract } from "./read.js";
const $ = (id) => document.getElementById(id);
const info = $("info"),
  send = $("send"),
  status = $("status");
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
      " 人\n当前页作品 " +
      (report.works?.length || 0) +
      " 篇\n请确认已选择「阅读」和「全部」渠道。";
    $("dates").hidden = false;
    $("start").value = report.from;
    $("end").value = report.to;
  }

  function check() {
    if (Array.isArray(report)) return true;
    report.from = $("start").value;
    report.to = $("end").value;
    if (report.from && report.to && report.from <= report.to) return true;
    status.textContent = "请填入有效的起止日期";
    return false;
  }
  send.disabled = false;
  $("copy").disabled = false;
  $("copy").onclick = async () => {
    if (!check()) return;
    const text = Array.isArray(report)
      ? report.map((r) => r.join("\t")).join("\n")
      : "流量分析\n" +
        report.from +
        " 至 " +
        report.to +
        "\n阅读总人数：" +
        report.reads +
        "人\n内容标题\t阅读人数\t阅读人数占比\n" +
        (report.works || [])
          .map(
            (w) =>
              w.title +
              "\n发表时间：" +
              w.date +
              "\t" +
              w.reads +
              "\t" +
              w.share +
              "%",
          )
          .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "已复制。到 RADAR → 连接微信报表 → 粘贴并识别。";
    } catch {
      info.textContent = text;
      status.textContent = "请选中上方报表文字复制。";
    }
  };
  send.onclick = async () => {
    if (!check()) return;
    send.disabled = true;
    status.textContent = "正在打开独立预览页…";
    const timer = setTimeout(() => {
      status.textContent = "若预览未打开，请点复制报表。";
      send.disabled = false;
    }, 5000);
    try {
      const res = await chrome.runtime.sendMessage({ type: "preview", report });
      status.textContent = res?.ok
        ? "请在新页确认保存。"
        : "预览未就绪，请复制报表到 RADAR。";
    } catch {
      status.textContent = "未能打开预览，请复制报表到 RADAR。";
    } finally {
      clearTimeout(timer);
      send.disabled = false;
    }
  };
}
$("retry").onclick = () => location.reload();
main().catch((err) => {
  info.textContent = err.message || "无法识别当前页";
  send.disabled = true;
});
