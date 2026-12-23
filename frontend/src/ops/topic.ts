import { channels, classify, day, fmt, topics, type Data, type Plan } from "./model";
import { workProfiles, type WorkProfile } from "./insights";

/**
 * 选题可行性评估引擎（P2）。
 * 六维评分优先用同领域+同类型的历史作品数据计算，样本不足回退标题规则；
 * 输出总分、可行性结论、依据、预估收入区间、最相似作品。
 * 所有分数都是相对历史样本的潜力值，不是阅读量承诺。
 */

export type DimSource = "历史数据" | "规则" | "混合" | "样本不足";
export type Dim = {
  name: string;
  score: number | null;
  sample: number;
  basis: string;
  source: DimSource;
};
export type Verdict = {
  level: "强推" | "可做" | "慎做" | "不建议";
  advice: string;
};
export type Est = {
  low: number;
  mid: number;
  high: number;
  n: number;
  basis: string;
};
export type Evaluation = {
  title: string;
  topic: string;
  type: string;
  heat: number | null;
  dims: Dim[];
  score: number;
  verdict: Verdict;
  est: Est | null;
  similar: WorkProfile[];
  weak: string[];
  notes: string[];
};

const round = (n: number) => Math.round(n);
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
export const median = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const quantile = (a: number[], q: number): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
};
/** 在参照样本中的分位（0-100）：有多少比例的作品不高于它 */
const pct = (v: number, ref: number[]) =>
  ref.length ? clamp(round((100 * ref.filter((x) => x <= v).length) / ref.length)) : null;

const INTENT =
  /怎么|如何|指南|清单|价格|对比|选购|升级|教程|政策|影响|成本|免费|实测|适配|攻略|哪些|费用|为什么|真相|背后|区别|值不值|靠谱吗/;
const URGENT = /突发|刚刚|今日|现场|救援|事故|速报|直播|最新|回应/;
const OFF = /弹幕|粉圈|爱豆|热剧|影视剧|综艺|八卦|官宣恋情/;

const shareRate = (p: WorkProfile) => {
  if (p.share30 != null && p.reads30) return p.share30 / p.reads30;
  if (p.share != null && p.reads) return p.share / p.reads;
  return null;
};

export type EvalInput = {
  title: string;
  topic?: string;
  type?: string;
  heat?: number | null;
};

export function evaluateTopic(input: EvalInput, d: Data): Evaluation {
  const title = input.title.trim();
  const topic = input.topic || classify(title);
  const type = input.type || channels[0];
  const heat =
    input.heat != null && Number.isFinite(input.heat)
      ? clamp(round(input.heat))
      : null;
  const prof = workProfiles(d);
  const same = prof.filter((p) => p.topic === topic && p.type === type);
  const sameTopic = prof.filter((p) => p.topic === topic);
  const sameType = prof.filter((p) => p.type === type);
  const off = OFF.test(title);
  const intent = !off && INTENT.test(title);
  const urgent = URGENT.test(title);

  /** 按 领域+类型 → 领域 → 类型 → 全部 逐级放宽，凑够 3 个样本才用历史数据 */
  const pool = (need: (p: WorkProfile) => number | null) => {
    const tiers: [WorkProfile[], string][] = [
      [same, topic + "·" + type],
      [sameTopic, topic],
      [sameType, type],
      [prof, "全部作品"],
    ];
    for (const [list, label] of tiers) {
      const vals = list
        .map(need)
        .filter((x): x is number => x != null);
      if (vals.length >= 3) return { vals, label, n: vals.length };
    }
    const vals = same
      .map(need)
      .filter((x): x is number => x != null);
    return { vals, label: topic + "·" + type, n: vals.length };
  };
  const refOf = (need: (p: WorkProfile) => number | null) => {
    const t = sameType.map(need).filter((x): x is number => x != null);
    const base = t.length >= 10 ? t : prof.map(need).filter((x): x is number => x != null);
    return base;
  };

  // 1. 真实需求：同领域 30 天收藏率 + 标题意图词
  const ruleDemand = off ? 20 : intent ? (topic === topics[5] ? 62 : 74) : topic === topics[5] ? 38 : 50;
  const savePool = pool((p) => p.saveRate);
  let demand: Dim;
  if (savePool.n >= 3) {
    const med = median(savePool.vals)!;
    const ref = refOf((p) => p.saveRate);
    const p = pct(med, ref) ?? 50;
    const bonus = off ? 0 : intent ? 10 : 0;
    const score = clamp(round(p * 0.8 + ruleDemand * 0.2 + bonus));
    demand = {
      name: "真实需求",
      score,
      sample: savePool.n,
      source: "历史数据",
      basis: `收藏率中位 ${fmt(med)}%（${savePool.label}，${savePool.n} 篇），同类型 ${p} 分位${intent ? "，标题含意图词 +10" : ""}`,
    };
  } else {
    demand = {
      name: "真实需求",
      score: ruleDemand,
      sample: savePool.n,
      source: "规则",
      basis: `暂无收藏率样本（${savePool.n}/3），按标题规则：${off ? "偏娱乐八卦" : intent ? "含意图词，适合清单/对比" : "常规资讯"}`,
    };
  }

  // 2. 历史变现：同领域 7 天广告收入中位 + RPM
  const incPool = pool((p) => p.income);
  let monetize: Dim;
  if (incPool.n >= 3) {
    const medInc = median(incPool.vals)!;
    const pInc = pct(medInc, refOf((p) => p.income)) ?? 50;
    const rpmPool = pool((p) => p.rpm);
    if (rpmPool.n >= 3) {
      const medRpm = median(rpmPool.vals)!;
      const pRpm = pct(medRpm, refOf((p) => p.rpm)) ?? 50;
      monetize = {
        name: "历史变现",
        score: clamp(round(0.5 * pInc + 0.5 * pRpm)),
        sample: incPool.n,
        source: "历史数据",
        basis: `7 天广告收入中位 ¥${fmt(medInc)}（${incPool.label}，${incPool.n} 篇）；千人收入中位 ¥${fmt(medRpm)}（元/千次阅读，${rpmPool.n} 篇），同类型 收入 ${pInc} 分位 / 千人收入 ${pRpm} 分位`,
      };
    } else {
      monetize = {
        name: "历史变现",
        score: clamp(pInc),
        sample: incPool.n,
        source: "历史数据",
        basis: `7 天广告收入中位 ¥${fmt(medInc)}（${incPool.label}，${incPool.n} 篇），同类型 ${pInc} 分位；千人收入样本 ${rpmPool.n}/3`,
      };
    }
  } else {
    monetize = {
      name: "历史变现",
      score: null,
      sample: incPool.n,
      source: "样本不足",
      basis: `同领域 7 天广告收入样本仅 ${incPool.n}/3，该项不计入总分`,
    };
  }

  // 3. 传播潜力：同领域分享率 + 事件热度
  const sharePool = pool((p) => shareRate(p));
  const ruleSpread = off ? 30 : urgent ? 62 : intent ? 55 : 45;
  let spread: Dim;
  if (sharePool.n >= 3) {
    const med = median(sharePool.vals)!;
    const p = pct(med, refOf((p) => shareRate(p))) ?? 50;
    const score = heat != null ? clamp(round(0.6 * p + 0.4 * heat)) : clamp(p);
    spread = {
      name: "传播潜力",
      score,
      sample: sharePool.n,
      source: heat != null ? "混合" : "历史数据",
      basis: `分享率中位 ${fmt(med * 100)}%（${sharePool.label}，${sharePool.n} 篇），同类型 ${p} 分位${heat != null ? `；事件热度 ${heat}（权重 40%）` : ""}`,
    };
  } else if (heat != null) {
    const score = clamp(round(0.6 * heat + 0.4 * ruleSpread));
    spread = {
      name: "传播潜力",
      score,
      sample: sharePool.n,
      source: "混合",
      basis: `分享率样本 ${sharePool.n}/3，用事件热度 ${heat}（60%）+ 标题规则 ${ruleSpread}（40%）`,
    };
  } else {
    spread = {
      name: "传播潜力",
      score: ruleSpread,
      sample: sharePool.n,
      source: "规则",
      basis: `分享率样本 ${sharePool.n}/3，按标题规则：${urgent ? "含时效词" : intent ? "常青型" : "常规资讯"}`,
    };
  }

  // 4. 长期搜索：长尾比（30 天阅读 / 累计阅读）；只取发布满 30 天的作品，否则比值恒为 1 没有意义
  const todayMs = Date.parse(day());
  const mature = (p: WorkProfile) => (todayMs - Date.parse(p.date)) / 86400000 >= 30;
  const longRatio = (p: WorkProfile) =>
    p.reads30 != null && p.reads && p.reads > 0 && mature(p)
      ? p.reads30 / p.reads
      : null;
  const longPool = pool(longRatio);
  const ruleEver = off ? 20 : intent ? 72 : urgent ? 30 : 48;
  let evergreen: Dim;
  if (longPool.n >= 3) {
    const med = median(longPool.vals)!;
    const p = pct(med, refOf(longRatio)) ?? 50;
    const score = clamp(round(0.8 * p + 0.2 * ruleEver));
    evergreen = {
      name: "长期搜索",
      score,
      sample: longPool.n,
      source: "历史数据",
      basis: `长尾比中位 ${fmt(med)}（发布满 30 天作品的 30 天阅读/累计阅读，${longPool.label}，${longPool.n} 篇），同类型 ${p} 分位${intent ? "；标题含意图词" : ""}`,
    };
  } else {
    evergreen = {
      name: "长期搜索",
      score: ruleEver,
      sample: longPool.n,
      source: "规则",
      basis: `发布满 30 天的长尾样本 ${longPool.n}/3（不足），按标题规则：${intent ? "含意图词，偏常青" : urgent ? "时效型" : "一般"}`,
    };
  }

  // 5. 读者匹配：同领域千读涨粉
  const fansPool = pool((p) => p.fansPerK);
  const ruleFit = clamp((intent ? 58 : 45) + (topic === topics[5] ? -12 : 6));
  let fit: Dim;
  if (fansPool.n >= 3) {
    const med = median(fansPool.vals)!;
    const p = pct(med, refOf((p) => p.fansPerK)) ?? 50;
    fit = {
      name: "读者匹配",
      score: clamp(p),
      sample: fansPool.n,
      source: "历史数据",
      basis: `千读涨粉中位 ${fmt(med)} 人/千读（${fansPool.label}，${fansPool.n} 篇），同类型 ${p} 分位`,
    };
  } else {
    fit = {
      name: "读者匹配",
      score: ruleFit,
      sample: fansPool.n,
      source: "规则",
      basis: `千读涨粉样本 ${fansPool.n}/3，按领域与标题规则估 ${ruleFit}`,
    };
  }

  // 6. 制作效率：同类型历史平均耗时
  const timed = d.rows.filter((r) => r.type === type && Number(r.v[4]) > 0);
  const avgMin = timed.length
    ? Math.round(timed.reduce((s, r) => s + Number(r.v[4]), 0) / timed.length)
    : null;
  const minutes = avgMin ?? (type === channels[0] ? 60 : 30);
  const effort: Dim = {
    name: "制作效率",
    score: clamp(round((100 * 45) / (45 + minutes))),
    sample: timed.length,
    source: timed.length >= 3 ? "历史数据" : "规则",
    basis:
      avgMin != null
        ? `同类型平均 ${avgMin} 分钟（${timed.length} 篇），按 45/(45+分钟) 折算`
        : `暂无耗时记录，按「${type}」默认 ${minutes} 分钟折算（45/(45+分钟)）`,
  };

  const dims = [demand, monetize, spread, evergreen, fit, effort];
  const w = d.w ?? [20, 25, 20, 15, 10, 10];
  const denom = dims.reduce((s, x, i) => s + (x.score == null ? 0 : w[i] ?? 0), 0);
  const score = denom
    ? clamp(round(dims.reduce((s, x, i) => s + (x.score ?? 0) * (w[i] ?? 0), 0) / denom))
    : 0;

  const weak = dims
    .filter((x) => x.score != null && x.score < 55)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, 2)
    .map((x) => x.name);

  const adviceOf: Record<string, string> = {
    真实需求: "收藏率偏低：补充清单、步骤、价格或对比等可留存信息",
    历史变现: "变现样本弱：加入价格/成本/对比信息提高 RPM，或换变现更好的领域",
    传播潜力: "分享率偏低：换更强冲突或人物切口，或等事件热度上升再做",
    长期搜索: "偏短效：改成「怎么/清单/对比/价格」类常青问题，延长搜索寿命",
    读者匹配: "涨粉偏弱：强化系列感与固定栏目名，结尾给出关注理由",
    制作效率: "制作成本偏高：拆成贴图或压缩篇幅",
  };
  const weakAdvice = weak.map((n) => adviceOf[n]).filter(Boolean);

  let verdict: Verdict;
  if (score >= 75) {
    verdict = {
      level: "强推",
      advice: "可直接进入「待创作」；先看下方最相似的高表现作品，复用其结构与节奏。",
    };
  } else if (score >= 60) {
    verdict = {
      level: "可做",
      advice:
        "可做，先补强最弱维度：" + (weakAdvice.join("；") || "各维度均衡，按原计划制作"),
    };
  } else if (score >= 45) {
    verdict = {
      level: "慎做",
      advice:
        (heat != null && heat >= 80
          ? `有热点加持（热度 ${heat}），可短平快做一版，发布后 7 天复看`
          : "仅在有热点（事件热度 ≥ 80）时建议做，否则先换选题或补强最弱维度") +
        (weakAdvice.length ? "；" + weakAdvice.join("；") : ""),
    };
  } else {
    const reasons = dims
      .filter((x) => x.score != null)
      .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
      .slice(0, 2)
      .map((x) => `${x.name} ${x.score}`);
    verdict = {
      level: "不建议",
      advice:
        "不建议现在做：" +
        (reasons.join("、") || "评分过低") +
        (weakAdvice.length ? "；" + weakAdvice[0] : ""),
    };
  }

  // 预估收入区间：同领域 RPM 分位 × 30 天阅读中位（× 热度系数）
  const rpmPool = pool((p) => p.rpm);
  const readsPool = pool((p) => p.reads30);
  let est: Est | null = null;
  if (rpmPool.n >= 3 && readsPool.n >= 3) {
    const factor = heat != null ? 0.8 + (0.4 * heat) / 100 : 1;
    const readsMed = median(readsPool.vals)!;
    const q25 = quantile(rpmPool.vals, 0.25)!;
    const q50 = quantile(rpmPool.vals, 0.5)!;
    const q75 = quantile(rpmPool.vals, 0.75)!;
    const money = (rpm: number) => Math.round(((readsMed * rpm) / 1000) * factor * 100) / 100;
    est = {
      low: money(q25),
      mid: money(q50),
      high: money(q75),
      n: rpmPool.n,
      basis: `30 天阅读中位 ${fmt(readsMed)} 人（${readsPool.label}，${readsPool.n} 篇）× 千人收入四分位 ¥${fmt(q25)} / ¥${fmt(q50)} / ¥${fmt(q75)}（元/千次阅读，${rpmPool.n} 篇）${heat != null ? ` × 热度系数 ${fmt(factor)}` : ""}`,
    };
  }

  const similar = [...sameTopic]
    .filter((p) => p.income != null || p.reads != null)
    .sort(
      (a, b) =>
        (b.income ?? 0) - (a.income ?? 0) || (b.reads ?? 0) - (a.reads ?? 0),
    )
    .slice(0, 3);

  const notes = [
    `同领域·同形式样本 ${same.length} 篇（${topic} · ${type}）；领域内样本 ${sameTopic.length} 篇；同形式样本 ${sameType.length} 篇。`,
    "分数为相对历史样本的潜力值（0-100），不是阅读量承诺；样本不足的维度不计入总分，也不估算收入。",
  ];

  return { title, topic, type, heat, dims, score, verdict, est, similar, weak, notes };
}

export function evaluationText(e: Evaluation): string {
  const lines = [
    `选题：${e.title}`,
    `领域 / 形式：${e.topic} / ${e.type}${e.heat != null ? ` · 热度 ${e.heat}` : ""}`,
    `总分 ${e.score} · 结论：${e.verdict.level}`,
    e.verdict.advice,
    "六维：" +
      e.dims
        .map((x) => `${x.name} ${x.score == null ? "—" : x.score}（样本 ${x.sample}）`)
        .join(" / "),
    e.est
      ? `预估 7 天广告收入 ¥${fmt(e.est.low)} ~ ¥${fmt(e.est.high)}（中位 ¥${fmt(e.est.mid)}）`
      : "预估收入：样本不足，不给预估",
  ];
  return lines.join("\n");
}

/** 生成下一个选题编号 T-YYYYMMDD-NN */
export function nextTid(plans: Plan[], date = day()) {
  const prefix = "T-" + date.replaceAll("-", "") + "-";
  const used = plans
    .map((p) => p.tid || "")
    .filter((t) => t.startsWith(prefix))
    .map((t) => parseInt(t.slice(prefix.length), 10) || 0);
  const n = (used.length ? Math.max(...used) : 0) + 1;
  return prefix + String(n).padStart(2, "0");
}

const normTitle = (s: string) =>
  s.replace(/[\s｜|·:：,，。!！?？"'“”‘’()（）【】\[\]\-—]/g, "");

/** 选题 → 作品 关联：优先发布链接，其次同日同标题（允许 ±3 天） */
export function matchWork(p: Plan, prof: WorkProfile[]): WorkProfile | null {
  if (p.link) {
    const hit = prof.find((w) => w.url && w.url === p.link);
    if (hit) return hit;
  }
  const t = normTitle(p.title || "");
  if (!t) return null;
  const cands = prof.filter((w) => normTitle(w.title) === t);
  if (!cands.length) return null;
  if (p.publishedAt) {
    const at = Date.parse(p.publishedAt);
    if (Number.isFinite(at)) {
      const best = [...cands].sort(
        (a, b) =>
          Math.abs(Date.parse(a.date) - at) - Math.abs(Date.parse(b.date) - at),
      )[0];
      return Math.abs(Date.parse(best.date) - at) <= 3 * 86400000 ? best : null;
    }
  }
  return [...cands].sort((a, b) => b.date.localeCompare(a.date))[0];
}

/** 同步新数据后自动回填：关联作品、补链接与发布日期，发布满 7 天进入「复盘中」 */
export function linkPlans(d: Data): { plans: Plan[]; changed: boolean } {
  const prof = workProfiles(d);
  const today = Date.parse(day());
  let changed = false;
  const plans = d.plans.map((p) => {
    const w = matchWork(p, prof);
    if (!w) return p;
    const next: Plan = { ...p };
    if (w.id && next.msgid !== w.id) {
      next.msgid = w.id;
      changed = true;
    }
    if (!next.link && w.url) {
      next.link = w.url;
      changed = true;
    }
    if (!next.publishedAt) {
      next.publishedAt = w.date;
      changed = true;
    }
    const age = Math.floor((today - Date.parse(w.date)) / 86400000);
    if (age >= 7 && next.stage === "已发布") {
      next.stage = "复盘中";
      changed = true;
    }
    return next;
  });
  return { plans: changed ? plans : d.plans, changed };
}

export type PlanReview = {
  work: WorkProfile;
  days: number;
  incomePct: number | null;
  readsPct: number | null;
  fansPct: number | null;
  composite: number | null;
  hit: boolean | null;
  gap: number | null;
  text: string;
};

/** 复盘对比：预测分 vs 实际表现分位；预估收入区间是否命中 */
export function reviewPlan(
  p: Plan,
  d: Data,
  prof: WorkProfile[] = workProfiles(d),
): PlanReview | null {
  const w = matchWork(p, prof);
  if (!w) return null;
  const sameType = prof.filter((x) => x.type === w.type);
  const refInc = sameType.map((x) => x.income).filter((x): x is number => x != null);
  const refReads = sameType.map((x) => x.reads).filter((x): x is number => x != null);
  const refFans = sameType
    .map((x) => x.fansPerK)
    .filter((x): x is number => x != null);
  const days = Math.max(0, Math.floor((Date.parse(day()) - Date.parse(w.date)) / 86400000));
  // 发布未满 7 天时，7 天广告收入与分位都不完整，不计算命中/偏差，避免把半程数据当成结果
  const matured = days >= 7;
  const incomePct = matured && w.income != null ? pct(w.income, refInc) : null;
  const readsPct = matured && w.reads != null ? pct(w.reads, refReads) : null;
  const fansPct = matured && w.fansPerK != null ? pct(w.fansPerK, refFans) : null;
  const parts: [number | null, number][] = [
    [incomePct, 0.5],
    [readsPct, 0.3],
    [fansPct, 0.2],
  ];
  const wsum = parts.reduce((s, [v, k]) => s + (v == null ? 0 : k), 0);
  const composite = wsum
    ? round(parts.reduce((s, [v, k]) => s + (v ?? 0) * k, 0) / wsum)
    : null;
  const gap =
    composite != null && typeof p.score === "number" ? composite - p.score : null;
  const hit =
    matured && p.estLow != null && p.estHigh != null && w.income != null
      ? w.income >= p.estLow && w.income <= p.estHigh
      : null;
  const bits: string[] = [];
  if (typeof p.score === "number")
    bits.push(`预测 ${p.score} 分${p.verdict ? "（" + p.verdict + "）" : ""}`);
  if (p.estLow != null && p.estHigh != null)
    bits.push(`预估 ¥${fmt(p.estLow)}–${fmt(p.estHigh)}`);
  if (w.income != null)
    bits.push(
      matured
        ? `实际 7 天广告收入 ¥${fmt(w.income)}`
        : `当前收入 ¥${fmt(w.income)}（发布 ${days} 天，未满 7 天）`,
    );
  if (w.reads != null) bits.push(`累计阅读 ${fmt(w.reads)} 人`);
  if (composite != null) bits.push(`实际表现处于同类型 ${composite} 分位`);
  if (gap != null) bits.push(gap >= 0 ? `超出预期 ${gap} 分` : `低于预期 ${-gap} 分`);
  if (hit != null) bits.push(hit ? "预估区间命中" : w.income! > p.estHigh! ? "实际高于预估上限" : "实际低于预估下限");
  return {
    work: w,
    days,
    incomePct,
    readsPct,
    fansPct,
    composite,
    hit,
    gap,
    text: bits.join("；") + "。",
  };
}

export type ReviewStats = {
  reviewed: number;
  hits: number;
  hitRate: number | null;
  avgGap: number | null;
};

export function reviewStats(
  plans: Plan[],
  d: Data,
  prof: WorkProfile[] = workProfiles(d),
): ReviewStats {
  const list = plans
    .map((p) => reviewPlan(p, d, prof))
    .filter((r): r is PlanReview => r != null && r.days >= 7);
  const hitList = list.filter((r) => r.hit != null);
  const gapList = list.filter((r) => r.gap != null);
  return {
    reviewed: list.length,
    hits: hitList.filter((r) => r.hit).length,
    hitRate: hitList.length ? round((100 * hitList.filter((r) => r.hit).length) / hitList.length) : null,
    avgGap: gapList.length
      ? round(gapList.reduce((s, r) => s + (r.gap ?? 0), 0) / gapList.length)
      : null,
  };
}

function pearson(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sx = 0,
    sy = 0,
    sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx,
      dy = ys[i] - my;
    sx += dx * dx;
    sy += dy * dy;
    sxy += dx * dy;
  }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

/** 复盘校准：按六维分与「实际表现分位」的相关性重排权重（至少 10 个满 7 天样本） */
export function calibrate(
  plans: Plan[],
  d: Data,
  prof: WorkProfile[] = workProfiles(d),
): { weights: number[]; corr: number[]; n: number } | null {
  const samples = plans
    .filter((p) => Array.isArray(p.dims) && p.dims.length === 6)
    .map((p) => ({ p, r: reviewPlan(p, d, prof) }))
    .filter(
      (x): x is { p: Plan; r: PlanReview } =>
        x.r != null && x.r.composite != null && x.r.days >= 7,
    );
  if (samples.length < 10) return null;
  const ys = samples.map((x) => x.r.composite!);
  const corr = [0, 1, 2, 3, 4, 5].map((i) =>
    Math.round(pearson(samples.map((x) => x.p.dims![i] ?? 0), ys) * 100) / 100,
  );
  const raw = corr.map((r) => Math.max(0.15, r));
  const sum = raw.reduce((a, b) => a + b, 0);
  const weights = raw.map((v) => Math.round((100 * v) / sum));
  return { weights, corr, n: samples.length };
}
