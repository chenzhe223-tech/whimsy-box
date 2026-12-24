import type { GrowthScoreBreakdown, TopicCluster } from "../types/api";

export type GrowthGoalId = "save" | "like" | "traffic" | "share" | "empathy";
export type TrendSortKey = "composite" | "base" | GrowthGoalId;

export interface GrowthGoalMeta {
  id: GrowthGoalId;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  desc: string;
}

export const GROWTH_GOAL_LIST: GrowthGoalMeta[] = [
  {
    id: "save",
    label: "高收藏",
    shortLabel: "收藏",
    icon: "★",
    color: "#059669",
    desc: "工具/清单/数据表/SOP 等“怕丢先码住”的长期复用价值",
  },
  {
    id: "like",
    label: "高点赞",
    shortLabel: "点赞",
    icon: "♥",
    color: "#e11d48",
    desc: "反差事实、嘴替断言与高密度干货带来的即时认同爽感",
  },
  {
    id: "traffic",
    label: "高流量",
    shortLabel: "流量",
    icon: "⚡",
    color: "#7c3aed",
    desc: "公域破圈势能、黄金窗口抢跑与搜索长尾增量",
  },
  {
    id: "share",
    label: "高转发",
    shortLabel: "转发",
    icon: "↗",
    color: "#2563eb",
    desc: "社交货币（显眼光/表立场）与利他提醒（帮亲友同行避坑）",
  },
  {
    id: "empathy",
    label: "高共鸣",
    shortLabel: "共鸣",
    icon: "◎",
    color: "#d97706",
    desc: "普通人钱包、工作、效率与生活体感的真实情感同频",
  },
];

export const GROWTH_GOAL_MAP: Record<GrowthGoalId, GrowthGoalMeta> = Object.fromEntries(
  GROWTH_GOAL_LIST.map((g) => [g.id, g])
) as Record<GrowthGoalId, GrowthGoalMeta>;

const SAVE_SIGNALS = [
  "工具", "攻略", "清单", "指南", "教程", "模板", "实测", "对比", "评测", "数据",
  "财报", "年报", "报告", "政策", "细则", "方案", "开源", "api", "agent", "工作流",
  "避坑", "盘点", "合集", "排行", "榜单", "技巧", "方法", "框架", "模型", "版本",
  "免费", "白皮书", "手册", "复盘", "参数", "价格",
];

const LIKE_SIGNALS = [
  "反转", "真相", "揭秘", "拆解", "硬核", "突破", "首发", "惊艳", "刷新", "彻底",
  "离谱", "打脸", "翻车", "暴打", "震撼", "太绝", "为什么", "终于", "真正", "实话",
  "深度", "直击", "罕见", "首次", "纪录", "爆火", "刷屏",
];

const TRAFFIC_SIGNALS = [
  "重磅", "官宣", "突发", "全网", "热议", "暴跌", "暴涨", "新高", "封关", "关税",
  "降息", "加息", "ai", "openai", "gemini", "deepseek", "claude", "苹果", "华为",
  "特斯拉", "英伟达", "小米", "微信", "抖音", "黄金", "股市", "房价", "a股", "美股",
  "全球", "中美", "欧洲", "发布", "上线",
];

const SHARE_SIGNALS = [
  "新规", "通知", "提醒", "注意", "涨价", "降价", "截止", "必看", "避坑", "警惕",
  "影响", "变局", "趋势", "红利", "风险", "机会", "预警", "正式", "实施", "调整",
  "取消", "免费", "补贴", "福利", "外贸", "出海", "行业", "变革", "重构", "首年",
  "成绩单", "转折",
];

const EMPATHY_SIGNALS = [
  "普通人", "打工人", "中产", "职场", "裁员", "工资", "收入", "消费", "钱包", "物价",
  "通勤", "地铁", "出行", "航班", "旅游", "咖啡", "买房", "租房", "养老", "医疗",
  "健康", "教育", "家长", "孩子", "焦虑", "内卷", "效率", "生活", "成本", "省钱",
  "创业", "副业", "就业", "机会", "真实", "体验", "感受", "时代",
];

function countHits(text: string, words: string[]): number {
  let hits = 0;
  for (const w of words) {
    if (text.includes(w)) hits += 1;
  }
  return hits;
}

function clamp100(n: number): number {
  return Math.round(Math.max(12, Math.min(99, n)));
}

export interface EvaluatedTrendCluster {
  cluster: TopicCluster;
  growth: GrowthScoreBreakdown;
  compositeScore: number;
  topGoals: GrowthGoalId[];
  tacticalPlay: string;
  goalHints: Record<GrowthGoalId, string>;
}

function buildGoalHints(
  cluster: TopicCluster,
  topGoals: GrowthGoalId[]
): { tacticalPlay: string; goalHints: Record<GrowthGoalId, string> } {
  const isGolden = cluster.window_stage === "黄金窗口" || cluster.window_stage === "萌芽期";
  const goalHints: Record<GrowthGoalId, string> = {
    save: "整理 1 张核心数据对比表或 3 步实操清单，末尾加“先收藏防走丢”锚点。",
    like: "开篇 3 秒抛反差事实或硬核数字，减少铺垫，用 2 句短平快金句拉满认同。",
    traffic: isGolden
      ? `正值${cluster.window_stage}（${cluster.age_hours.toFixed(1)}h），用大众关心的切身词翻译专业概念抢占搜索增量。`
      : "从存量热点里切出二阶影响或长尾对比，避开同质化通稿堆砌。",
    share: "明确点名受益/受影响圈层，设计 2 句可截图发朋友圈的利他提醒或判断金句。",
    empathy: "把宏观事件落回普通人的钱包、时间或工作体感，末尾留 1 个务实开放互动问题。",
  };

  const g1 = GROWTH_GOAL_MAP[topGoals[0]];
  const g2 = GROWTH_GOAL_MAP[topGoals[1]];
  const tacticalPlay = `主攻「${g1.label} + ${g2.label}」：${goalHints[topGoals[0]]} 同时兼顾${g2.shortLabel}——${goalHints[topGoals[1]]}`;
  return { tacticalPlay, goalHints };
}

export function evaluateClusterGrowth(cluster: TopicCluster): EvaluatedTrendCluster {
  const text = `${cluster.title || ""} ${cluster.category || ""}`.toLowerCase();
  const s = cluster.scores || {
    resonance: 50,
    velocity: 50,
    emotion: 50,
    blue_ocean: 50,
    fit: 50,
  };

  let growth: GrowthScoreBreakdown;
  if (
    cluster.growth_scores &&
    typeof cluster.growth_scores.save === "number" &&
    typeof cluster.growth_scores.empathy === "number"
  ) {
    growth = cluster.growth_scores;
  } else {
    const saveHits = countHits(text, SAVE_SIGNALS);
    const likeHits = countHits(text, LIKE_SIGNALS);
    const trafficHits = countHits(text, TRAFFIC_SIGNALS);
    const shareHits = countHits(text, SHARE_SIGNALS);
    const empathyHits = countHits(text, EMPATHY_SIGNALS);
    const hasNumber = /\d+[%亿万千百倍年项条组]|\d+\.\d+/.test(text) ? 8 : 0;

    const stageTrafficBonus =
      cluster.window_stage === "黄金窗口"
        ? 14
        : cluster.window_stage === "萌芽期"
          ? 10
          : cluster.window_stage === "峰值内卷"
            ? 2
            : -10;

    const save = clamp100(
      36 + saveHits * 11 + hasNumber + s.blue_ocean * 0.22 + s.fit * 0.24
    );
    const like = clamp100(
      34 + likeHits * 11 + hasNumber * 0.5 + s.emotion * 0.34 + s.velocity * 0.22
    );
    const traffic = clamp100(
      26 +
        trafficHits * 8 +
        stageTrafficBonus +
        Math.min(18, cluster.platform_count * 6) +
        s.resonance * 0.36 +
        s.velocity * 0.26
    );
    const share = clamp100(
      34 + shareHits * 11 + s.resonance * 0.24 + s.emotion * 0.20 + s.blue_ocean * 0.16
    );
    const empathy = clamp100(
      35 + empathyHits * 12 + s.emotion * 0.32 + s.fit * 0.22
    );

    const growthTotal = Number(
      (save * 0.22 + like * 0.16 + traffic * 0.24 + share * 0.20 + empathy * 0.18).toFixed(1)
    );
    const compositeScore = Number((cluster.total_score * 0.5 + growthTotal * 0.5).toFixed(1));

    growth = {
      save,
      like,
      traffic,
      share,
      empathy,
      growth_total: growthTotal,
      composite_score: compositeScore,
    };
  }

  const rankedGoals = (["save", "like", "traffic", "share", "empathy"] as GrowthGoalId[]).sort(
    (a, b) => growth[b] - growth[a]
  );
  const topGoals = rankedGoals.slice(0, 2);
  const { tacticalPlay, goalHints } = buildGoalHints(cluster, topGoals);

  return {
    cluster,
    growth,
    compositeScore: growth.composite_score,
    topGoals,
    tacticalPlay,
    goalHints,
  };
}

export function sortEvaluatedClusters(
  clusters: TopicCluster[],
  sortKey: TrendSortKey
): EvaluatedTrendCluster[] {
  const evaluated = clusters.map(evaluateClusterGrowth);
  return evaluated.sort((a, b) => {
    if (sortKey === "composite") {
      return b.compositeScore - a.compositeScore || b.cluster.total_score - a.cluster.total_score;
    }
    if (sortKey === "base") {
      return b.cluster.total_score - a.cluster.total_score;
    }
    return b.growth[sortKey] - a.growth[sortKey] || b.compositeScore - a.compositeScore;
  });
}

export function formatClustersForThinkTankPrompt(
  clusters: TopicCluster[],
  limit = 10
): string {
  if (!clusters || clusters.length === 0) {
    return "（当前暂无五维趋势聚类数据，建议先在情报雷达重算聚类）";
  }
  const ranked = sortEvaluatedClusters(clusters, "composite").slice(0, limit);
  return ranked
    .map((ev, idx) => {
      const c = ev.cluster;
      const g = ev.growth;
      const topLabels = ev.topGoals.map((id) => GROWTH_GOAL_MAP[id].label).join("+");
      return (
        `${idx + 1}. [${c.window_stage}|${c.category}|跨${c.platform_count}平台|综合${ev.compositeScore}] ${c.title}\n` +
        `   态势五维(总${c.total_score.toFixed(0)}): 共振${c.scores.resonance.toFixed(0)}/增速${c.scores.velocity.toFixed(0)}/情绪${c.scores.emotion.toFixed(0)}/蓝海${c.scores.blue_ocean.toFixed(0)}/契合${c.scores.fit.toFixed(0)}\n` +
        `   五高潜能(总${g.growth_total.toFixed(0)}·主攻${topLabels}): 收藏${g.save}/点赞${g.like}/流量${g.traffic}/转发${g.share}/共鸣${g.empathy}`
      );
    })
    .join("\n");
}
