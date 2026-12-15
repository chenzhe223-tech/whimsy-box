import assert from "node:assert/strict";
import {
  rankEvents,
  key,
  shortlist,
  results,
  learn,
} from "../src/ops/events.ts";
import { latest } from "../src/ops/model.ts";
import fs from "node:fs";
import vm from "node:vm";
const now = Date.parse("2026-12-15T07:00:00Z");
const signal = (title, platform = "weibo") => ({
  title,
  platform,
  rank: 10,
  source_id: "hot_" + platform,
});
const a = signal("王菲发新专辑了"),
  b = signal("王菲新专辑空降", "媒体"),
  c = signal("孙燕姿广州演唱会散场发言“对不对？”", "现场");
const list = rankEvents([a, a, b, c], {}, now);
assert.equal(list.length, 2);
assert.equal(list.find((e) => e.title.includes("王菲")).sources.length, 2);
assert.equal(list.find((e) => e.title.includes("散场")).quote, "对不对？");
assert.equal(list.find((e) => e.title.includes("散场")).pool, 2);
assert(list.every((e) => !e.sampled && e.ageHours == null));
const move = (dt) =>
  rankEvents(
    [a],
    {
      [key(a)]: [
        [now / 1000 - dt, 18],
        [now / 1000, 10],
      ],
    },
    now,
  )[0];
assert.equal(move(3600).pool, 0);
assert.equal(move(60).sampled, false);
assert.equal(move(14400).sampled, false);
assert.equal(
  rankEvents([signal("12月18日正式开售")], {}, now)[0].due,
  "2026-12-18",
);
assert.equal(
  shortlist(rankEvents([signal("网传演唱会散场")], {}, now)).length,
  0,
);
const t = { story: list[0], published: now, post: "样本", taskId: "x" };
const row = {
  date: "2026-12-15",
  title: "样本",
  period: "7天",
  v: [10, null, null, 3],
};
assert.equal(results(t, { rows: [row, { ...row, id: "other" }] }).length, 1);
assert.deepEqual(learn([t], { rows: [row] }), {});
assert.equal(latest([row, { ...row, period: "72小时" }])[0].period, "7天");
const extract = vm.runInNewContext(
  fs
    .readFileSync(new URL("../bridge/read.js", import.meta.url), "utf8")
    .replace("export function", "function") + "\nextract",
  {
    document: {
      querySelectorAll: () => [
        {
          querySelectorAll: () =>
            [
              [
                "时间",
                "拉取量",
                "曝光量",
                "曝光率",
                "点击量",
                "点击率",
                "eCPM（元）",
                "收入（元）",
                "备注",
              ],
              [
                "2026-12-14",
                "100",
                "90",
                "90%",
                "1",
                "1%",
                "10",
                "0.9",
                "不应读取",
              ],
            ].map((r) => ({
              getClientRects: () => [1],
              querySelectorAll: () =>
                r.map((innerText) => ({
                  innerText,
                  getClientRects: () => [1],
                })),
            })),
        },
      ],
    },
    location: { origin: "https://mp.weixin.qq.com" },
  },
);
assert.equal(extract()[1].length, 8);
console.log("RADAR 4 event, attribution and visible table tests passed");
assert.equal(
  rankEvents([signal("演唱会电影登顶票房")], {}, now)[0].lens,
  "银幕与现场",
);
assert.equal(rankEvents([signal("普通日常消息")], {}, now)[0].pool, 4);
assert.equal(
  rankEvents([signal("秘书长告别演说")], {}, now)[0].lens,
  "事件脉络",
);
