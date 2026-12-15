import assert from "node:assert/strict";
import { extract } from "../bridge/read.js";
import fs from "node:fs";
import vm from "node:vm";
const columns =
  "日期 总收入（元） 留言区广告（元） 贴图底部推荐流广告（元） 底部广告（元） 常看列表广告（元） 文中广告（元）";
const cells = "2026-01-01 2.00 0.00 1.00 0.25 0.00 0.75";
const sample = columns + "\n" + cells;
assert.equal(extract(sample).length, 2);
assert.equal(extract(sample.replaceAll(" ", "\n"))[1][3], "1.00");
assert.equal(extract(sample.replaceAll(" ", "\t"))[1][1], "2.00");
assert.equal(extract(sample.replace("0.25", "--")), null);
assert.equal(extract("昨日收入 8.9 近7日 20.00"), null);
const traffic = extract(
  "流量分析 2026-01-01 至 2026-01-07 数据趋势 阅读总人数：1,234人 流量来源 阅读总人数：1,234人",
);
assert.deepEqual(traffic, {
  kind: "reads",
  reads: 1234,
  from: "2026-01-01",
  to: "2026-01-07",
});
const script = fs
  .readFileSync(new URL("../bridge/popup.js", import.meta.url), "utf8")
  .replace(/^import .*$/m, "");
async function simulate(tab, report) {
  const controls = {},
    calls = [];
  const document = {
    getElementById: (id) =>
      (controls[id] ??= {
        hidden: true,
        disabled: true,
        add(x) {
          this.value = x.value;
        },
      }),
  };
  const targets = [3, 4].map((id) => ({
    url: "https://chenzhe223-tech.github.io/whimsy-box/",
    id,
    index: id,
    windowId: id,
  }));
  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        assert.equal(msg.type, "preview");
        assert.equal(msg.report, report);
        calls.push("preview");
        return { ok: true };
      },
    },
    tabs: { query: async (o) => (o.active ? [tab] : targets) },
    scripting: {
      executeScript: async (o) => {
        calls.push(o.target.tabId);
        return o.target.allFrames
          ? [{ result: null }, { result: report }]
          : [{ result: true }];
      },
    },
  };
  vm.runInNewContext(script, {
    document,
    chrome,
    extract,
    URL,
    setTimeout,
    clearTimeout,
    Option: class {
      constructor(_, value) {
        this.value = value;
      }
    },
  });
  await new Promise((r) => setImmediate(r));
  return { controls, calls };
}
for (const report of [extract(sample), traffic]) {
  const { controls, calls } = await simulate({ id: 1 }, report);
  assert.equal(controls.send.disabled, false);
  assert.deepEqual(calls, [1]);

  await controls.send.onclick();
  assert.deepEqual(calls, [1, "preview"]);
  assert.match(controls.status.textContent, /确认保存/);
}
assert.deepEqual(
  (await simulate({ id: 1, url: "https://example.org/" })).calls,
  [],
);
console.log(
  "Bridge 1.2 extraction, no URL metadata, nested result, dedicated preview and origin guard passed",
);

const ranked = extract(
  "流量分析 2026-01-01 至 2026-01-07 数据趋势 阅读总人数：1,234人 流量来源 内容标题 阅读人数 阅读人数占比\n样本 A\n发表时间：2026/01/03\t123\t9.97%\t详情\n样本 B\n发表时间：2025/12/30\t80\t6.48%",
);
assert.equal(ranked.works.length, 2);
assert.equal(ranked.works[1].date, "2025-12-30");
assert.equal(ranked.works[0].share, 9.97);
let receive;
let stored,
  attempts = 0;
const ctx = {
  crypto,
  Date,
  setTimeout,
  chrome: {
    runtime: {
      id: "ext",
      getURL: (x) => "chrome-extension://ext/" + x,
      onMessage: { addListener: (fn) => (receive = fn) },
    },
    tabs: {
      create: async ({ url, active }) => {
        assert.equal(active, true);
        assert.equal(url.includes("1234"), false);
        ctx.location = { href: url };
        return { id: 7 };
      },
    },
    scripting: {
      executeScript: async (o) => {
        assert.equal(o.target.tabId, 7);
        return [{ result: o.func(...o.args) }];
      },
    },
  },
  document: {
    getElementById: () =>
      ++attempts === 1
        ? null
        : {
            dataset: {},
            dispatchEvent() {
              stored = JSON.parse(this.value);
              this.dataset.received = "yes";
            },
          },
  },
  Event,
};
vm.runInNewContext(
  fs.readFileSync(new URL("../bridge/worker.js", import.meta.url), "utf8"),
  ctx,
);
assert.equal(
  receive({ type: "preview", report: ranked }, { id: "other" }, () => {}),
  undefined,
);
const response = await new Promise((resolve) =>
  receive(
    { type: "preview", report: ranked },
    { id: "ext", url: "chrome-extension://ext/popup.html" },
    resolve,
  ),
);
assert.ok(response.ok);
assert.deepEqual(stored, ranked);
console.log("Worker delayed mount, target and receipt passed");
