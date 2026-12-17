import type {
  ChannelAdaptation,
  ComicEpisode,
  DeepThinkResult,
  RawItem,
  TopicBrief,
} from "../types/api";
import { buildScopedMarkdown } from "./aiHandoffBuilder";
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

function buildSourceContext(topicTitle: string, items: RawItem[]): string {
  if (items.length === 0) {
    return `核心选题：${topicTitle}\n（用户自定义命题，未关联多条抓取条目；请仅基于公开常识与清晰推理分析，绝不编造未核实的具体人物、数字或裁判结果。）`;
  }
  const lines = [`核心选题：${topicTitle}`, "", "【已抓取的多平台原始情报】"];
  items.slice(0, 10).forEach((it, idx) => {
    lines.push(
      `${idx + 1}. [${it.platform} | ${it.category} | 热度 ${Math.round(it.hot_score)}] ${it.title}`
    );
    if (it.summary && it.summary.trim() && it.summary.trim() !== it.title.trim()) {
      lines.push(`   摘要：${it.summary.trim().slice(0, 220)}`);
    }
    if (it.url) {
      lines.push(`   链接：${it.url}`);
    }
  });
  return lines.join("\n");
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
    normalized.push({
      time_range: `${start}-${cursor}s`,
      visual_cue:
        String(obj.visual_cue || "").trim() ||
        "主理人中近景自然出镜口播，神态贴合当前句情绪，背景干净柔和。",
      voiceover,
      subtitle_highlight:
        String(obj.subtitle_highlight || "").trim() ||
        voiceover.replace(/[，。！？]/g, " ").trim().slice(0, 14),
    });
  }

  if (normalized.length >= 3) return normalized;
  const line = normalizeSpokenSentence(fallbackHook);
  const dur = recommendedSlotSecForLine(line, 5, 8);
  return [
    {
      time_range: `0-${dur}s`,
      visual_cue: "主理人近景直视镜头自然切入核心冲突，语气温和笃定。",
      voiceover: line,
      subtitle_highlight: line.slice(0, 14),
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

  const archetype = detectNarrativeArchetype(
    topicTitle,
    matchedItems.map((i) => `${i.title} ${i.summary || ""}`),
    matchedItems[0]?.category || ""
  );
  const archetypeMeta = NARRATIVE_ARCHETYPE_META[archetype];
  const sourceContext = buildSourceContext(topicTitle, matchedItems);

  const systemPrompt = [
    `你是 RADAR 全域内容主编与爆款短视频编剧总监。当前账号人设：${persona}。`,
    `题材定位：${archetypeMeta.label}（推荐叙事节奏：${archetypeMeta.beatFlow}）。`,
    "",
    "【硬性创作红线（必须全部遵守）】",
    "1. 严禁 AI 套话与书面空话：彻底禁用「底层逻辑、算笔真账、剥开情绪外壳、综上所述、不可否认、归根结底、值得注意的是、维度拆解、赋能、抓手、闭环、引发深思」等模板词。",
    "2. 事实严格对齐素材：只基于给定情报与常识分析，绝不编造不存在的金额、法院判决、官方通报或虚构人物；未核实细节必须放入 unverified_claims。",
    "3. 短视频口播防截断红线：wechat_video.storyboard 必须输出 5~6 镜，每镜 voiceover 必须像真人在镜头前聊天的大白话，且严格控制在 10~19 个中文口播字以内（对应 5~8 秒单镜，绝不超字截断），相邻镜头语义必须自然承接。",
    "4. 画面描述（visual_cue）只写人物神态、景别变化、真实动作与环境光影，绝不要求画面生成文字/字幕/Logo。",
    "5. 必须返回合法、完整的纯 JSON 对象（不要输出 Markdown 解释文字）。",
  ].join("\n");

  const schemaGuide = {
    fact_check: {
      confirmed_facts: ["3~5条严格基于素材的已证实核心事实"],
      unverified_claims: ["1~2条待核实传闻或需提示观众的边界"],
      timeline: ["2~4条事件推进节点"],
    },
    emotion_insight: {
      dominant_emotions: ["2~3个核心情绪词"],
      audience_pain_points: ["3条具体受众痛点或切身焦虑"],
      debate_axes: ["2~3组真实争议对立点（A vs B）"],
      golden_quotes: ["3句像真实高赞评论或朋友圈可转发的金句（口语化、不端着）"],
    },
    deep_logic: {
      core_essence: "用 1~2 句人话讲透这件事真正的核心矛盾",
      underlying_drivers: ["3条背后的真实动因/利益关系/现实趋势"],
      contrarian_angles: [
        { angle_title: "差异化视角标题", thesis: "具体论点（50~90字）", target_audience: "最易共鸣的人群" },
      ],
    },
    wechat_mp: {
      title_candidates: ["5个不同风格的爆款备选标题（悬念/反常识/痛点/人群点名/实用）"],
      core_thesis: "文章核心立意（60~100字）",
      outline: [{ heading: "小节标题", key_points: ["具体论据或展开要点1", "要点2"] }],
      evidence_cards: ["3条可直接引用的事实/对比论据"],
      cover_prompt: "适配 2.35:1 公众号头图的英文/中文视觉提示词（不含文字）",
    },
    wechat_video: {
      hook_3s: "前3秒抓人开场句（≤18字，直击反差或提问）",
      duration_target: "约 35–48 秒（5–6 镜自然口播）",
      storyboard: [
        {
          time_range: "0-6s",
          visual_cue: "具体景别+人物表情动作+光影（无画面文字）",
          voiceover: "真人自然口语台词（10~19字，讲完留气口）",
          subtitle_highlight: "后期花字关键词（≤14字）",
        },
      ],
      pinned_comment_cta: "引发评论区站队/讨论的置顶互动话术",
      share_trigger: "自然利他转发指令",
    },
    channel_matrix: [
      {
        channel: "微信 / 抖音 / 小红书 / X 等（严格对应目标渠道）",
        format_spec: "适配形式规格",
        title_or_hook: "渠道专属标题或首屏钩子",
        body_outline: "120~200字可直接修改发布的渠道初稿与结构要点",
        hashtags: ["#标签1", "#标签2", "#标签3"],
        posting_tip: "发布时间、封面或置顶互动建议",
      },
    ],
    ...(needStickers
      ? {
          wechat_stickers: {
            post_title: "≤16字小绿书主标题",
            title_candidates: ["≤16字备选标题1", "≤16字备选标题2", "≤16字备选标题3"],
            post_caption: "120~180字微信公众号贴图正文配文",
            hashtags: ["#标签1", "#标签2", "#标签3"],
            cards: [
              { emotion: "首图引流封面", caption_text: "卡片核心短句（≤14字）", visual_focus: "画面视觉隐喻描述" },
            ],
          },
        }
      : {}),
    ...(needComic
      ? {
          comic_episodes: [
            {
              episode_title: "单话标题",
              hook: "本话开篇冲突句",
              panels: [
                { shot_type: "景别", dialogue: "人物对白", narration: "简短旁白", visual_desc: "画面动作描述" },
              ],
              cliffhanger: "结尾悬念或收尾金句",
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
    "请严格按以下 JSON 结构返回完整结果（contrarian_angles 给 3 条，wechat_mp.outline 给 3~4 节，wechat_video.storyboard 给 5~6 镜且每镜 voiceover 严格 10~19 字）：",
    JSON.stringify(schemaGuide, null, 2),
  ]
    .filter(Boolean)
    .join("\n");

  const { data: raw, meta } = await callUnifiedLlmJson<Record<string, any>>({
    systemPrompt,
    userPrompt,
    tier: "fast",
    temperature: 0.55,
  });

  const nowIso = new Date().toISOString();
  const shortTopic = topicTitle.slice(0, 18);
  const realLinks = matchedItems
    .map((i) => i.url)
    .filter((u): u is string => Boolean(u && u.startsWith("http")))
    .slice(0, 8);

  const factRaw = raw.fact_check || {};
  const emoRaw = raw.emotion_insight || {};
  const logicRaw = raw.deep_logic || {};
  const mpRaw = raw.wechat_mp || {};
  const vidRaw = raw.wechat_video || {};

  const fallbackFacts =
    matchedItems.length > 0
      ? matchedItems.slice(0, 5).map((i) => `[${i.platform}] ${i.title}`)
      : [`围绕「${topicTitle}」的讨论正在升温。`];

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
        "部分社媒二次转述细节仍待权威信源进一步核实。",
      ]),
      timeline: asStringArray(factRaw.timeline, [
        `${nowIso.slice(0, 10)} 跨平台热度升温并进入创作讨论窗口`,
      ]),
      source_links: realLinks,
    },
    emotion_insight: {
      dominant_emotions: asStringArray(emoRaw.dominant_emotions, ["关切", "热议", "审慎"]),
      audience_pain_points: asStringArray(emoRaw.audience_pain_points, [
        `普通人面对「${shortTopic}」缺乏清晰判断坐标`,
      ]),
      debate_axes: asStringArray(emoRaw.debate_axes, ["表层情绪立场 vs 现实规则边界"]),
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
  const brief: TopicBrief = {
    id: Date.now(),
    topic_title: topicTitle,
    cluster_id: payload.cluster_id ?? null,
    item_hashes: payload.item_hashes || [],
    persona,
    custom_instruction: payload.custom_instruction || "",
    engine_mode: "llm_direct",
    model_used: `${meta.providerUsed}:${meta.modelUsed}（${totalSpoken}字口播·$${meta.estimatedUsd.toFixed(4)}）`,
    result,
    markdown_output: "",
    created_at: nowIso,
  };
  brief.markdown_output = buildScopedMarkdown(brief, formats, channels);

  return { brief, fallbackNotice: meta.fallbackNotice };
}
