// No report is stored in the extension or a URL. Only the newly created tab is targeted.
async function openPreview(payload) {
  const url =
    "https://chenzhe223-tech.github.io/whimsy-box/?wxpreview=1.2#" +
    crypto.randomUUID();
  const tab = await chrome.tabs.create({ url, active: true });
  const until = Date.now() + 23000;
  while (Date.now() < until) {
    try {
      const [state] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (url) =>
          location.href === url &&
          !!document.getElementById("wx-report-receiver"),
        args: [url],
      });
      if (state?.result) {
        const [ack] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (url, report) => {
            if (location.href !== url) return false;
            const el = document.getElementById("wx-report-receiver");
            if (!el) return false;
            el.value = JSON.stringify(report);
            el.dispatchEvent(new Event("radar-import"));
            el.value = "";
            return el.dataset.received === "yes";
          },
          args: [url, payload],
        });
        return !!ack?.result;
      }
    } catch {
      /* the new tab can briefly be about:blank */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.url !== chrome.runtime.getURL("popup.html") ||
    msg?.type !== "preview" ||
    !msg.report
  )
    return;
  openPreview(msg.report)
    .then((ok) => respond({ ok }))
    .catch(() => respond({ ok: false }));
  return true;
});
