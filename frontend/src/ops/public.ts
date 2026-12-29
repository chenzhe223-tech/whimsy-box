import { editorial } from "./editorial";
import type { RawItem } from "../types/api";
import { evaluateItemViralProfile } from "../utils/viralEngine";
import { classify, rank, weights, channels } from "./model";
export function angles(i: RawItem, topic: string) {
  const subject = i.title.slice(0, 32);
  const audience: Record<string, string> = {
    消费科技: "设备适配、升级成本与替代方案",
    "AI 效率": "实际工作流、免费额度与使用限制",
    财经商业: "家庭账单、政策范围与生效时间",
    职场采购: "采购预算、合同条件与隐性成本",
    旅行航空: "出行时间、费用及行程限制",
    公共议题: "受影响人群、时间线与可核实变化",
  };
  return [
    subject + "｜核对原始发布，列明新变化与尚待确认的信息",
    subject + "｜从" + audience[topic] + "切入，比较前后差异和反例",
    subject + "｜把" + audience[topic] + "整理成可核对的清单",
    subject + "｜首期讲背景，次期追踪" + audience[topic] + "，标注更新日期",
  ];
}

export function publicFeed(items: RawItem[]) {
  const seen = new Set<string>();
  const opportunities = items
    .filter((i) => {
      const k = i.title.replace(/\s/g, "");
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((i) => {
      const topic = classify(i.title),
        { scores: s } = evaluateItemViralProfile(i);
      const r = rank(
        i.title,
        [s.like, s.share, s.save, s.reach],
        topic,
        channels[0],
        [],
        weights,
        [],
      );
      const options = angles(i, topic);
      return {
        id: i.item_hash,
        title: i.title,
        source: i.url,
        platform: i.platform,
        topic,
        score: r.value,
        minutes: r.minutes,
        angle: options[r.urgent ? 0 : r.intent ? 2 : 1],
        options,
        research: editorial(i,"","待定","综合经营"),
      };
    })
    .sort((a, b) => b.score - a.score);
  return {
    "handoff-v3": opportunities
      .slice(0, 5)
      .flatMap((r) =>
        ["INKORA", "WorldToon", "Vibe Studio", "KNOWA", "LinkR"].map(
          (target) => ({
            schema: "davylab.radar.brief.v3",
            topicId: r.id,
            workId: r.id + "|" + target,
            title: r.title,
            source: r.source,
            angle: r.angle,
            target,
            goal: "综合经营",
            task: [r.research.instruction,r.research.stage,r.research.excerpt].join("\n"),
            research:r.research,
            brand: "By DAVYLAB",
          }),
        ),
      ),
    opportunities,
    "daily-picks": opportunities.slice(0, 5),
    angles: opportunities.map(({ id, title, options }) => ({
      id,
      title,
      options,
    })),
    "content-plan": opportunities
      .slice(0, 1)
      .map((r) => ({ ...r, format: channels[0], budget: 60 })),
  };
}
