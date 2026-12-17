import type {
  ChannelAdaptation,
  ComicEpisode,
  DeepThinkResult,
  RawItem,
  TopicBrief,
} from "../types/api";
import { buildScopedMarkdown } from "./aiHandoffBuilder";
import { researchTopicFacts, type FactDossier } from "./factResearcher";
import { callUnifiedLlmJson } from "./llmClient";
import {
  NARRATIVE_ARCHETYPE_META,
  countSpokenChars,
  detectNarrativeArchetype,
  normalizeSpokenSentence,
  recommendedSlotSecForLine,
} from "./narrativeScriptEngine";

export interface UnifiedBriefRequest {
  cluster_id?: number | null;
  item_hashes?: string[];
  custom_topic?: string;
  persona?: string;
  custom_instruction?: string;
  source_notes?: string;
  prefetched_dossier?: FactDossier | null;
  content_formats?: string[];
  target_channels?: string[];
  comic_episodes?: number;
}

function asStringArray(val: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(val)) return fallback;
  const cleaned = val
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned : fallback;
}

function buildSourceContext(
  topicTitle: string,
  items: RawItem[],
  dossier: FactDossier
): string {
  const sections: string[] = [`核心选题：${topicTitle}`];

  if (dossier.rawNotesText && dossier.sufficiency !== "headline_only") {
    sections.push(
      `\n【Stage 1 已查证实证事实台账（来源：${dossier.researchProvider} · 充分度：${dossier.sufficiency}）】`,
      dossier.rawNotesText.slice(0, 4200)
    );
  } else {
    sections.push(
      "\n【实证充分度提醒：headline_only】",
      "当前仅获取到热榜标题，暂未抓取到该事件的最新通稿全文或具体数值。请基于公开权威背景说明该议题的核心关注框架，并在 unverified_claims 与 fact_anchor 中明确标注「待核实具体官方数据」，严禁编造具体数字，也绝不要用空洞的“两派网友争吵”来凑分镜！"
    );
  }

  if (items.length > 0) {
    const itemLines = items.slice(0, 6).map((it, idx) => {
      const hasRealSummary =
        it.summary &&
        it.summary.trim() &&
        it.summary.trim() !== it.title.trim() &&
        !/^(微博热搜|今日头条热榜|抖音热度值|抖音爆款视频)/.test(it.summary.trim());
      return `${idx + 1}. [${it.platform} | ${it.category} | 热度 ${Math.round(it.hot_score)}] ${it.title}${
        hasRealSummary ? `\n   摘要：${it.summary.trim().slice(0, 200)}` : ""
      }`;
    });
    sections.push("\n【关联热榜条目】", ...itemLines);
  }

  return sections.join("\n");
}

function normalizeStoryboard(raw: unknown, fallbackHook: string): DeepThinkResult["wechat_video"]["storyboard"] {
  const arr = Array.isArray(raw) ? raw : [];
  let cursor = 0;
  const normalized: DeepThinkResult["wechat_video"]["storyboard"] = [];

  for (const item of arr.slice(0, 8)) {
    const obj = (item || {}) as Record<string, unknown>;
    const rawVoice = String(obj.voiceover || obj.line || "").trim();
    if (!rawVoice) continue;
    const voiceover = normalizeSpokenSentence(rawVoice);
    const dur = recommendedSlotSecForLine(voiceover, 5, 8);
    const start = cursor;
    cursor += dur;
    const dataOverlay = String(obj.data_overlay || obj.subtitle_highlight || "").trim();
    normalized.push({
      time_range: `${start}-${cursor}s`,
      beat_type: String(obj.beat_type || "").trim() || undefined,
      fact_anchor: String(obj.fact_anchor || "").trim() || undefined,
      data_overlay: dataOverlay || undefined,
      visual_cue:
        String(obj.visual_cue || "").trim() ||
        "主理人中近景自然出镜口播，神态沉稳清晰，背景干净柔和。",
      voiceover,
      subtitle_highlight:
        dataOverlay ||
        voiceover.replace(/[，。！？]/g, " ").trim().slice(0, 16),
    });
  }

  if (normalized.length >= 3) return normalized;
  const line = normalizeSpokenSentence(fallbackHook);
  const dur = recommendedSlotSecForLine(line, 5, 8);
  return [
    {
      time_range: `0-${dur}s`,
      beat_type: "核心事实开场",
      visual_cue: "主理人近景直视镜头，自然清晰切入核心事实。",
      voiceover: line,
      subtitle_highlight: line.slice(0, 16),
    },
  ];
}

export async function generateBriefWithUnifiedLlm(
  payload: UnifiedBriefRequest,
  matchedItems: RawItem[],
  resolvedTopicTitle: string
): Promise<{ brief: TopicBrief; fallbackNotice?: string }> {
  const topicTitle = resolvedTopicTitle.trim() || "DAVYLAB 热点深度选题";
  const persona = payload.persona?.trim() || "DAVYLAB 理性深度观察者";
  const formats =
    payload.content_formats && payload.content_formats.length > 0
      ? payload.content_formats
      : ["微信公众号文章"];
  const channels =
    payload.target_channels && payload.target_channels.length > 0
      ? payload.target_channels
      : ["微信"];
  const epCount = Math.max(1, Math.min(4, payload.comic_episodes || 3));
  const needStickers = formats.includes("微信贴图");
  const needComic = formats.includes("单篇漫画") || formats.includes("系列漫画");

  const dossier =
    payload.prefetched_dossier ||
    (await researchTopicFacts({
      topicTitle,
      matchedItems,
      userSourceNotes: payload.source_notes,
    }));

  const archetype = detectNarrativeArchetype(
    topicTitle,
    [
      dossier.summaryOverview,
      ...dossier.coreHighlights,
      ...matchedItems.map((i) => `${i.title} ${i.summary || ""}`),
    ].filter(Boolean),
    matchedItems[0]?.category || ""
  );
  const archetypeMeta = NARRATIVE_ARCHETYPE_META[archetype];
  const isFactFirstReport = Boolean(archetypeMeta.factFirstNoForcedDebate);
  const sourceContext = buildSourceContext(topicTitle, matchedItems, dossier);

  const storyboardBeatGuidance = isFactFirstReport
    ? [
        "【本选题属于「政策/成绩单/事实拆解」类，分镜结构强制遵循“先摆事实、讲数据，再谈影响与思考”】",
        "- 第 1 镜（数据/核心锚点）：直接用成绩单或事件里最硬核的 1 个真实数字或里程碑开场，绝不说“刷到了吗”“网上吵翻了”。",
        "- 第 2 镜（核心内容一 · 讲清发布了什么）：具体拆解这份成绩单/报告里第 1 项实打实的数据或核心动作。",
        "- 第 3 镜（核心内容二 · 关键落地变化）：具体拆解第 2 项关键政策举措、产业或消费端真实变化。",
        "- 第 4 镜（切身传导 · 和普通人/企业有什么关系）：讲清楚这些变化落在购物、就业、创业、外贸或生活里具体怎么体感。",
        "- 第 5 镜（基于事实的理性观察/延伸思考）：建立在前 4 镜数据和事实基础上，客观指出下一步的真实看点、机会或待考难题——严禁凭空捏造“两派争吵/支持派 vs 反对派”！",
        "- 第 6 镜（务实收尾）：给出明确观察坐标或开放式务实提问。",
      ].join("\n")
    : [
        "【分镜结构强制遵循“先摆事实、讲数据，再讨论分歧”】",
        "- 前 2~3 镜必须先把事件经过、核心证据、关键数字或时间线交代扎实，观众先看懂发生了什么，才配进入观点讨论。",
        "- 第 4~5 镜仅围绕素材里真实存在的分歧、利益关系或规则边界展开讨论，绝不编造虚空站队。",
        "- 最后 1 镜落到普通人可执行的判断参考与自然互动。",
      ].join("\n");

  const systemPrompt = [
    `你是 RADAR 资深调查新闻主编与高信息密度短视频编剧总监。当前账号人设：${persona}。`,
    `题材定位：${archetypeMeta.label}（推荐叙事节奏：${archetypeMeta.beatFlow}）。`,
    "",
    "【第一性业务原则：先摆事实、讲数据，才有后续解读与讨论】",
    "1. 信息密度红线：观众看你的视频必须获得真实信息增量（例如这份成绩单到底包含哪几项内容、具体增长了多少、落地了什么政策），绝不允许脱离具体内容空谈模式、空喊口号。",
    "2. 彻底禁止伪造“两派争吵”：如果实证台账中不存在激烈的阵营对立，严禁强行编造“一派叫好、一派唱衰”“网友吵翻了”“站队讨论”等垃圾模板！任何延伸讨论或挑战分析，都必须锚定在前面已经摆出的具体数据与事实之上。",
    "3. 严禁 AI 套话：禁用「底层逻辑、算笔真账、剥开情绪外壳、综上所述、不可否认、归根结底、值得注意的是、维度拆解、赋能、抓手、闭环、引发深思」。",
    "4. 事实严谨红线：只引用【实证事实台账】与素材中真实存在的数字、政策名、机构和案例，绝不凭空编造数字；台账缺失的数据一律写入 unverified_claims。",
    "5. 分镜防截断与数据分工：wechat_video.storyboard 必须输出 5~6 镜；每镜 voiceover 控制在 12~22 个中文口播字（对应 5~8 秒自然语速，讲人话结论），同时用 data_overlay 给出 6~16 字的屏幕数据花字卡（把精准数字/政策名词打在屏幕上，口播与花字互补），每镜必须写明 beat_type 与 fact_anchor（本镜依据的具体事实/数据）。",
    "6. 画面描述（visual_cue）只写人物神态、景别、动作与实景/资料画面意象，不要求 AI 生图渲染中文长字。",
    "7. 必须返回合法、完整的纯 JSON 对象（不要输出 Markdown 解释文字）。",
    "",
    storyboardBeatGuidance,
  ].join("\n");

  const schemaGuide = {
    fact_check: {
      confirmed_facts: ["4~6条严格基于实证台账的核心事实与具体内容（优先含数字、主体、具体举措）"],
      unverified_claims: ["1~2条当前报道未披露或需持续核实的边界说明"],
      timeline: ["2~4条事件/政策推进关键时间节点"],
    },
    emotion_insight: {
      dominant_emotions: ["2~3个真实受众关注情绪（如：期待/务实关注/好奇）"],
      audience_pain_points: ["3条受众最想搞懂的具体问题（如：封关一年到底带来了哪些实际变化？）"],
      debate_axes: isFactFirstReport
        ? ["0~2条基于事实的真实看点对照（例如：短期红利 vs 长期产业承接；若无明显争议可只给1条或留空，严禁硬编两派互喷）"]
        : ["1~3组素材中真实存在的关注焦点或分歧点"],
      golden_quotes: ["3句信息密度高、有数据支撑或切中要害的口语金句"],
    },
    deep_logic: {
      core_essence: "用 1~2 句人话讲透这份成绩单/事件最核心的事实结论与现实意义",
      underlying_drivers: ["3条背后的真实产业、政策或经济驱动力"],
      contrarian_angles: [
        { angle_title: "差异化深度视角标题", thesis: "基于真实事实的具体论点（50~90字）", target_audience: "最易获益/共鸣的人群" },
      ],
    },
    wechat_mp: {
      title_candidates: ["5个不同风格的爆款备选标题（数据直击/干货拆解/切身利益/对比视角/实用指南）"],
      core_thesis: "文章核心立意（60~100字，必须落到具体事实与价值）",
      outline: [{ heading: "小节标题（先摆数据与事实，再做拆解与研判）", key_points: ["具体数据/事实论据1", "展开要点2"] }],
      evidence_cards: ["3~4条带具体数据或政策名称的实证论据卡"],
      cover_prompt: "适配 2.35:1 公众号头图的英文视觉提示词（不含文字）",
    },
    wechat_video: {
      hook_3s: "前3秒高信息量开场句（12~22字，优先用核心数据或最实在的变化切入）",
      duration_target: "约 38–48 秒（5–6 镜 · 先摆事实讲数据）",
      storyboard: [
        {
          time_range: "0-7s",
          beat_type: "数据锚点 / 核心内容 / 落地举措 / 切身影响 / 理性延伸 / 务实收尾",
          fact_anchor: "本镜直接引用的具体数据、指标或事实条目（写明来源/内容）",
          data_overlay: "屏幕高亮数据花字卡（6~16字，如：零关税税目扩至6600+项）",
          visual_cue: "具体景别+人物表情动作+光影（无画面内嵌长文字）",
          voiceover: "真人自然口语台词（12~22字，讲清事实与人话含义）",
          subtitle_highlight: "后期花字重点（6~16字）",
        },
      ],
      pinned_comment_cta: "基于前文具体事实的务实置顶互动提问（不硬挑站队骂战）",
      share_trigger: "自然利他转发指令（如：转给关注海南机会/做外贸的朋友）",
    },
    channel_matrix: [
      {
        channel: "微信 / 抖音 / 小红书 / X 等（严格对应目标渠道）",
        format_spec: "适配形式规格",
        title_or_hook: "渠道专属标题或首屏钩子",
        body_outline: "120~220字包含具体数据与核心内容的渠道初稿",
        hashtags: ["#标签1", "#标签2", "#标签3"],
        posting_tip: "发布时间、封面或置顶互动建议",
      },
    ],
    ...(needStickers
      ? {
          wechat_stickers: {
            post_title: "≤16字小绿书主标题",
            title_candidates: ["≤16字备选标题1", "≤16字备选标题2", "≤16字备选标题3"],
            post_caption: "120~180字带核心数据的微信公众号贴图配文",
            hashtags: ["#标签1", "#标签2", "#标签3"],
            cards: [
              { emotion: "首图数据封面", caption_text: "卡片核心事实短句（≤14字）", visual_focus: "画面视觉隐喻描述" },
            ],
          },
        }
      : {}),
    ...(needComic
      ? {
          comic_episodes: [
            {
              episode_title: "单话标题",
              hook: "本话核心看点",
              panels: [
                { shot_type: "景别", dialogue: "人物对白", narration: "简短事实旁白", visual_desc: "画面动作描述" },
              ],
              cliffhanger: "结尾收束或下一话预告",
            },
          ],
        }
      : {}),
  };

  const userPrompt = [
    sourceContext,
    "",
    `目标产出形态：${formats.join("、")}`,
    `目标分发渠道：${channels.join("、")}`,
    payload.custom_instruction?.trim()
      ? `用户附加战术与修订要求：${payload.custom_instruction.trim()}`
      : "",
    "",
    "请严格基于上述【实证事实台账】按以下 JSON 结构返回完整结果（wechat_video.storyboard 给 5~6 镜，每镜必须先讲清楚具体内容/数据再延伸，每镜包含 beat_type / fact_anchor / data_overlay，voiceover 控制 12~22 字）：",
    JSON.stringify(schemaGuide, null, 2),
  ]
    .filter(Boolean)
    .join("\n");

  const { data: raw, meta } = await callUnifiedLlmJson<Record<string, any>>({
    systemPrompt,
    userPrompt,
    tier: "fast",
    temperature: 0.4,
  });

  const nowIso = new Date().toISOString();
  const shortTopic = topicTitle.slice(0, 18);
  const realLinks = Array.from(
    new Set([
      ...dossier.sources.map((s) => s.url),
      ...matchedItems.map((i) => i.url),
    ])
  )
    .filter((u): u is string => Boolean(u && u.startsWith("http")))
    .slice(0, 10);

  const factRaw = raw.fact_check || {};
  const emoRaw = raw.emotion_insight || {};
  const logicRaw = raw.deep_logic || {};
  const mpRaw = raw.wechat_mp || {};
  const vidRaw = raw.wechat_video || {};

  const fallbackFacts =
    dossier.coreHighlights.length > 0
      ? dossier.coreHighlights
      : matchedItems.length > 0
        ? matchedItems.slice(0, 5).map((i) => `[${i.platform}] ${i.title}`)
        : [`围绕「${topicTitle}」的公开信息正在持续更新。`];

  const hook3s = normalizeSpokenSentence(
    String(vidRaw.hook_3s || `聊到「${shortTopic}」，最容易被忽略的是这一点。`)
  );
  const storyboard = normalizeStoryboard(vidRaw.storyboard, hook3s);
  const totalSec = storyboard.reduce((sum, seg) => {
    const parts = seg.time_range.replace(/s/g, "").split("-");
    const d = Number(parts[1]) - Number(parts[0]);
    return sum + (Number.isFinite(d) && d > 0 ? d : recommendedSlotSecForLine(seg.voiceover, 5, 8));
  }, 0);

  const contrarianAngles = Array.isArray(logicRaw.contrarian_angles)
    ? logicRaw.contrarian_angles
        .slice(0, 4)
        .map((a: any) => ({
          angle_title: String(a?.angle_title || "差异化观察视角").trim(),
          thesis: String(a?.thesis || "").trim(),
          target_audience: String(a?.target_audience || "核心关注人群").trim(),
        }))
        .filter((a: any) => a.thesis)
    : [];

  const outline = Array.isArray(mpRaw.outline)
    ? mpRaw.outline
        .slice(0, 5)
        .map((sec: any, idx: number) => ({
          heading: String(sec?.heading || `第 ${idx + 1} 部分`).trim(),
          key_points: asStringArray(sec?.key_points, ["结合事实展开核心分析"]),
        }))
    : [
        {
          heading: "一、事件核心脉络",
          key_points: asStringArray(factRaw.confirmed_facts, fallbackFacts).slice(0, 3),
        },
      ];

  const rawChannels: ChannelAdaptation[] = Array.isArray(raw.channel_matrix)
    ? raw.channel_matrix
        .map((c: any) => ({
          channel: String(c?.channel || "").trim(),
          format_spec: String(c?.format_spec || c?.format_tag || "图文/短视频").trim(),
          title_or_hook: String(c?.title_or_hook || c?.title || c?.hook || topicTitle).trim(),
          body_outline: String(c?.body_outline || c?.body_draft || "").trim(),
          hashtags: asStringArray(c?.hashtags, [`#${shortTopic.replace(/\s+/g, "")}`, "#DAVYLAB"]),
          posting_tip: String(c?.posting_tip || c?.cta || "欢迎在评论区留下你的看法。").trim(),
        }))
        .filter((c: ChannelAdaptation) => Boolean(c.channel && c.body_outline))
    : [];

  const channelMatrix: ChannelAdaptation[] = channels.map((ch) => {
    const found = rawChannels.find(
      (c) => c.channel.includes(ch) || ch.includes(c.channel)
    );
    if (found) return { ...found, channel: ch };
    return {
      channel: ch,
      format_spec: ch === "抖音" ? "口播短视频（9:16）" : ch === "小红书" ? "3:4 图文卡" : "深度图文/短视频",
      title_or_hook: asStringArray(mpRaw.title_candidates, [topicTitle])[0],
      body_outline: String(logicRaw.core_essence || mpRaw.core_thesis || topicTitle).trim(),
      hashtags: [`#${shortTopic.replace(/\s+/g, "")}`, "#热点拆解", "#DAVYLAB"],
      posting_tip: String(vidRaw.pinned_comment_cta || "你怎么看这件事？评论区聊聊。").trim(),
    };
  });

  const stickerRaw = raw.wechat_stickers || {};
  const fit16 = (s: string) => {
    const t = s.trim();
    return t.length <= 16 ? t : `${t.slice(0, 15)}…`;
  };
  const stickerTitles = asStringArray(stickerRaw.title_candidates, [
    asStringArray(mpRaw.title_candidates, [topicTitle])[0],
    hook3s,
    `${shortTopic.slice(0, 10)}：看懂关键点`,
  ]).map(fit16);
  const stickerMainTitle = fit16(String(stickerRaw.post_title || stickerTitles[0] || shortTopic));
  const rawCards = Array.isArray(stickerRaw.cards) ? stickerRaw.cards : [];
  const defaultCardSpecs = [
    { emotion: "首图引流封面", caption_text: stickerMainTitle, visual_focus: shortTopic },
    { emotion: "核心事实卡片", caption_text: "30秒看懂关键事实", visual_focus: "Verified facts timeline" },
    { emotion: "核心矛盾卡片", caption_text: String(logicRaw.core_essence || "看清关键分歧").slice(0, 14), visual_focus: "Contrast comparison" },
    { emotion: "实操判断清单", caption_text: "3条普通人判断标准", visual_focus: "Clean 3-step checklist" },
    { emotion: "金句收尾引流", caption_text: "收藏转发 · 评论区见", visual_focus: "Closing editorial quote" },
  ];
  const stickers = defaultCardSpecs.map((def, idx) => {
    const card = rawCards[idx] as Record<string, unknown> | undefined;
    const cap = String(card?.caption_text || def.caption_text).trim().slice(0, 18);
    const emo = String(card?.emotion || def.emotion).trim();
    const focus = String(card?.visual_focus || def.visual_focus).trim();
    return {
      index: idx + 1,
      emotion: emo,
      caption_text: cap,
      visual_prompt: `High-CTR WeChat editorial photo-post card ${idx + 1} (3:4 vertical, 1080x1440), minimalist Swiss editorial style, deep navy & warm ivory with refined accent, visual focus: ${focus}, crisp whitespace, subtle 'By DAVYLAB' footer`,
      spec: idx === 0 ? "1080×1440 (3:4 竖版封面)" : "1080×1440 (3:4 竖版内页)",
    };
  });

  const rawComicEps = Array.isArray(raw.comic_episodes) ? raw.comic_episodes : [];
  const comicEpisodes: ComicEpisode[] = Array.from({ length: epCount }, (_, idx) => {
    const ep = rawComicEps[idx] as Record<string, any> | undefined;
    const rawPanels = Array.isArray(ep?.panels) ? ep.panels : [];
    const panels =
      rawPanels.length >= 2
        ? rawPanels.slice(0, 4).map((p: any, pIdx: number) => ({
            panel_no: pIdx + 1,
            shot_type: String(p?.shot_type || `第 ${pIdx + 1} 格`).trim(),
            visual_prompt: `Comic panel ${pIdx + 1} (3:4): ${String(p?.visual_desc || shortTopic).trim()}, French ligne-claire editorial comic, By DAVYLAB`,
            dialogue: String(p?.dialogue || "").trim(),
            narration: String(p?.narration || "").trim(),
          }))
        : [
            {
              panel_no: 1,
              shot_type: "中景 · 引入",
              visual_prompt: `Comic panel 1 (3:4): Davy introducing '${shortTopic}', French ligne-claire editorial style`,
              dialogue: `“${hook3s}”`,
              narration: archetypeMeta.label,
            },
            {
              panel_no: 2,
              shot_type: "特写 · 分歧",
              visual_prompt: `Comic panel 2 (3:4): Mimi reacting to key debate of '${shortTopic}', clean editorial comic`,
              dialogue: `“${asStringArray(emoRaw.audience_pain_points, ["这件事到底怎么看？"])[0]}”`,
              narration: asStringArray(emoRaw.debate_axes, ["回归真实事实"])[0],
            },
            {
              panel_no: 3,
              shot_type: "俯拍 · 核心洞察",
              visual_prompt: `Comic panel 3 (3:4): Davy pointing out the key boundary of '${shortTopic}', minimalist comic`,
              dialogue: `“${String(logicRaw.core_essence || "").slice(0, 34)}”`,
              narration: contrarianAngles[0]?.angle_title || "穿透表层看关键",
            },
            {
              panel_no: 4,
              shot_type: "定格 · 互动收尾",
              visual_prompt: `Comic panel 4 (3:4): Davy smiling with 'By DAVYLAB' stamp`,
              dialogue: `“${String(vidRaw.pinned_comment_cta || "评论区聊聊你的判断")}”`,
              narration: "By DAVYLAB",
            },
          ];
    return {
      episode_no: idx + 1,
      episode_title: String(
        ep?.episode_title ||
          `第 ${idx + 1} 话：${contrarianAngles[idx % Math.max(1, contrarianAngles.length)]?.angle_title || shortTopic}`
      ).trim(),
      hook: String(ep?.hook || hook3s).trim(),
      panels,
      cliffhanger: String(
        ep?.cliffhanger ||
          (idx + 1 < epCount ? "下一话继续拆解更关键的隐藏变量。" : "你更支持哪一方？评论区见。")
      ).trim(),
    };
  });

  const result: DeepThinkResult = {
    fact_check: {
      confirmed_facts: asStringArray(factRaw.confirmed_facts, fallbackFacts),
      unverified_claims: asStringArray(factRaw.unverified_claims, [
        dossier.sufficiency === "headline_only"
          ? "当前仅基于热点标题生成，建议在创作工坊补充原文通稿或点击「联网查证」获取完整数据。"
          : "部分细分口径数据仍以官方正式公报为准。",
      ]),
      timeline: asStringArray(factRaw.timeline, [
        `${nowIso.slice(0, 10)} 公开报道与数据进入重点关注窗口`,
      ]),
      source_links: realLinks,
      key_metrics: dossier.keyMetrics.length > 0 ? dossier.keyMetrics : undefined,
      evidence_sufficiency: dossier.sufficiency,
      research_provider: dossier.researchProvider,
    },
    emotion_insight: {
      dominant_emotions: asStringArray(emoRaw.dominant_emotions, ["务实关注", "期待", "好奇"]),
      audience_pain_points: asStringArray(emoRaw.audience_pain_points, [
        `受众想快速看懂「${shortTopic}」具体包含哪些核心内容与真实数据`,
      ]),
      debate_axes: asStringArray(
        emoRaw.debate_axes,
        isFactFirstReport ? [] : ["各方重点关注与现实落地之间的差异"]
      ),
      golden_quotes: asStringArray(emoRaw.golden_quotes, [hook3s]),
    },
    deep_logic: {
      core_essence: String(
        logicRaw.core_essence || `围绕「${topicTitle}」的讨论，本质是事实边界与切身预期之间的错位。`
      ).trim(),
      underlying_drivers: asStringArray(logicRaw.underlying_drivers, [
        "公开信息不对称放大了情绪化解读",
      ]),
      contrarian_angles:
        contrarianAngles.length > 0
          ? contrarianAngles
          : [
              {
                angle_title: `回到事实本身看「${shortTopic}」`,
                thesis: String(logicRaw.core_essence || topicTitle).trim(),
                target_audience: "理性吃瓜与深度内容受众",
              },
            ],
    },
    wechat_mp: {
      title_candidates: asStringArray(mpRaw.title_candidates, [
        `${topicTitle}：真正关键的不是表面热闹`,
      ]),
      core_thesis: String(mpRaw.core_thesis || logicRaw.core_essence || topicTitle).trim(),
      outline,
      evidence_cards: asStringArray(mpRaw.evidence_cards, fallbackFacts.slice(0, 3)),
      cover_prompt: String(
        mpRaw.cover_prompt ||
          `Minimalist editorial magazine cover metaphor for '${shortTopic}', deep navy & warm ivory, 2.35:1, zero text`
      ).trim(),
    },
    wechat_video: {
      hook_3s: hook3s,
      duration_target: `约 ${totalSec} 秒（${storyboard.length} 镜 · AI 实测口播防截断）`,
      storyboard,
      pinned_comment_cta: String(
        vidRaw.pinned_comment_cta || "换成是你，你会怎么判断？评论区聊聊。"
      ).trim(),
      share_trigger: String(
        vidRaw.share_trigger || "转给关心这件事的朋友，一起理性看看关键细节。"
      ).trim(),
    },
    wechat_stickers: {
      pack_theme: `「${shortTopic.slice(0, 10)}」微信公众号贴图组图（5 张 3:4 竖版引流卡）`,
      post_title: stickerMainTitle,
      title_candidates: stickerTitles,
      post_caption: String(
        stickerRaw.post_caption ||
          `${logicRaw.core_essence || topicTitle}\n\n划动查看 5 张核心拆解卡，评论区聊聊你的真实看法。`
      ).trim(),
      hashtags: asStringArray(stickerRaw.hashtags, [
        `#${shortTopic.replace(/\s+/g, "").slice(0, 12)}`,
        "#热点深度观察",
        "#DAVYLAB",
      ]),
      art_style:
        "微信公众号贴图（小绿书）极简杂志编辑风 · 3:4 竖版 (1080×1440px)，深海蓝/暖白留白排版，底部统一 By DAVYLAB 落款",
      brand_mark: "By DAVYLAB",
      stickers,
    },
    comic_series: {
      series_title: `《雷达观察局》漫画：${shortTopic}`,
      is_series: epCount > 1,
      art_style: "法式清线 + 暖白纸张肌理，3:4 竖版四格兼容，By DAVYLAB 落款",
      character_sheet: "主角 Davy（深蓝风衣、圆框眼镜）；搭档 Mimi（珊瑚橙卫衣）。保持服设与画风统一。",
      episodes: comicEpisodes,
    },
    channel_matrix: channelMatrix,
  };

  const totalSpoken = storyboard.reduce((acc, s) => acc + countSpokenChars(s.voiceover), 0);
  const researchTag =
    dossier.researchProvider === "gemini_google_search"
      ? "联网实证:GoogleSearch"
      : dossier.researchProvider === "edge_news_rss"
        ? "联网实证:公开新闻"
        : dossier.researchProvider === "hybrid"
          ? "联网+原文实证"
          : dossier.researchProvider === "user_provided"
            ? "原文实证"
            : "仅标题·待补数据";
  const totalCost = meta.estimatedUsd + (dossier.estimatedUsd || 0);
  const brief: TopicBrief = {
    id: Date.now(),
    topic_title: topicTitle,
    cluster_id: payload.cluster_id ?? null,
    item_hashes: payload.item_hashes || [],
    persona,
    custom_instruction: payload.custom_instruction || "",
    engine_mode: "llm_direct",
    model_used: `${meta.providerUsed}:${meta.modelUsed} · ${researchTag}（${totalSpoken}字·$${totalCost.toFixed(4)}）`,
    result,
    markdown_output: "",
    created_at: nowIso,
  };
  brief.markdown_output = buildScopedMarkdown(brief, formats, channels);

  const combinedNotice = [dossier.notice, meta.fallbackNotice].filter(Boolean).join(" ｜ ") || undefined;
  return { brief, fallbackNotice: combinedNotice };
}
