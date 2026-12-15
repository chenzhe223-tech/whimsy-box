// Also serialized by chrome.scripting. Keep self-contained and return only recognized fields.
export function extract(paste) {
  const pasted = typeof paste === "string";
  if (!pasted && location.origin !== "https://mp.weixin.qq.com") return null;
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
  const clean = (x) =>
    x.replace(/\s|[\u200b-\u200d\ufeff]/g, "").replace(/\(元\)/g, "（元）");
  const label = (x) =>
    clean(x)
      .replace(/（元）|[↑↓↕]/g, "")
      .replace(/^日期$/, "时间");
  const date = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/;
  const fmt = (x) =>
    x
      .split(/[-/.]/)
      .map((v) => v.padStart(2, "0"))
      .join("-");
  const num = /^[¥￥]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?%?$/;
  function parse(rows) {
    for (const cols of groups) {
      const i = rows.findIndex((r) =>
        cols.every((c) => r.map(label).includes(label(c))),
      );
      if (i < 0) continue;
      const indices = cols.map((c) => rows[i].map(label).indexOf(label(c)));
      const body = rows
        .slice(i + 1)
        .map((r) => indices.map((j) => clean(r[j] || "")))
        .filter((r) => date.test(r[0]));
      if (
        body.length &&
        body.length <= 366 &&
        body.every((r) =>
          r
            .slice(1)
            .every(
              (x, j) =>
                num.test(x) && (!x.endsWith("%") || cols[j + 1].endsWith("率")),
            ),
        )
      )
        return [cols, ...body.map(([d, ...rest]) => [fmt(d), ...rest])];
    }
  }
  const visible = (x) =>
    x.getClientRects().length &&
    (!x.checkVisibility ||
      x.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  if (!pasted) {
    const collected = [];
    for (const table of document.querySelectorAll(
      "table,[role=table],[role=grid]",
    )) {
      const rows = [...table.querySelectorAll("tr,[role=row]")]
        .filter(visible)
        .map((r) =>
          [
            ...r.querySelectorAll(
              "th,td,[role=cell],[role=columnheader],[role=gridcell]",
            ),
          ]
            .filter(visible)
            .map((c) => c.innerText.trim()),
        );
      const parsed = parse(rows);
      if (parsed) return parsed;
      collected.push(...rows);
    }
    const merged = parse(collected);
    if (merged) return merged;
  }
  const text = (pasted ? paste : document.body?.innerText || "").slice(
    0,
    250000,
  );
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const tabular = parse(lines.map((x) => x.split(/\t+/)));
  if (tabular) return tabular;
  // WeChat sometimes renders column labels and cells in separate DIV blocks.
  const tokens = text
    .replace(/\s*([（(]元[）)])/g, "$1")
    .split(/\s+/)
    .filter(Boolean);
  for (const cols of groups) {
    const start = tokens.findIndex(
      (x, i) =>
        label(x) === label(cols[0]) &&
        cols.every((c, j) => label(tokens[i + j] || "") === label(c)),
    );
    if (start < 0) continue;
    const rows = [cols];
    for (
      let j = start + cols.length;
      j < tokens.length && date.test(tokens[j]);
      j += cols.length
    )
      rows.push(tokens.slice(j, j + cols.length));
    const parsed = parse(rows);
    if (parsed) return parsed;
  }
  const part = text.slice(Math.max(0, text.lastIndexOf("流量分析")));
  const reads = part.match(/阅读总人数\s*[：:]\s*([\d,]+)\s*人/);
  if (reads) {
    const dates = (
      part
        .split(/数据趋势|阅读总人数/)[0]
        .match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g) || []
    ).map(fmt);
    if (!pasted && dates.length < 2) {
      for (const node of document.querySelectorAll(
        "input[readonly],input[type=date]",
      )) {
        if (visible(node) && date.test(node.value)) dates.push(fmt(node.value));
      }
    }
    const works = [];
    const body = part.split(/内容标题\s*阅读人数\s*阅读人数占比/)[1] || "";
    const pattern =
      /(?:^|[\r\n\t])\s*([^\r\n\t]{1,200}?)\s*发表时间\s*[：:]?\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})(?:\s+\d\d?:\d\d(?::\d\d)?)?\s+([\d,]+)\s+(\d+(?:\.\d+)?)\s*%/g;
    for (const m of body.matchAll(pattern)) {
      const title = m[1].trim(),
        dt = fmt(m[2]),
        count = Number(m[3].replace(/,/g, "")),
        share = Number(m[4]);
      if (
        title &&
        Number.isSafeInteger(count) &&
        share <= 100 &&
        works.length < 200 &&
        !works.some((w) => w.date === dt && w.title === title)
      )
        works.push({ date: dt, title, reads: count, share });
    }
    const n = Number(reads[1].replace(/,/g, ""));
    if (Number.isSafeInteger(n))
      return {
        kind: "reads",
        ...(works.length ? { works } : {}),
        reads: n,
        from: dates.at(-2) || "",
        to: dates.at(-1) || "",
      };
  }
  return null;
}
