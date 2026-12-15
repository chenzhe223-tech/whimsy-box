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
  assert.equal(controls.target.hidden, false);
  assert.deepEqual(calls, [1]);
  controls.target.value = "3";
  await controls.send.onclick();
  assert.deepEqual(calls, [1, 3]);
  assert.match(controls.status.textContent, /已送达/);
}
assert.deepEqual(
  (await simulate({ id: 1, url: "https://example.org/" })).calls,
  [],
);
console.log(
  "Bridge 1.1 extraction, no URL metadata, nested result, multiple RADAR targets and origin guard passed",
);
