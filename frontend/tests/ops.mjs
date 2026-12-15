import assert from "node:assert/strict";
import {
  parseRows,
  parseCSV,
  rate,
  rank,
  latest,
  merge,
  weights,
} from "../src/ops/model.ts";
const input =
  '发布日期,标题,类型,周期,阅读量,广告收入,广告曝光\n2025-08-03,"AI,工具",公众号文章,7天,"1,000",8,500\n2025-08-03,"AI,工具",公众号文章,30天,2000,20,800';
const a = parseRows(parseCSV(input));
assert.equal(a[0].title, "AI,工具");
assert.equal(rate(latest(a)), 10);
assert.equal(rate(latest(a), 1, 2), 25);
assert.equal(rate(a, 3), null);
assert.equal(merge(a, a).length, 2);
assert.throws(() =>
  parseRows(parseCSV(input.replace("2025-08-03", "2025-02-31"))),
);
assert.throws(() => parseRows(parseCSV(input.replace(",8,", ",-1,"))));
assert.throws(() => parseCSV('"bad'));
assert.equal(rate([{ ...a[0], v: [0, 2] }]), null);
assert.equal(rate([{ ...a[0], v: [10, 0] }]), 0);
const score = (n, type = "公众号文章") =>
  rank(
    "AI工具",
    [60, 68, 85, 77],
    "AI 效率",
    type,
    Array(n).fill(a[0]),
    weights,
    [],
  );
assert.equal(score(4).dimensions[1], null);
assert.equal(score(5).dimensions[1], 50);
assert.equal(score(5, "公众号贴图").dimensions[1], null);
console.log("RADAR: 13 assertions passed");
