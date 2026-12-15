import { getApiBase } from "../api/client";
import type { TopicBrief } from "../types/api";
import {
  NARRATIVE_ARCHETYPE_META,
  countSpokenChars,
  inferArchetypeForBrief,
  recommendedSlotSecForLine,
  type NarrativeStyleSelection,
} from "./narrativeScriptEngine";
import {
  REVIEW_DIMENSION_META,
  type ReviewDimensionId,
  type StoryboardInspectionReport,
  type StoryboardIssue,
} from "./storyboardInspector";
import {
  normalizeDirectorShotsTimeline,
  type DirectorShot,
  type VideoCastMode,
} from "./videoStudioPromptBuilder";
import { VIRAL_GOAL_META, type ViralGoalId } from "./viralEngine";

const DEEPSEEK_CONFIG_STORAGE_KEY = "meridian_deepseek_review_cfg_v1";

export const DEEPSEEK_MODEL_PRESETS = [
  { id: "deepseek-flash", label: "deepseek-flash（默认首选 · 极速三维审查）" },
  { id: "deepseek-chat", label: "deepseek-chat（DeepSeek V3 官方标准）" },
  { id: "deepseek-reasoner", label: "deepseek-reasoner（DeepSeek R1 深度推理）" },
] as const;

export interface DeepSeekReviewConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  useEdgeProxyFallback: boolean;
}

export interface DeepSeekRevisedShot {
  shotNo: number;
  beat: string;
  durationSec: number;
  speaker: string;
  tone: string;
  line: string;
  onScreenText: string;
  cameraZh: string;
  visualZh: string;
  transition: string;
  change_reason: string;
  changedFields: string[];
}

export interface DeepSeekReviewResult {
  modelUsed: string;
  reviewedAt: string;
  scores: {
    fact_logic: number;
    spoken_naturalness: number;
    transition_flow: number;
    overall: number;
  };
  review_summary: string;
  dimension_verdicts: Record<ReviewDimensionId, string>;
  issues: StoryboardIssue[];
  revised_shots: DeepSeekRevisedShot[];
  rawText?: string;
}

export interface DeepSeekReviewRequestContext {
  brief: TopicBrief;
  shots: DirectorShot[];
  castMode: VideoCastMode;
  narrativeStyle: NarrativeStyleSelection;
  viralPriority: ViralGoalId[];
  localReport: StoryboardInspectionReport;
  userNote?: string;
  focusShotNo?: number | null;
}

export function loadDeepSeekReviewConfig(): DeepSeekReviewConfig {
  const defaults: DeepSeekReviewConfig = {
    apiKey: "",
    model: "deepseek-flash",
    baseUrl: "https://api.deepseek.com/v1",
    useEdgeProxyFallback: true,
  };
  try {
    if (typeof window === "undefined") return defaults;
    const raw = localStorage.getItem(DEEPSEEK_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DeepSeekReviewConfig>;
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : "deepseek-flash",
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim().replace(/\/+$/, "")
          : "https://api.deepseek.com/v1",
      useEdgeProxyFallback:
        typeof parsed.useEdgeProxyFallback === "boolean"
          ? parsed.useEdgeProxyFallback
          : true,
    };
  } catch {
    return defaults;
  }
}

export function saveDeepSeekReviewConfig(cfg: DeepSeekReviewConfig): void {
  try {
    if (typeof window === "undefined") return;
    localStorage.setItem(
      DEEPSEEK_CONFIG_STORAGE_KEY,
      JSON.stringify({
        apiKey: cfg.apiKey.trim(),
        model: cfg.model.trim() || "deepseek-flash",
        baseUrl: (cfg.baseUrl.trim() || "https://api.deepseek.com/v1").replace(/\/+$/, ""),
        useEdgeProxyFallback: Boolean(cfg.useEdgeProxyFallback),
      })
    );
  } catch {
    // ignore storage error
  }
}

export function buildDeepSeekReviewMessages(ctx: DeepSeekReviewRequestContext): {
  systemPrompt: string;
  userPrompt: string;
} {
  const distilled = inferArchetypeForBrief(ctx.brief, ctx.narrativeStyle || "auto");
  const archetypeMeta = NARRATIVE_ARCHETYPE_META[distilled.archetype];
  const normalizedShots = normalizeDirectorShotsTimeline(ctx.shots);
  const castLabel =
    ctx.castMode === "dual_dialogue"
      ? "双人对话访谈（正反打交替）"
      : ctx.castMode === "cinematic_narration"
        ? "电影感剧情旁白"
        : "单人出镜口播";

  const systemPrompt = [
    "你是千万播放级中文短视频总导演、资深口播台词编剧与分镜逻辑审校总监。",
    "你的任务是对给定短视频分镜脚本进行严格、专业的三大维度复核，并直接输出可直接用于拍摄/AI视频生成（Google Flow / 即梦可灵 / Sora / Codex）的精修分镜 JSON。",
    "",
    "【必须严格执行三大专业审查标准】",
    "1. 审查一：事实逻辑与内部一致性（dimension: fact_logic）",
    "   - 目标：抓出台词或分镜描述中与原始事实矛盾、前后自相矛盾、台词与画面/花字不匹配的问题。",
    "   - 红线：严禁编造原素材中不存在的案件细节、数字或结论；严禁偷换主体或把关键词改错（如把“网红”误改为“网虫”）；检查每镜 visualZh、onScreenText 与台词内容是否真正对应；确保前后镜立场、时间线、条件逻辑自洽。",
    "",
    "2. 审查二：人类讲话逻辑 / 口语自然度（dimension: spoken_naturalness）",
    "   - 目标：检测台词是否“像真人在镜头前说的话”，而不是书面语、AI腔、论文报告体或不合语境的表达。",
    "   - 红线：彻底删除“底层逻辑、算笔真账、剥开情绪外壳、综上所述、不可否认、归根结底、值得注意的是、维度拆解、赋能、抓手、引发深思”等 AI 套话与书面连接词；改成短句、带自然停顿和真实情绪温度的大白话。",
    "   - 时长防截断红线：单镜时长只能为 5–8 秒（整数）；按自然语速 3.1 字/秒并预留 1.5 秒首尾气口，5s 镜≤11字、6s 镜≤14字、7s 镜≤17字、8s 镜≤20字（纯中文口播字数），绝不能超字导致AI视频截断！",
    "",
    "3. 审查三：分镜过渡的自然流畅性（dimension: transition_flow）",
    "   - 目标：判断相邻镜头之间的切换是否在视觉景别、动作顺接、叙事节奏上合理，而非仅仅“有没有写转场词”。",
    "   - 红线：检查相邻两镜（Shot N → Shot N+1）景别不能呆板雷同（如中景→近景微推→细节/反打形成视觉呼吸），动作和眼神方向要能顺接；上一镜抛出的悬念、疑问或情绪落点，下一镜第一句必须自然“接话”，避免各说各话或原地复述；单镜时长要随节奏错落有致。",
    "",
    "【严格输出协议】",
    "你必须且只能输出一个合法 JSON 对象（不要包含 Markdown 围栏以外的任何多余解释），格式如下：",
    "{",
    '  "scores": { "fact_logic": 0-100, "spoken_naturalness": 0-100, "transition_flow": 0-100, "overall": 0-100 },',
    '  "review_summary": "一句直击要害的总评（<=50字）",',
    '  "dimension_verdicts": {',
    '    "fact_logic": "审查一结论（<=45字）",',
    '    "spoken_naturalness": "审查二结论（<=45字）",',
    '    "transition_flow": "审查三结论（<=45字）"',
    "  },",
    '  "issues": [',
    "    {",
    '      "shotNo": 1,',
    '      "pairWithShotNo": 2,',
    '      "dimension": "fact_logic | spoken_naturalness | transition_flow",',
    '      "severity": "error | warn",',
    '      "title": "问题简述（<=24字）",',
    '      "detail": "具体哪里违背事实/像AI腔/过渡断裂（<=70字）",',
    '      "suggestion": "可执行修改建议（<=60字）"',
    "    }",
    "  ],",
    '  "revised_shots": [',
    "    {",
    '      "shotNo": 1,',
    '      "beat": "节拍标签",',
    '      "durationSec": 6,',
    '      "speaker": "说话人",',
    '      "tone": "具体情绪语气",',
    '      "line": "精修后真人口语台词（严控单镜字数不超预算）",',
    '      "onScreenText": "4-10字顶部花字",',
    '      "cameraZh": "具体景别与运镜（与前后镜形成自然视觉切换）",',
    '      "visualZh": "与本句台词严格匹配的画面神态/动作/场景描述",',
    '      "transition": "本镜如何以视觉/动作/语义顺滑过渡到下一镜",',
    '      "change_reason": "简述本镜为何这样修改（若无需修改填“本镜已达标，保持原版”）"',
    "    }",
    "  ]",
    "}",
  ].join("\n");

  const compactShots = normalizedShots.map((sh) => ({
    shotNo: sh.shotNo,
    timeRange: sh.timeRange,
    durationSec: sh.durationSec,
    spokenChars: sh.spokenChars,
    beat: sh.beat,
    speaker: sh.dialogue?.[0]?.speaker || "主理人",
    tone: sh.dialogue?.[0]?.tone || "自然口播",
    line: (sh.dialogue || []).map((d) => d.line).join(" "),
    onScreenText: sh.onScreenText,
    cameraZh: sh.cameraZh,
    visualZh: sh.visualZh,
    transition: sh.transition,
  }));

  const localAlerts = ctx.localReport.issues.slice(0, 10).map((iss) => ({
    shotNo: iss.shotNo,
    dimension: iss.dimension,
    severity: iss.severity,
    title: iss.title,
  }));

  const viralOrderText = ctx.viralPriority
    .map((g, i) => `P${i + 1} ${VIRAL_GOAL_META[g]?.label || g}`)
    .join(" → ");

  const focusSection = ctx.focusShotNo
    ? [
        `【本次重点精修范围】用户指定重点重审并重写第 ${ctx.focusShotNo} 镜（同时请核对它与前后相邻镜头的逻辑与过渡衔接，其它未问题分镜在 revised_shots 中可保持原版或微调衔接）。`,
      ]
    : ["【本次复核范围】对全片所有分镜执行三大维度完整审查，并在 revised_shots 中返回完整的精修后全部分镜数组。"];

  const confirmedFacts = (ctx.brief.result?.fact_check?.confirmed_facts || [])
    .slice(0, 4)
    .join("；");
  const unverifiedClaims = (ctx.brief.result?.fact_check?.unverified_claims || [])
    .slice(0, 3)
    .join("；");
  const coreEssence = (ctx.brief.result?.deep_logic?.core_essence || "").slice(0, 260);
  const factContextSummary = [
    confirmedFacts ? `已核实事实：${confirmedFacts}` : "",
    unverifiedClaims ? `待核实/边界提醒：${unverifiedClaims}` : "",
    coreEssence ? `核心洞察：${coreEssence}` : "",
  ]
    .filter(Boolean)
    .join(" ｜ ")
    .slice(0, 520);

  const userPrompt = [
    "请按三大审查标准复核以下短视频分镜脚本，并返回严格 JSON：",
    "",
    `- 原始选题标题：${ctx.brief.topic_title}`,
    `- 账号人设：${ctx.brief.persona || "DAVYLAB 理性深度观察者"}`,
    `- 匹配赛道：${archetypeMeta.label}（叙事弧：${archetypeMeta.beatFlow}）`,
    `- 出镜模式：${castLabel}`,
    `- 爆款目标优先级：${viralOrderText}`,
    factContextSummary ? `- 已知事实与核心洞察摘要：${factContextSummary}` : "",
    ctx.userNote?.trim() ? `- 用户特别修订指令：${ctx.userNote.trim()}` : "",
    "",
    ...focusSection,
    "",
    "【本地规则检查器预检告警】",
    JSON.stringify(localAlerts, null, 2),
    "",
    "【当前待审查分镜脚本 JSON】",
    JSON.stringify(compactShots, null, 2),
  ]
    .filter(Boolean)
    .join("\n");

  return { systemPrompt, userPrompt };
}

/** 供未配置 API Key 时一键复制到 DeepSeek 网页端/App 使用的完整提示词 */
export function buildDeepSeekCopyablePrompt(ctx: DeepSeekReviewRequestContext): string {
  const { systemPrompt, userPrompt } = buildDeepSeekReviewMessages(ctx);
  return [
    "# [MERIDIAN × deepseek-flash 分镜三维专业复核 Prompt]",
    "> 将整段复制发给 DeepSeek（推荐 `deepseek-flash` / DeepSeek V3），把返回的 JSON 粘贴回本页「粘贴导入 DeepSeek 复核 JSON」即可自动展示 Diff 并一键采纳。",
    "",
    "## 系统角色与三大审查标准",
    systemPrompt,
    "",
    "## 待审查脚本上下文",
    userPrompt,
  ].join("\n");
}

function clampScore(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizeDimension(raw: unknown): ReviewDimensionId {
  const s = String(raw || "").toLowerCase();
  if (s.includes("spoken") || s.includes("natural") || s.includes("口语") || s.includes("人类")) {
    return "spoken_naturalness";
  }
  if (s.includes("trans") || s.includes("flow") || s.includes("过渡") || s.includes("衔接")) {
    return "transition_flow";
  }
  return "fact_logic";
}

function extractJsonObjectText(raw: string): string {
  let cleaned = raw.trim();
  // Strip optional reasoning tags like <think>...</think>
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  // Prefer fenced ```json ... ```
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    cleaned = fence[1].trim();
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

export function parseDeepSeekReviewResponse(
  rawText: string,
  originalShots: DirectorShot[],
  modelUsed: string
): DeepSeekReviewResult {
  const jsonSlice = extractJsonObjectText(rawText);
  let parsed: any;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch (err) {
    throw new Error(
      `无法解析 DeepSeek 返回的 JSON，请确认输出为完整 JSON 结构（${err instanceof Error ? err.message : String(err)}）`
    );
  }

  const factScore = clampScore(parsed?.scores?.fact_logic, 82);
  const spokenScore = clampScore(parsed?.scores?.spoken_naturalness, 82);
  const transScore = clampScore(parsed?.scores?.transition_flow, 82);
  const overall = clampScore(
    parsed?.scores?.overall,
    Math.round(factScore * 0.36 + spokenScore * 0.34 + transScore * 0.3)
  );

  const rawIssues: any[] = Array.isArray(parsed?.issues) ? parsed.issues : [];
  const issues: StoryboardIssue[] = rawIssues.map((it, idx) => ({
    id: `ds_${idx + 1}`,
    shotNo: Math.max(0, Math.round(Number(it?.shotNo ?? 0))),
    pairWithShotNo:
      it?.pairWithShotNo != null && Number.isFinite(Number(it.pairWithShotNo))
        ? Math.round(Number(it.pairWithShotNo))
        : undefined,
    dimension: normalizeDimension(it?.dimension),
    severity: String(it?.severity || "").toLowerCase() === "error" ? "error" : "warn",
    title: String(it?.title || "发现待优化点").trim(),
    detail: String(it?.detail || "").trim(),
    suggestion: String(it?.suggestion || "").trim(),
    source: "deepseek",
  }));

  const origByNo = new Map<number, DirectorShot>();
  for (const sh of originalShots) {
    origByNo.set(sh.shotNo, sh);
  }

  const rawRevised: any[] = Array.isArray(parsed?.revised_shots) ? parsed.revised_shots : [];
  const revised_shots: DeepSeekRevisedShot[] = rawRevised.map((r, idx) => {
    const shotNo = Math.max(1, Math.round(Number(r?.shotNo ?? idx + 1)));
    const orig = origByNo.get(shotNo) || originalShots[idx];
    const origLine = orig ? orig.dialogue.map((d) => d.line).join(" ").trim() : "";
    const line = String(r?.line ?? origLine).trim();
    const durationNum = Number(r?.durationSec);
    const durationSec = Number.isFinite(durationNum)
      ? Math.min(8, Math.max(5, Math.round(durationNum)))
      : recommendedSlotSecForLine(line, 5, 8);
    const beat = String(r?.beat || orig?.beat || `第 ${shotNo} 镜`).trim();
    const speaker = String(r?.speaker || orig?.dialogue?.[0]?.speaker || "主理人").trim();
    const tone = String(r?.tone || orig?.dialogue?.[0]?.tone || "自然口播").trim();
    const onScreenText = String(r?.onScreenText ?? orig?.onScreenText ?? "").trim();
    const cameraZh = String(r?.cameraZh ?? orig?.cameraZh ?? "").trim();
    const visualZh = String(r?.visualZh ?? orig?.visualZh ?? "").trim();
    const transition = String(r?.transition ?? orig?.transition ?? "").trim();
    const change_reason = String(r?.change_reason || "按三大审查标准完成口语与过渡精修").trim();

    const changedFields: string[] = [];
    if (orig) {
      if (line !== origLine) changedFields.push("台词");
      if (durationSec !== orig.durationSec) changedFields.push("时长");
      if (onScreenText !== (orig.onScreenText || "").trim()) changedFields.push("花字");
      if (cameraZh !== (orig.cameraZh || "").trim()) changedFields.push("景别运镜");
      if (visualZh !== (orig.visualZh || "").trim()) changedFields.push("画面描述");
      if (transition !== (orig.transition || "").trim()) changedFields.push("镜间过渡");
    } else {
      changedFields.push("新增分镜");
    }

    return {
      shotNo,
      beat,
      durationSec,
      speaker,
      tone,
      line,
      onScreenText,
      cameraZh,
      visualZh,
      transition,
      change_reason,
      changedFields,
    };
  });

  const verdicts: Record<ReviewDimensionId, string> = {
    fact_logic: String(
      parsed?.dimension_verdicts?.fact_logic || REVIEW_DIMENSION_META.fact_logic.goal
    ).trim(),
    spoken_naturalness: String(
      parsed?.dimension_verdicts?.spoken_naturalness ||
        REVIEW_DIMENSION_META.spoken_naturalness.goal
    ).trim(),
    transition_flow: String(
      parsed?.dimension_verdicts?.transition_flow ||
        REVIEW_DIMENSION_META.transition_flow.goal
    ).trim(),
  };

  return {
    modelUsed,
    reviewedAt: new Date().toISOString(),
    scores: {
      fact_logic: factScore,
      spoken_naturalness: spokenScore,
      transition_flow: transScore,
      overall,
    },
    review_summary: String(
      parsed?.review_summary || `已完成三维专业复核，共检出 ${issues.length} 条改进点。`
    ).trim(),
    dimension_verdicts: verdicts,
    issues,
    revised_shots,
    rawText,
  };
}

/** 将 DeepSeek 精修分镜（全片或单镜）安全回灌到 DirectorShot[] 并重算时间轴 */
export function applyDeepSeekRevisions(
  currentShots: DirectorShot[],
  revisedShots: DeepSeekRevisedShot[],
  onlyShotNo?: number
): DirectorShot[] {
  const revisedMap = new Map<number, DeepSeekRevisedShot>();
  for (const r of revisedShots) {
    revisedMap.set(r.shotNo, r);
  }

  const next = currentShots.map((sh) => {
    if (onlyShotNo != null && sh.shotNo !== onlyShotNo) return sh;
    const rev = revisedMap.get(sh.shotNo);
    if (!rev) return sh;
    // Keep clip duration safe for the revised spoken line while respecting DeepSeek's pacing
    const minNeeded = recommendedSlotSecForLine(rev.line, 5, 8);
    const safeDuration =
      countSpokenChars(rev.line) > 0
        ? Math.min(8, Math.max(rev.durationSec, minNeeded))
        : rev.durationSec;

    return {
      ...sh,
      beat: rev.beat || sh.beat,
      durationSec: safeDuration,
      dialogue: [
        {
          speaker: rev.speaker || sh.dialogue?.[0]?.speaker || "主理人",
          tone: rev.tone || sh.dialogue?.[0]?.tone || "自然口播",
          line: rev.line,
        },
      ],
      onScreenText: rev.onScreenText || sh.onScreenText,
      cameraZh: rev.cameraZh || sh.cameraZh,
      visualZh: rev.visualZh || sh.visualZh,
      transition: rev.transition || sh.transition,
    };
  });

  return normalizeDirectorShotsTimeline(next);
}

async function callOpenAiCompatibleChat(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  extraHeaders?: Record<string, string>;
  bodyWrapper?: (payload: Record<string, unknown>) => Record<string, unknown>;
}): Promise<string> {
  const basePayload: Record<string, unknown> = {
    model: params.model,
    temperature: 0.35,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  };
  // Request JSON mode for chat/flash models (reasoner models may reject response_format)
  if (!/reasoner|r1/i.test(params.model)) {
    basePayload.response_format = { type: "json_object" };
  }

  const body = params.bodyWrapper ? params.bodyWrapper(basePayload) : basePayload;
  const resp = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...(params.extraHeaders || {}),
    },
    body: JSON.stringify(body),
  });

  const text = await resp.text();
  if (!resp.ok) {
    let errDetail = text.slice(0, 260);
    try {
      const parsed = JSON.parse(text);
      errDetail = parsed?.error?.message || parsed?.error || errDetail;
    } catch {
      // keep raw text
    }
    if (/model.*not\s*exist|invalid.*model|unknown.*model/i.test(errDetail)) {
      throw new Error(
        `当前网关暂未开放模型「${params.model}」（${errDetail}）。若使用 DeepSeek 官方 Key，请在模型栏切换为 deepseek-chat，或填写支持 deepseek-flash 的兼容网关 Base URL。`
      );
    }
    throw new Error(`HTTP ${resp.status}：${errDetail}`);
  }

  const data = JSON.parse(text);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("模型返回内容为空，请重试。");
  }
  return content;
}

export async function runDeepSeekStoryboardReview(
  ctx: DeepSeekReviewRequestContext,
  cfg: DeepSeekReviewConfig
): Promise<DeepSeekReviewResult> {
  const apiKey = cfg.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      "尚未填写 DeepSeek API Key。请点击「配置 deepseek-flash」填入你的 Key（仅存本机浏览器），或使用「复制三维复核 Prompt」免 Key 复核。"
    );
  }
  const model = cfg.model.trim() || "deepseek-flash";
  const baseUrl = (cfg.baseUrl.trim() || "https://api.deepseek.com/v1").replace(/\/+$/, "");
  const directEndpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`;
  const { systemPrompt, userPrompt } = buildDeepSeekReviewMessages(ctx);

  try {
    const rawText = await callOpenAiCompatibleChat({
      endpoint: directEndpoint,
      apiKey,
      model,
      systemPrompt,
      userPrompt,
    });
    return parseDeepSeekReviewResponse(rawText, ctx.shots, model);
  } catch (directErr) {
    const msg = directErr instanceof Error ? directErr.message : String(directErr);
    // Only fallback to Edge proxy on network / CORS failure, not on 401/400/model errors
    const isNetworkError =
      /failed to fetch|networkerror|load failed|cors/i.test(msg) &&
      cfg.useEdgeProxyFallback;
    const apiBase = getApiBase();
    if (!isNetworkError || !apiBase) {
      throw directErr;
    }

    const proxyUrl = `${apiBase}/api/deepseek/review`;
    const rawText = await callOpenAiCompatibleChat({
      endpoint: proxyUrl,
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      bodyWrapper: (payload) => ({
        ...payload,
        upstream_url: directEndpoint,
      }),
    });
    return parseDeepSeekReviewResponse(rawText, ctx.shots, model);
  }
}
