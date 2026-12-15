import assert from "node:assert/strict";
import { pastedReport } from "../src/ops/paste.ts";
import { parseReport, stats, slots } from "../src/ops/reports.ts";
const header = ["日期", "总收入（元）", ...slots.map((s) => s + "（元）")];
const data = [
  ["2026-01-03", "2.09", "0.01", "1.24", "0.14", "0", "0.70"],
  ["2026-01-02", "0", "0", "0", "0", "0", "0"],
];
const report = (text) => parseReport(pastedReport(text), "test.csv", "sample");
for (const sep of ["\t", " ", ",", "\n"]) {
  for (const rows of [[header, ...data], data]) {
    const b = report(rows.map((row) => row.join(sep)).join("\r\n"));
    assert.equal(stats(b.dates).income, 2.09);
    assert.equal(b.dates.length, 2);
  }
}
const daily = report("日期\t总收入（元）\n2026年1月1日\t￥ 3.50");
assert.equal(daily.dates[0].income, 3.5);
assert.equal(daily.dates[0].parts, undefined);
assert.throws(() => report("昨日收入 0.90 累计收入 8.40"));
assert.throws(() =>
  report(header.join("\t") + "\n" + data[0].join("\t") + "\n2026-01-02\t0.50"),
);
assert.throws(() =>
  report([header, data[0], data[0]].map((r) => r.join("\t")).join("\n")),
);
assert.equal(pastedReport("流量分析\n阅读总人数：1,200人").reads, 1200);
console.log(
  "Income paste formats, incomplete rows, duplicate dates and readership tests passed",
);
