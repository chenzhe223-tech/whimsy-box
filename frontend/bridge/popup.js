function extract() {
  if (location.origin !== "https://mp.weixin.qq.com") return null;
  const groups = [
    [
      "日期",
      "总收入（元）",
      "留言区广告（元）",
      "贴图底部推荐流广告（元）",
      "底部广告（元）",
      "常看列表广告（元）",
      "文中广告（元）",
    ],
    [
      "时间",
      "拉取量",
      "曝光量",
      "曝光率",
      "点击量",
      "点击率",
      "eCPM（元）",
      "收入（元）",
    ],
  ];
  for (const table of document.querySelectorAll(
    "table,[role=table],[role=grid]",
  )) {
    const rows = [...table.querySelectorAll("tr,[role=row]")]
      .filter((r) => r.getClientRects().length)
      .map((r) =>
        [...r.querySelectorAll("th,td,[role=cell],[role=columnheader]")]
          .filter((c) => c.getClientRects().length)
          .map((c) =>
            c.innerText
              .trim()
              .replace(/\s/g, "")
              .replace(/\(元\)/g, "（元）"),
          ),
      );
    for (const cols of groups) {
      const idx = rows.findIndex((row) => cols.every((k) => row.includes(k)));
      if (idx < 0) continue;
      const body = rows
        .slice(idx + 1)
        .map((r) => cols.map((k) => r[rows[idx].indexOf(k)] || ""))
        .filter((r) => /^\d{4}[-/.]\d{2}[-/.]\d{2}$/.test(r[0]));
      if (
        body.length &&
        body.length <= 366 &&
        body.every((r) =>
          r.slice(1).every((x) => /^[¥￥]?[\d,]+(\.\d+)?%?$/.test(x)),
        )
      )
        return [cols, ...body];
    }
  }
  return null;
}
const info = document.querySelector("#info"),
  send = document.querySelector("#send");
async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith("https://mp.weixin.qq.com/"))
    throw Error("请在已登录的公众号后台打开收入汇总或广告明细表。");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: extract,
  });
  if (!result)
    throw Error(
      "未找到列名完整的收入汇总或广告明细，未发送。可使用原始报表文件夹。",
    );
  info.textContent =
    result.length - 1 + " 行\n" + result.map((r) => r.join(" · ")).join("\n");
  send.disabled = false;
  send.onclick = async () => {
    send.disabled = true;
    try {
      const tabs = await chrome.tabs.query({
        url: "https://chenzhe223-tech.github.io/whimsy-box/*",
        currentWindow: true,
      });
      if (tabs.length !== 1) throw Error();
      const [{ result: ok }] = await chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        args: [result],
        func: async (rows) => {
          if (
            location.origin !== "https://chenzhe223-tech.github.io" ||
            location.pathname != "/whimsy-box/" ||
            !document.querySelector(".ops")
          )
            return false;
          return new Promise((resolve) => {
            const id = crypto.randomUUID();
            function ack(e) {
              if (
                e.source === window &&
                e.origin === location.origin &&
                e.data?.ack === id
              ) {
                window.removeEventListener("message", ack);
                resolve(true);
              }
            }
            window.addEventListener("message", ack);
            window.postMessage(
              { type: "RADAR_REPORT_V4", id, rows },
              location.origin,
            );
            setTimeout(() => {
              window.removeEventListener("message", ack);
              resolve(false);
            }, 3000);
          });
        },
      });
      if (!ok) throw Error();
      info.textContent = "工作台已接收。请切换到 RADAR 检查预览并确认入账。";
    } catch {
      info.textContent =
        "请在同一窗口打开且仅打开一个 RADAR 今日工作台，检查是否已有待导入数据，再试。";
      send.disabled = false;
    }
  };
}
main().catch((e) => (info.textContent = String(e)));
