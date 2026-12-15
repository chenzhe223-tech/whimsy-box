import { extract } from "../../bridge/read.js";
import { parseCSV } from "./model.ts";
import { slots } from "./reports.ts";

const header = ["日期", "总收入（元）", ...slots.map((s) => s + "（元）")];
const dayPattern = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/;
export function pastedReport(input: string) {
  if (input.length > 250000) throw Error("内容太长，请按页复制。");
  let text = input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/(\d{4})年(\d{1,2})月(\d{1,2})日/g, "$1-$2-$3")
    .replace(/[¥￥][ \t]*(?=\d)/g, "")
    .replace(/(\d)元(?=\s|$)/g, "$1")
    .trim();
  if (!text)
    throw Error("未读到文字。请复制微信网页里的表格，图片无法直接识别。");
  if (
    !text.includes("\t") &&
    /^(?:"?(?:时间|日期)"?[,，]|"?\d{4}[-/.]\d{1,2}[-/.]\d{1,2}"?[,，])/m.test(
      text,
    )
  ) {
    text = parseCSV(text.replace(/，/g, ","))
      .map((r) => r.join("\t"))
      .join("\n");
  }
  const lines = text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  const raw = lines.map((x) => x.split(/\s+/));
  const dated = raw.filter(
    (r) => dayPattern.test(r[0]) && r.length > 1 && !/^(至|~|—|-)$/.test(r[1]),
  );
  const check = (rows: string[][]) => {
    if (dated.length && dated.length !== rows.length - 1)
      throw Error(
        "部分日期未识别。请从表头复制到最后一行，检查是否存在缺列或空白金额。",
      );
    return rows;
  };
  if (
    dated.length &&
    dated.every((r) => r.length === 2) &&
    lines.some((l) => /^日期\s+总收入(?:\s*[（(]元[）)])?$/.test(l))
  ) {
    return [
      header.slice(0, 2),
      ...dated.map(([dt, n]) => [
        dt
          .split(/[-/.]/)
          .map((x) => x.padStart(2, "0"))
          .join("-"),
        n,
      ]),
    ];
  }
  const result = extract(text);
  if (Array.isArray(result)) return check(result);
  if (result) return result;
  if (!/总收入|拉取量|曝光量|阅读人数|点击率|广告位|留言区广告/.test(text)) {
    const parts = text.split(/\s+/);
    if (
      parts.length >= 7 &&
      parts.length % 7 === 0 &&
      parts.every((s, i) => i % 7 !== 0 || dayPattern.test(s))
    ) {
      const rows = extract(header.join("\t") + "\n" + text);
      if (Array.isArray(rows) && rows.length - 1 === parts.length / 7)
        return rows;
    }
  }
  if (/昨日收入|累计收入|近7日收入/.test(text) && !dated.length)
    throw Error(
      "只找到收入概览。请复制下方「收入明细」从日期到文中广告的表格。",
    );
  throw Error(
    "未识别完整收入明细。请复制日期、总收入和五个广告位，或只复制带表头的日期和总收入两列。不要漏掉 0.00。",
  );
}
