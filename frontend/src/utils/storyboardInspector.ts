import type { TopicBrief } from "../types/api";
import {
  countSpokenChars,
  estimateSpokenDurationSec,
  maxSafeCharsForSlot,
  recommendedSlotSecForLine,
} from "./narrativeScriptEngine";
import {
  normalizeDirectorShotsTimeline,
  type DirectorShot,
  type VideoCastMode,
} from "./videoStudioPromptBuilder";

export type ReviewDimensionId =
  | "fact_logic"
  | "spoken_naturalness"
  | "transition_flow";

export interface ReviewDimensionMeta {
  id: ReviewDimensionId;
  shortLabel: string;
  label: string;
  goal: string;
  color: string;
  bgTint: string;
}

export const REVIEW_DIMENSION_META: Record<ReviewDimensionId, ReviewDimensionMeta> = {
  fact_logic: {
    id: "fact_logic",
    shortLabel: "审查一 · 事实与一致",
    label: "审查一：事实逻辑与内部一致性",
    goal: "抓出与事实矛盾、前后自相矛盾、台词与画面/花字不匹配的问题",
    color: "#2563eb",
    bgTint: "rgba(37, 99, 235, 0.08)",
  },
  spoken_naturalness: {
    id: "spoken_naturalness",
    shortLabel: "审查二 · 人类口语",
    label: "审查二：人类讲话逻辑（口语自然度）",
    goal: "检测是否像真人在镜头前说的话，清除书面语、AI腔、语境违和与超字截断",
    color: "#d97706",
    bgTint: "rgba(217, 119, 6, 0.09)",
  },
  transition_flow: {
    id: "transition_flow",
    shortLabel: "审查三 · 分镜过渡",
    label: "审查三：分镜过渡的自然流畅性",
    goal: "判断相邻镜头在视觉景别、动作顺接与叙事节奏上的衔接是否自然合理",
    color: "#059669",
    bgTint: "rgba(5, 150, 105, 0.09)",
  },
};

export interface StoryboardIssue {
  id: string;
  shotNo: number; // 0 means global / full-script level
  pairWithShotNo?: number;
  dimension: ReviewDimensionId;
  severity: "error" | "warn";
  title: string;
  detail: string;
  suggestion: string;
  source: "local" | "deepseek";
}

export interface DimensionAuditSummary {
  dimension: ReviewDimensionId;
  score: number;
  errorCount: number;
  warnCount: number;
  status: "pass" | "warn" | "fail";
  summary: string;
}

export interface StoryboardInspectionReport {
  overallScore: number;
  grade: "S" | "A" | "B" | "C";
  dimensions: Record<ReviewDimensionId, DimensionAuditSummary>;
  issues: StoryboardIssue[];
  shotIssueCount: Record<number, { errors: number; warns: number }>;
  coreEntities: string[];
  entityCoveragePct: number;
  totalDurationSec: number;
  totalSpokenChars: number;
}

export type LocalRegenDirective =
  | "more_spoken"
  | "tighten_pacing"
  | "fix_visual_match"
  | "smooth_transition";

const AI_CLICHE_PATTERNS: Array<{ pattern: RegExp; phrase: string; tip: string }> = [
  { pattern: /算笔?真账|真实经济账|剥开情绪外壳/g, phrase: "算账外壳套话", tip: "删除泛化财经套话，直接切入本话题具体事件与人情/事实矛盾" },
  { pattern: /底层逻辑|核心本质|本质上来说|归根结底/g, phrase: "书面分析腔", tip: "改为口语大白话，例如「说白了」「最扎心的是」「关键就看这一点」" },
  { pattern: /综上所述|由此可见|总而言之|不难发现|值得注意的是/g, phrase: "论文/报告总结腔", tip: "去掉总结连接词，直接抛出结论或反问观众" },
  { pattern: /不可否认|毋庸置疑|显而易见|从某种意义上/g, phrase: "AI 翻译/公文腔", tip: "用日常说话语气替代，例如「其实谁都明白」「换做你我也会犹豫」" },
  { pattern: /维度拆解|全链路|生态位|赋能|抓手|闭环|颗粒度/g, phrase: "互联网黑话", tip: "换成具体动作或普通人能听懂的场景词" },
  { pattern: /驱动风向的力量|折射出|背后隐藏着巨大/g, phrase: "宏大空洞套话", tip: "落地到具体当事人的利益或观众切身感受" },
  { pattern: /不仅如此.*而且|与此同时/g, phrase: "书面关联词", tip: "拆成短句，口播改用「更离谱的是」「结果呢」「还有个细节」" },
];

const TOPIC_STOPWORDS = new Set([
  "的", "了", "在", "是", "被", "与", "和", "及", "对", "将", "把", "就", "都", "也", "要",
  "如何", "为何", "什么", "怎么", "背后", "最新", "回应", "引发", "热议", "曝光", "今日",
  "男子", "女子", "网友", "大家", "普通人", "一个", "这个", "那个", "其实", "真的", "我们",
  "他们", "自己", "因为", "所以", "但是", "如果", "可以", "应该", "需要", "已经", "正在",
]);

function extractTopicEntities(brief: TopicBrief): string[] {
  const title = (brief.topic_title || "").trim();
  if (!title) return [];
  const rawTokens: string[] = [];
  // English / alphanumeric terms (e.g., AI, GPT, DeepSeek, iPhone)
  const enMatches = title.match(/[A-Za-z][A-Za-z0-9.+-]{1,16}/g) || [];
  for (const t of enMatches) rawTokens.push(t);

  // Extract meaningful Chinese chunks split by punctuation / common particles
  const zhParts = title
    .replace(/[【】\[\]（）()《》“”"'：:，,。！？!?、\-—|\/]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const part of zhParts) {
    const segs = part.split(/[的了是在被与和把就都要后前中上]/).filter(Boolean);
    for (const seg of segs) {
      const clean = seg.replace(/[^\u4e00-\u9fff0-9]/g, "");
      if (clean.length >= 2 && clean.length <= 6 && !TOPIC_STOPWORDS.has(clean)) {
        rawTokens.push(clean);
      } else if (clean.length > 6) {
        // Take leading 2-4 char chunks as key phrases
        rawTokens.push(clean.slice(0, 4));
        rawTokens.push(clean.slice(-3));
      }
    }
  }

  const dedup: string[] = [];
  for (const tok of rawTokens) {
    if (TOPIC_STOPWORDS.has(tok)) continue;
    if (!dedup.some((x) => x.toLowerCase() === tok.toLowerCase())) {
      dedup.push(tok);
    }
    if (dedup.length >= 6) break;
  }
  return dedup;
}

function getShotText(sh: DirectorShot): string {
  return (sh.dialogue || []).map((d) => d.line).join(" ").trim();
}

function getShotSpeaker(sh: DirectorShot): string {
  return sh.dialogue?.[0]?.speaker?.trim() || "主理人";
}

function bigrams(text: string): Set<string> {
  const clean = text.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "").toLowerCase();
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function bigramOverlap(a: string, b: string): number {
  const ba = bigrams(a);
  const bb = bigrams(b);
  if (ba.size === 0 || bb.size === 0) return 0;
  let inter = 0;
  for (const g of ba) {
    if (bb.has(g)) inter += 1;
  }
  return inter / Math.min(ba.size, bb.size);
}

function detectFramingBucket(cameraZh: string, cameraEn: string): string {
  const text = `${cameraZh} ${cameraEn}`.toLowerCase();
  if (/特写|大特写|extreme close|close-?up|眼神/.test(text)) return "closeup";
  if (/反打|过肩|over-the-shoulder|reverse/.test(text)) return "ots_reverse";
  if (/全景|远景|宽景|wide shot|establishing/.test(text)) return "wide";
  if (/俯拍|仰拍|低机位|low angle|high angle/.test(text)) return "angle";
  if (/中近景|半身|中景|medium/.test(text)) return "medium";
  return "other";
}

function hasGenericVisualOnly(visualZh: string): boolean {
  const clean = visualZh.trim();
  if (clean.length < 10) return true;
  return /^(主理人|镜头|画面)(对着镜头|在演播室|自然)?(说话|口播|讲述|介绍)。?$/.test(clean);
}

export function inspectStoryboard(
  brief: TopicBrief,
  rawShots: DirectorShot[],
  castMode: VideoCastMode
): StoryboardInspectionReport {
  const shots = normalizeDirectorShotsTimeline(rawShots);
  const issues: StoryboardIssue[] = [];
  let seq = 1;
  const pushIssue = (item: Omit<StoryboardIssue, "id" | "source">) => {
    issues.push({ ...item, id: `local_${seq++}`, source: "local" });
  };

  const entities = extractTopicEntities(brief);
  const allSpoken = shots.map(getShotText).join(" ");
  const openingSpoken = shots.slice(0, 2).map(getShotText).join(" ");

  // =========================================================================
  // 审查一：事实逻辑与内部一致性
  // =========================================================================
  const matchedEntities = entities.filter((e) =>
    allSpoken.toLowerCase().includes(e.toLowerCase())
  );
  const entityCoveragePct =
    entities.length > 0 ? Math.round((matchedEntities.length / entities.length) * 100) : 100;

  if (entities.length >= 2 && entityCoveragePct < 50) {
    const missing = entities.filter(
      (e) => !allSpoken.toLowerCase().includes(e.toLowerCase())
    );
    pushIssue({
      shotNo: 0,
      dimension: "fact_logic",
      severity: "error",
      title: `全片缺少核心事实词（覆盖率 ${entityCoveragePct}%）`,
      detail: `原题关键实体「${missing.slice(0, 4).join("、")}」未在口播台词中明确出现，容易显得泛泛而谈或偏离原事件。`,
      suggestion: "在前 2 镜明确说出具体事件主体与核心矛盾词，避免用模糊代词替代原题事实。",
    });
  }

  if (entities.length > 0 && !entities.some((e) => openingSpoken.toLowerCase().includes(e.toLowerCase()))) {
    pushIssue({
      shotNo: 1,
      dimension: "fact_logic",
      severity: "warn",
      title: "开场前 2 镜未直接点明原题事实主体",
      detail: `第 1–2 镜台词尚未出现「${entities.slice(0, 3).join(" / ")}」等主题核心词，观众前 6 秒可能摸不着头脑。`,
      suggestion: "第 1 镜用一句大白话把具体事儿点透，再抛悬念或反问。",
    });
  }

  // Check per-shot fact/visual/on-screen alignment & internal consistency
  const speakerSet = new Set<string>();
  for (const sh of shots) {
    const line = getShotText(sh);
    const speaker = getShotSpeaker(sh);
    speakerSet.add(speaker);

    if (!line) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "fact_logic",
        severity: "error",
        title: `第 ${sh.shotNo} 镜台词为空`,
        detail: "当前分镜没有有效口播台词，会导致配音与对口型空白。",
        suggestion: "补充 10–18 字贴合当前节拍的自然口语台词，或删除冗余分镜。",
      });
    }

    if (hasGenericVisualOnly(sh.visualZh)) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "fact_logic",
        severity: "warn",
        title: `第 ${sh.shotNo} 镜画面描述过于空泛，与台词绑定弱`,
        detail: `画面描述「${sh.visualZh || "空"}」缺少神态、动作或场景细节，生成画面容易与台词脱节。`,
        suggestion: "补充与本句台词情绪对应的具体眼神、手势或环境元素描述。",
      });
    }

    // Check if visualEn contains CJK characters (breaks zero-pixel-text rule for Veo/Flow)
    if (/[\u4e00-\u9fff]/.test(sh.visualEn || "")) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "fact_logic",
        severity: "error",
        title: `第 ${sh.shotNo} 镜英文画面词混入中文字符`,
        detail: "英文 visualEn 中包含汉字，移交 Google Flow / Sora 时极易在画面 pixels 内渲染出乱码错字。",
        suggestion: "将 visualEn 中的中文改写为纯英文视觉动作描述，汉字只保留在后期字幕与花字栏。",
      });
    }

    // Check onScreenText length & mismatch
    const ost = (sh.onScreenText || "").trim();
    if (ost.length > 14) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "fact_logic",
        severity: "warn",
        title: `第 ${sh.shotNo} 镜顶部花字偏长（${ost.length} 字）`,
        detail: `花字「${ost}」过长会遮挡构图并与底部字幕信息打架。`,
        suggestion: "压缩为 4–10 字核心提炼词，与本镜台词重点呼应。",
      });
    }

    // Check numeric/factual contradiction heuristics: exaggerated unverified claims
    if (/100%|绝对不可能|所有人都在|必看无疑|全网震惊/.test(line)) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "fact_logic",
        severity: "warn",
        title: `第 ${sh.shotNo} 镜存在绝对化/夸大表述风险`,
        detail: `台词「${line}」含绝对化断言，易与事实边界冲突或触发平台限流。`,
        suggestion: "改为基于已知事实的克制表达，用具体细节代替绝对词。",
      });
    }
  }

  if (castMode === "solo_host" && speakerSet.size > 1) {
    pushIssue({
      shotNo: 0,
      dimension: "fact_logic",
      severity: "warn",
      title: `单人口播模式下出现多个不同说话人（${Array.from(speakerSet).join(" / ")}）`,
      detail: "出镜设定为单人口播，但分镜内说话人称不一致，移交视频模型易导致换人换脸。",
      suggestion: "将全片说话人统一为同一主理人，或将出镜模式切换为「双人对话访谈」。",
    });
  }

  // =========================================================================
  // 审查二：人类讲话逻辑（口语自然度）
  // =========================================================================
  for (const sh of shots) {
    const line = getShotText(sh);
    if (!line) continue;

    // 1. AI cliche / written-report phrasing detection
    for (const rule of AI_CLICHE_PATTERNS) {
      const m = line.match(rule.pattern);
      if (m) {
        pushIssue({
          shotNo: sh.shotNo,
          dimension: "spoken_naturalness",
          severity: "error",
          title: `第 ${sh.shotNo} 镜检出${rule.phrase}（「${m[0]}」）`,
          detail: `原句「${line}」带有明显书面报告腔或模板套话，真人面对镜头不会这样说话。`,
          suggestion: rule.tip,
        });
      }
    }

    // 2. Breathless long clause without pause
    const longestClause = line
      .split(/[，。！？；：、,.!?;:\s]+/)
      .reduce((max, seg) => Math.max(max, countSpokenChars(seg)), 0);
    if (longestClause >= 16) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "spoken_naturalness",
        severity: "warn",
        title: `第 ${sh.shotNo} 镜单句过长缺少停顿气口（连续 ${longestClause} 字）`,
        detail: `「${line}」中间缺少逗号或短句切分，口播朗读容易喘不过气、显生硬。`,
        suggestion: "拆成两句短口语（每句 6–10 字），符合真人自然停顿节奏。",
      });
    }

    // 3. Spoken pacing vs clip duration (anti-cutoff)
    const maxSafe = maxSafeCharsForSlot(sh.durationSec);
    const estSec = estimateSpokenDurationSec(line);
    const margin = Number((sh.durationSec - estSec).toFixed(1));
    if (sh.spokenChars > maxSafe || margin < 0.5) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "spoken_naturalness",
        severity: "error",
        title: `第 ${sh.shotNo} 镜台词超字（${sh.spokenChars} 字 / ${sh.durationSec}s 镜安全上限 ${maxSafe} 字）`,
        detail: `预计需 ${estSec}s 才能念完，当前镜头仅 ${sh.durationSec}s，极易出现话没说完就被硬截断或语速过快不自然。`,
        suggestion:
          sh.durationSec < 8
            ? `将该镜时长调至 ${Math.min(8, recommendedSlotSecForLine(line, 5, 8))}s，或精简台词至 ${maxSafe} 字以内。`
            : `精简台词至 ${maxSafe} 字以内，或拆成相邻两镜来自然讲完。`,
      });
    } else if (sh.spokenChars > 0 && sh.spokenChars <= 5 && sh.durationSec >= 7) {
      pushIssue({
        shotNo: sh.shotNo,
        dimension: "spoken_naturalness",
        severity: "warn",
        title: `第 ${sh.shotNo} 镜词少时长偏长（仅 ${sh.spokenChars} 字却占 ${sh.durationSec}s）`,
        detail: "说完后会出现 3 秒以上冷场停顿，拖慢短视频节奏。",
        suggestion: "把本镜时长调短到 5s，或补充半句情绪承接词。",
      });
    }
  }

  // =========================================================================
  // 审查三：分镜过渡的自然流畅性
  // =========================================================================
  if (shots.length >= 2) {
    let sameFramingRun = 1;
    let sameSpeakerRun = 1;
    const durations = new Set<number>(shots.map((s) => s.durationSec));

    for (let i = 1; i < shots.length; i++) {
      const prev = shots[i - 1];
      const curr = shots[i];
      const prevLine = getShotText(prev);
      const currLine = getShotText(curr);

      // 1. Narrative repetition between adjacent shots
      const overlap = bigramOverlap(prevLine, currLine);
      if (overlap >= 0.48 && prevLine.length >= 8 && currLine.length >= 8) {
        pushIssue({
          shotNo: curr.shotNo,
          pairWithShotNo: prev.shotNo,
          dimension: "transition_flow",
          severity: "warn",
          title: `第 ${prev.shotNo} → ${curr.shotNo} 镜台词语义重复度偏高（${Math.round(overlap * 100)}%）`,
          detail: `上一镜「${prevLine}」与本镜「${currLine}」存在重复复述，叙事没有向前推进。`,
          suggestion: "删去重复表述，让后一镜顺着上一镜的落点推进到新事实、冲突或反问。",
        });
      }

      // 2. Visual framing monotony (3+ consecutive identical camera framing buckets)
      const prevFrame = detectFramingBucket(prev.cameraZh, prev.cameraEn);
      const currFrame = detectFramingBucket(curr.cameraZh, curr.cameraEn);
      if (prevFrame === currFrame && prevFrame !== "other") {
        sameFramingRun += 1;
        if (sameFramingRun === 3) {
          pushIssue({
            shotNo: curr.shotNo,
            pairWithShotNo: prev.shotNo,
            dimension: "transition_flow",
            severity: "warn",
            title: `第 ${curr.shotNo - 2}–${curr.shotNo} 镜连续 3 镜景别雷同`,
            detail: "相邻多镜保持完全相同的机位景别，视觉上容易产生跳跃感（Jump Cut）或呆板单调。",
            suggestion: "在中间穿插景别切换（如中景切近景微推、或切换侧面反打/细节特写）形成视觉呼吸。",
          });
        }
      } else {
        sameFramingRun = 1;
      }

      // 3. Dual dialogue shot-reverse-shot balance
      if (castMode === "dual_dialogue") {
        if (getShotSpeaker(prev) === getShotSpeaker(curr)) {
          sameSpeakerRun += 1;
          if (sameSpeakerRun >= 3) {
            pushIssue({
              shotNo: curr.shotNo,
              pairWithShotNo: prev.shotNo,
              dimension: "transition_flow",
              severity: "warn",
              title: `双人模式第 ${curr.shotNo - 2}–${curr.shotNo} 镜连续由同一人发言`,
              detail: "双人对话长时间单人连讲会削弱正反打互动节奏。",
              suggestion: "中间插入搭档一句 6–10 字的自然追问或反驳，让镜头自然正反打切换。",
            });
          }
        } else {
          sameSpeakerRun = 1;
        }
      }

      // 4. Empty or mechanical transition description
      if (!prev.transition || prev.transition.trim().length < 3) {
        pushIssue({
          shotNo: prev.shotNo,
          pairWithShotNo: curr.shotNo,
          dimension: "transition_flow",
          severity: "warn",
          title: `第 ${prev.shotNo} → ${curr.shotNo} 镜缺少衔接说明`,
          detail: "未说明上一镜动作/情绪如何过渡到下一镜，视频模型易出现硬切跳轴。",
          suggestion: "明确动作顺接、眼神引导或反打切镜方式。",
        });
      }
    }

    // 5. Mechanical identical duration across all shots
    if (shots.length >= 5 && durations.size === 1) {
      pushIssue({
        shotNo: 0,
        dimension: "transition_flow",
        severity: "warn",
        title: `全片 ${shots.length} 镜全部为单一固定时长（${shots[0].durationSec}s）`,
        detail: "所有镜头等长像幻灯片，缺少“开场紧凑→核心展开→结尾利落”的叙事呼吸起伏。",
        suggestion: "根据每镜台词长度微调为 5–8s 错落排布，开场与反转镜稍短更抓人。",
      });
    }
  }

  // Ending CTA / closing check
  if (shots.length >= 2) {
    const lastShot = shots[shots.length - 1];
    const lastLine = getShotText(lastShot);
    if (lastLine && !/[？?！!]|评论区|怎么看|你会|站哪边|收藏|转发|提醒/.test(lastLine)) {
      pushIssue({
        shotNo: lastShot.shotNo,
        dimension: "transition_flow",
        severity: "warn",
        title: `末镜（第 ${lastShot.shotNo} 镜）收尾略显平淡`,
        detail: `结尾台词「${lastLine}」缺少自然留白反问或互动落点，观众看完容易直接划走。`,
        suggestion: "结尾用一句贴合本话题的站队反问或实用提醒自然收束。",
      });
    }
  }

  // Score calculation per dimension
  const calcDimension = (dim: ReviewDimensionId): DimensionAuditSummary => {
    const list = issues.filter((x) => x.dimension === dim);
    const errors = list.filter((x) => x.severity === "error").length;
    const warns = list.filter((x) => x.severity === "warn").length;
    const score = Math.max(42, Math.min(100, 100 - errors * 14 - warns * 6));
    const status: "pass" | "warn" | "fail" =
      errors > 0 || score < 72 ? "fail" : warns > 0 || score < 88 ? "warn" : "pass";
    const summary =
      errors === 0 && warns === 0
        ? "本地初检通过，建议进一步用 deepseek-flash 做语义级深度复核"
        : `检出 ${errors} 项必改问题、${warns} 项优化建议`;
    return {
      dimension: dim,
      score,
      errorCount: errors,
      warnCount: warns,
      status,
      summary,
    };
  };

  const factDim = calcDimension("fact_logic");
  const spokenDim = calcDimension("spoken_naturalness");
  const transDim = calcDimension("transition_flow");

  const overallScore = Math.round(
    factDim.score * 0.36 + spokenDim.score * 0.34 + transDim.score * 0.3
  );
  const grade: "S" | "A" | "B" | "C" =
    overallScore >= 90 ? "S" : overallScore >= 80 ? "A" : overallScore >= 68 ? "B" : "C";

  const shotIssueCount: Record<number, { errors: number; warns: number }> = {};
  for (const sh of shots) {
    shotIssueCount[sh.shotNo] = { errors: 0, warns: 0 };
  }
  for (const iss of issues) {
    if (iss.shotNo > 0 && shotIssueCount[iss.shotNo]) {
      if (iss.severity === "error") shotIssueCount[iss.shotNo].errors += 1;
      else shotIssueCount[iss.shotNo].warns += 1;
    }
  }

  return {
    overallScore,
    grade,
    dimensions: {
      fact_logic: factDim,
      spoken_naturalness: spokenDim,
      transition_flow: transDim,
    },
    issues,
    shotIssueCount,
    coreEntities: entities,
    entityCoveragePct,
    totalDurationSec: shots.reduce((s, x) => s + x.durationSec, 0),
    totalSpokenChars: shots.reduce((s, x) => s + x.spokenChars, 0),
  };
}

/** 本地单镜定向改写（无 Key 时也能即时给出一版更合规的替代分镜） */
export function regenerateSingleShotLocally(
  brief: TopicBrief,
  shots: DirectorShot[],
  targetIndex: number,
  directive: LocalRegenDirective
): DirectorShot[] {
  const next = shots.map((s) => ({
    ...s,
    dialogue: s.dialogue.map((d) => ({ ...d })),
  }));
  const target = next[targetIndex];
  if (!target) return normalizeDirectorShotsTimeline(next);

  const entities = extractTopicEntities(brief);
  const keyFocus = entities[0] || brief.topic_title.slice(0, 10);
  const origLine = getShotText(target);
  const speaker = getShotSpeaker(target);
  const tone = target.dialogue?.[0]?.tone || "自然真诚口播";

  let newLine = origLine;
  let newDuration = target.durationSec;
  let newCameraZh = target.cameraZh;
  let newVisualZh = target.visualZh;
  let newTransition = target.transition;

  if (directive === "more_spoken") {
    newLine = origLine
      .replace(/算笔?真账|真实经济账|剥开情绪外壳/g, "")
      .replace(/底层逻辑|核心本质|本质上来说|归根结底/g, "说白了")
      .replace(/综上所述|由此可见|总而言之|不难发现/g, "所以你看")
      .replace(/不可否认|毋庸置疑|显而易见/g, "其实大家都清楚")
      .replace(/值得注意的是|与此同时/g, "还有个细节")
      .replace(/维度拆解|全链路|赋能|抓手/g, "关键点")
      .replace(/[：:]/g, "，")
      .replace(/，{2,}/g, "，")
      .trim();
    if (!newLine || newLine === origLine) {
      newLine =
        targetIndex === 0
          ? `刷到「${keyFocus}」这事，你第一反应是不是也懵了？`
          : targetIndex === shots.length - 1
            ? `换做是你遇到「${keyFocus}」，你会怎么选？评论区聊聊。`
            : `说白了，这事最拧巴的地方，恰恰就在「${keyFocus}」上。`;
    }
  } else if (directive === "tighten_pacing") {
    const budget = maxSafeCharsForSlot(Math.min(8, Math.max(5, target.durationSec)));
    const clauses = origLine
      .split(/[，。！？；：、]/)
      .map((c) => c.trim())
      .filter(Boolean);
    let compact = "";
    for (const c of clauses) {
      const candidate = compact ? `${compact}，${c}` : c;
      if (countSpokenChars(candidate) <= budget) {
        compact = candidate;
      } else {
        break;
      }
    }
    newLine = compact ? `${compact.replace(/[，、]$/, "")}。` : origLine.slice(0, budget);
    newDuration = recommendedSlotSecForLine(newLine, 5, 8);
  } else if (directive === "fix_visual_match") {
    if (!origLine.includes(keyFocus) && keyFocus.length <= 6 && targetIndex <= 2) {
      newLine = `回到「${keyFocus}」本身，${origLine.replace(/^[，。]/, "")}`;
    }
    const maxBudget = maxSafeCharsForSlot(8);
    if (countSpokenChars(newLine) > maxBudget) {
      newLine = newLine.slice(0, maxBudget);
    }
    newDuration = recommendedSlotSecForLine(newLine, 5, 8);
    newVisualZh = `${speaker}神态贴合「${target.beat}」情绪，在讲述「${keyFocus}」关键细节时自然抬手微倾身体，眼神直视镜头增强说服力。`;
  } else if (directive === "smooth_transition") {
    const prev = targetIndex > 0 ? next[targetIndex - 1] : null;
    const prevBucket = prev ? detectFramingBucket(prev.cameraZh, prev.cameraEn) : "wide";
    if (prevBucket === "closeup") {
      newCameraZh = "中景自然舒展机位（带自然手势空间，缓解前镜压迫感）";
    } else if (prevBucket === "medium") {
      newCameraZh = "中近景缓慢微推（随情绪转折聚焦眼神表情）";
    } else {
      newCameraZh = "半身中景平视机位（自然对话视角）";
    }
    if (prev) {
      prev.transition = "顺着上一句情绪落点与手势方向，平滑切入下一景别承接";
    }
    newTransition =
      targetIndex < shots.length - 1
        ? "话尾眼神自然微顿，以动作与语义悬念顺滑带入下一镜"
        : "保持自然微笑与眼神交流 0.8s 留白收尾";
  }

  target.dialogue = [{ speaker, tone, line: newLine }];
  target.durationSec = newDuration;
  target.cameraZh = newCameraZh;
  target.visualZh = newVisualZh;
  target.transition = newTransition;

  return normalizeDirectorShotsTimeline(next);
}
