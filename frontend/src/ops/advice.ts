import { classify, fmt, fmtPct, topics, yuan, type Data } from "./model";
import { workProfiles, type WorkProfile } from "./insights";

/** 标准中位数：偶数个取中间两数平均，空样本返回 null（不估算）。 */
const median = (list: (number | null | undefined)[]) => {
  const a = list
    .filter((x): x is number => typeof x === "number" && Number.isFinite(x))
    .sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

const CAP = 2;
const W = { income: 0.35, reach: 0.25, fpk: 0.2, save: 0.2 } as const;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export type Level = "加码" | "潜力" | "维持" | "观察" | "收缩" | "空白";

export type TopicAdvice = {
  topic: string;
  n: number;
  incN: number;
  r30N: number;
  /** 占全部已发作品的比例（%） */
  share: number;
  incomeMed: number | null;
  reads30Med: number | null;
  readsMed: number | null;
  reachBasis: "30 天阅读" | "累计阅读";
  rpmMed: number | null;
  fpkMed: number | null;
  saveRateMed: number | null;
  /** 相对全站基准的指数（1 = 基准，封顶 2） */
  idx: {
    income: number | null;
    reach: number | null;
    fpk: number | null;
    save: number | null;
  };
  /** 综合指数 0–100（50 = 基准，小样本向 50 收缩） */
  score: number | null;
  level: Level;
  sample: "样本足" | "小样本" | "样本不足";
  advice: string;
  tops: WorkProfile[];
};

export type PatternAdvice = {
  name: string;
  n: number;
  readsMed: number | null;
  reads30Med: number | null;
  incomeMed: number | null;
  fpkMed: number | null;
  saveRateMed: number | null;
  note: string;
};

export type Advice = {
  total: number;
  withIncome: number;
  with30: number;
  base: {
    income: number | null;
    reads30: number | null;
    reads: number | null;
    fpk: number | null;
    saveRate: number | null;
  };
  headline: string;
  topics: TopicAdvice[];
  patterns: PatternAdvice[];
};

/** 标题结构初分：与「结构洞察」同一套关键词规则。 */
export function titlePattern(title: string) {
  return /怎么|如何|教你|必看|清单|攻略|指南/.test(title)
    ? "实用指南"
    : /？|\?|为何|为什么|谁能/.test(title)
      ? "疑问"
      : /\d/.test(title)
        ? "数字"
        : /我|我们|记忆/.test(title)
          ? "叙事"
          : "陈述";
}

const times = (a: number | null, b: number | null) =>
  a != null && b != null && b > 0 ? a / b : null;

const compare = (a: number | null, b: number | null) => {
  const r = times(a, b);
  if (r == null) return "";
  if (r >= 1.15) return `，是陈述式的 ${fmt(r)} 倍`;
  if (r <= 0.87) return `，只有陈述式的 ${fmt(r)} 倍`;
  return "，与陈述式接近";
};

/** 下轮选题建议：全部从已发作品派生，样本不足的方向不硬下结论。 */
export function topicAdvice(d: Data): Advice {
  const works = workProfiles(d);
  const base = {
    income: median(works.map((w) => w.income)),
    reads30: median(works.map((w) => w.reads30)),
    reads: median(works.map((w) => w.reads)),
    fpk: median(works.map((w) => w.fansPerK)),
    saveRate: median(works.map((w) => w.saveRate)),
  };
  const total = works.length;
  const byTopic = new Map<string, WorkProfile[]>();
  for (const t of topics) byTopic.set(t, []);
  for (const w of works) {
    const t = w.topic || classify(w.title);
    const list = byTopic.get(t) ?? [];
    list.push(w);
    byTopic.set(t, list);
  }

  const list: TopicAdvice[] = [...byTopic.entries()].map(([topic, ws]) => {
    const incN = ws.filter((w) => w.income != null).length;
    const r30N = ws.filter((w) => w.reads30 != null).length;
    const incomeMed = median(ws.map((w) => w.income));
    const reads30Med = median(ws.map((w) => w.reads30));
    const readsMed = median(ws.map((w) => w.reads));
    const rpmMed = median(ws.map((w) => w.rpm));
    const fpkMed = median(ws.map((w) => w.fansPerK));
    const saveRateMed = median(ws.map((w) => w.saveRate));
    const use30 = r30N >= 3 && reads30Med != null;
    const idx = {
      income:
        incN >= 3 && incomeMed != null && base.income
          ? Math.min(incomeMed / base.income, CAP)
          : null,
      reach: use30
        ? base.reads30
          ? Math.min(reads30Med! / base.reads30, CAP)
          : null
        : readsMed != null && base.reads
          ? Math.min(readsMed / base.reads, CAP)
          : null,
      fpk:
        fpkMed != null && base.fpk
          ? Math.min(fpkMed / base.fpk, CAP)
          : null,
      save:
        saveRateMed != null && base.saveRate
          ? Math.min(saveRateMed / base.saveRate, CAP)
          : null,
    };
    const dims = (Object.keys(W) as (keyof typeof W)[]).filter(
      (k) => idx[k] != null,
    );
    let score: number | null = null;
    if (ws.length >= 3 && dims.length >= 2) {
      const tw = dims.reduce((s, k) => s + W[k], 0);
      const raw =
        (50 * dims.reduce((s, k) => s + W[k] * (idx[k] as number), 0)) / tw;
      // 小样本向基准（50）收缩：n/(n+5)，避免 3、5 篇的偶然高值直接当结论
      score = Math.round(
        clamp(50 + (raw - 50) * (ws.length / (ws.length + 5)), 0, 100),
      );
    }
    const level: Level =
      ws.length === 0
        ? "空白"
        : score == null
          ? "观察"
          : score >= 60 && ws.length >= 10 && incN >= 5
            ? "加码"
            : score >= 60
              ? "潜力"
              : score >= 45
                ? "维持"
                : score >= 35
                  ? "观察"
                  : "收缩";
    const sample =
      ws.length >= 10 && incN >= 5
        ? "样本足"
        : ws.length >= 3
          ? "小样本"
          : "样本不足";
    const tops = [...ws]
      .sort(
        (a, b) =>
          (b.income ?? -1) - (a.income ?? -1) ||
          (b.reads30 ?? b.reads ?? -1) - (a.reads30 ?? a.reads ?? -1),
      )
      .slice(0, 2);
    const share = total ? (100 * ws.length) / total : 0;
    const a: Omit<TopicAdvice, "advice"> = {
      topic,
      n: ws.length,
      incN,
      r30N,
      share,
      incomeMed,
      reads30Med,
      readsMed,
      reachBasis: use30 ? "30 天阅读" : "累计阅读",
      rpmMed,
      fpkMed,
      saveRateMed,
      idx,
      score,
      level,
      sample,
      tops,
    };
    return { ...a, advice: buildAdvice(a, base) };
  });

  const rank: Record<Level, number> = {
    加码: 0,
    潜力: 1,
    维持: 2,
    观察: 3,
    收缩: 4,
    空白: 5,
  };
  list.sort(
    (a, b) =>
      rank[a.level] - rank[b.level] || (b.score ?? -1) - (a.score ?? -1) || b.n - a.n,
  );

  const group = (lv: Level) =>
    list
      .filter((t) => t.level === lv)
      .map((t) => t.topic)
      .join("、");
  const parts: string[] = [];
  if (group("加码")) parts.push(`优先加码：${group("加码")}`);
  if (group("潜力")) parts.push(`小样本验证：${group("潜力")}`);
  if (group("维持")) parts.push(`维持但提高门槛：${group("维持")}`);
  if (group("收缩")) parts.push(`收缩降频：${group("收缩")}`);
  const thin = [group("观察"), group("空白")].filter(Boolean).join("、");
  if (thin) parts.push(`样本不足暂不投入：${thin}`);
  const headline = parts.join("；") + "。";

  const patterns = buildPatterns(works, total);

  return {
    total,
    withIncome: works.filter((w) => w.income != null).length,
    with30: works.filter((w) => w.reads30 != null).length,
    base,
    headline,
    topics: list,
    patterns,
  };
}

type Base = Advice["base"];

function buildAdvice(a: Omit<TopicAdvice, "advice">, base: Base): string {
  const {
    topic,
    n,
    incN,
    incomeMed,
    reads30Med,
    readsMed,
    rpmMed,
    fpkMed,
    saveRateMed,
    level,
    share,
    idx,
  } = a;
  const incTxt =
    incomeMed != null
      ? `单篇 7 天收入中位 ${yuan(incomeMed)}`
      : "暂无 7 天收入记录";
  const reachTxt =
    a.reachBasis === "30 天阅读" && reads30Med != null
      ? `30 天阅读中位 ${fmt(reads30Med)} 人`
      : readsMed != null
        ? `累计阅读中位 ${fmt(readsMed)} 人`
        : "暂无阅读数据";
  const incVsBase =
    incomeMed != null && base.income
      ? incomeMed / base.income >= 1.15
        ? `，是全站基准（${yuan(base.income)}）的 ${fmt(incomeMed / base.income)} 倍`
        : incomeMed / base.income <= 0.87
          ? `，低于全站基准（${yuan(base.income)}）`
          : ""
      : "";
  const out: string[] = [];
  if (level === "加码") {
    out.push(
      `下一轮把主要篇数放在「${topic}」：${incTxt}${incVsBase}，${reachTxt}。`,
    );
    if (idx.income != null && idx.income >= 1.3)
      out.push("选题优先「政策/价格/公司动作 → 对普通人的影响」，标题用疑问式或具体数字开头。");
    if (idx.save != null && idx.save < 0.8)
      out.push(
        `收藏率中位 ${fmtPct(saveRateMed)} 低于基准 ${fmtPct(base.saveRate)}，文内补一张可截图保存的要点表或清单，拉长尾。`,
      );
    if (idx.fpk != null && idx.fpk >= 1)
      out.push("千读涨粉高于基准，适合做成固定栏目或系列持续更新。");
  } else if (level === "潜力") {
    out.push(
      `小样本但信号最好：${n} 篇里 ${incN} 篇有收入，${incTxt}，${reachTxt}${saveRateMed != null ? `，收藏率中位 ${fmtPct(saveRateMed)}` : ""}。`,
    );
    out.push(
      "先按代表作品验证过的模板再测 3–5 篇，单篇收入稳定后再加篇数；样本小，别一次压太多。",
    );
  } else if (level === "维持") {
    out.push(
      `占已发作品 ${fmt(share)}%（${n} 篇），是基本盘，但${incTxt}${incVsBase}。`,
    );
    out.push(
      "控制占比、提高门槛：保留有具体对象和利益冲突的题材（见代表作品），减少没有明确对象的泛议题。",
    );
  } else if (level === "收缩") {
    out.push(
      `占已发作品 ${fmt(share)}%（${n} 篇），但${reachTxt}、${incTxt}${fpkMed != null ? `、千读涨粉中位 ${fmt(fpkMed)} 人/千读` : ""}，均低于全站基准。`,
    );
    out.push(
      "常规资讯降频，只保留与个人利益或大厂动作强相关的切口；把省下的篇数让给上面的方向。",
    );
  } else if (level === "观察") {
    out.push(
      `已发 ${n} 篇，样本不足以下结论${rpmMed != null ? `（RPM 中位 ${yuan(rpmMed)}/千次阅读）` : ""}；若要试，先做 2–3 篇小样本，统一用疑问式标题并按时复盘。`,
    );
  } else {
    out.push(
      "当前统计周期内没有发布记录，属于未验证方向；不建议直接投入，可用 2–3 篇小样本测试。",
    );
  }
  return out.join("");
}

function buildPatterns(works: WorkProfile[], total: number): PatternAdvice[] {
  const names = ["实用指南", "疑问", "数字", "叙事", "陈述"];
  const rows = names.map((name) => {
    const ws = works.filter((w) => titlePattern(w.title) === name);
    return {
      name,
      n: ws.length,
      readsMed: median(ws.map((w) => w.reads)),
      reads30Med: median(ws.map((w) => w.reads30)),
      incomeMed: median(ws.map((w) => w.income)),
      fpkMed: median(ws.map((w) => w.fansPerK)),
      saveRateMed: median(ws.map((w) => w.saveRate)),
      note: "",
    };
  });
  const stmt = rows.find((r) => r.name === "陈述");
  const withNote = rows.map((r) => {
    let note = "";
    if (r.n < 3) {
      note = `样本仅 ${r.n} 篇，暂不比较`;
    } else if (r.name === "陈述") {
      note = `样本最多（占 ${fmt(total ? (100 * r.n) / total : 0)}%），但阅读与收入中位最低，只保留有强对象/冲突的题材`;
    } else if (r.name === "实用指南") {
      note = `30 天阅读中位 ${fmt(r.reads30Med)} 人、千读涨粉 ${fmt(r.fpkMed)} 人/千读，长尾和涨粉最强，适合做「一张图 / 清单 / 必看」系列`;
    } else if (r.name === "疑问") {
      note = `累计阅读中位 ${fmt(r.readsMed)} 人${compare(r.readsMed, stmt?.readsMed ?? null)}，收入中位 ${yuan(r.incomeMed)}，标题优先设问`;
    } else if (r.name === "数字") {
      note = `30 天阅读中位 ${fmt(r.reads30Med)} 人，收入中位 ${yuan(r.incomeMed)}，用具体金额/数字开头更易被点开`;
    } else {
      note = `累计阅读中位 ${fmt(r.readsMed)} 人${compare(r.readsMed, stmt?.readsMed ?? null)}，样本少，适合做人物/经历类特稿`;
    }
    return { ...r, note };
  });
  return withNote.sort((a, b) => (b.n || 0) - (a.n || 0));
}
