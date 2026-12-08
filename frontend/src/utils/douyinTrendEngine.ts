import type { RawItem } from "../types/api";

export type DouyinDimension = "hot_video" | "hot_word" | "hot_music" | "blue_ocean";

export type DouyinTrack =
  | "AI与硬核科技"
  | "商业与财经"
  | "社会与职场"
  | "影视与文娱"
  | "生活与情感"
  | "好物与消费";

export type LifecycleStage = "blue_ocean" | "rising" | "peak" | "long_tail";

export interface DouyinAnalyzedItem {
  item: RawItem;
  dimension: DouyinDimension;
  track: DouyinTrack;
  lifecycle: LifecycleStage;
  lifecycleLabel: string;
  viralScore: number;
  scoreBreakdown: {
    heat: number;
    resonance: number;
    visualizability: number;
    freshness: number;
  };
  hookType: string;
  recommendedDuration: 30 | 45 | 60;
  recommendedCast: "solo_host" | "dual_dialogue" | "cinematic_narration";
  recommendedCastLabel: string;
  bgmStyle: string;
  openingHook: string;
  whyViral: string;
  crossPlatforms: string[];
}

export interface DouyinTrackStat {
  track: DouyinTrack;
  count: number;
  avgViralScore: number;
  sharePct: number;
  topExample: string;
}

export interface DouyinHookStat {
  hookType: string;
  count: number;
  sharePct: number;
}

export interface DouyinTrendReport {
  generatedAt: string;
  totalAnalyzed: number;
  hotVideos: DouyinAnalyzedItem[];
  hotWords: DouyinAnalyzedItem[];
  hotMusic: DouyinAnalyzedItem[];
  blueOcean: DouyinAnalyzedItem[];
  predictionsTop5: DouyinAnalyzedItem[];
  trackStats: DouyinTrackStat[];
  hookStats: DouyinHookStat[];
  hotKeywords: Array<{ word: string; count: number }>;
  goldenDurationMix: { d30: number; d45: number; d60: number };
  executiveForecast: string;
}

const TRACK_RULES: Array<{ track: DouyinTrack; keywords: string[] }> = [
  {
    track: "AI与硬核科技",
    keywords: [
      "ai", "人工智能", "大模型", "机器人", "具身智能", "deepseek", "openai", "claude",
      "gemini", "芯片", "算力", "英伟达", "nvidia", "苹果", "华为", "小米", "科技",
      "手机", "汽车", "新能源", "智驾", "无人机", "agent", "sora", "veo",
    ],
  },
  {
    track: "商业与财经",
    keywords: [
      "股", "美股", "a股", "黄金", "房价", "降息", "美联储", "央行", "ipo", "财报",
      "营收", "亏损", "赚钱", "副业", "老板", "创业", "经济", "关税", "物价", "涨价",
      "暴跌", "暴涨", "巴菲特", "雷军", "马斯克", "商业", "融资",
    ],
  },
  {
    track: "影视与文娱",
    keywords: [
      "电影", "票房", "剧", "综艺", "明星", "演员", "歌手", "演唱会", "bgm", "音乐",
      "翻唱", "舞蹈", "动漫", "游戏", "黑神话", "票房", "热播", "预告", "红毯",
    ],
  },
  {
    track: "好物与消费",
    keywords: [
      "测评", "避坑", "平替", "开箱", "美食", "奶茶", "咖啡", "穿搭", "护肤", "旅游",
      "攻略", "酒店", "机票", "网红", "打卡", "便宜", "性价比", "补贴", "国补",
    ],
  },
  {
    track: "生活与情感",
    keywords: [
      "结婚", "离婚", "恋爱", "父母", "孩子", "教育", "高考", "健康", "睡眠", "减肥",
      "养生", "心理", "焦虑", "治愈", "情绪", "家庭", "宠物", "猫", "狗",
    ],
  },
];

const STOP_WORDS = new Set([
  "的", "了", "在", "是", "和", "与", "被", "对", "为", "将", "有", "这", "那", "你", "我",
  "他", "她", "它", "都", "也", "就", "不", "人", "中", "大", "新", "年", "月", "日", "回应",
  "曝光", "最新", "正式", "发布", "为什么", "如何", "怎么", "什么", "视频", "抖音", "热榜",
]);

function detectTrack(title: string, summary: string, category: string): DouyinTrack {
  const text = `${title} ${summary} ${category}`.toLowerCase();
  for (const rule of TRACK_RULES) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule.track;
    }
  }
  return "社会与职场";
}

function detectHookType(title: string): string {
  if (/[？?]|为什么|怎么|真相|揭秘|居然|竟然|没想到/.test(title)) return "悬念反常识";
  if (/vs|对比|差距|同样|别人|以前|现在/.test(title.toLowerCase())) return "强对比反差";
  if (/避坑|千万别|后悔|警告|痛点|难怪|警惕|扎心/.test(title)) return "痛点警示";
  if (/\d+个|\d+条|\d+步|盘点|清单|攻略|指南|合集|一图/.test(title)) return "清单干货";
  if (/爆|首次|首款|历史|纪录|官宣|突发|重磅|震撼/.test(title)) return "突发大事件";
  return "情绪共鸣";
}

function extractCoreTokens(text: string): string[] {
  const cleaned = text.replace(/[^\u4e00-\u9fffa-zA-Z0-9]/g, " ");
  const zhTokens = cleaned.match(/[\u4e00-\u9fff]{2,5}/g) || [];
  const enTokens = (cleaned.match(/[a-zA-Z][a-zA-Z0-9+-]{2,}/g) || []).map((w) => w.toLowerCase());
  const set = new Set<string>();
  for (const t of [...zhTokens, ...enTokens]) {
    if (!STOP_WORDS.has(t) && t.length >= 2) set.add(t);
  }
  return Array.from(set);
}

function buildOpeningHook(title: string, hookType: string, track: DouyinTrack): string {
  const shortTitle = title.replace(/^🎵\s*/, "").slice(0, 26);
  if (hookType === "悬念反常识") {
    return `“刷到「${shortTitle}」先别急着划走，90%的人其实都看反了最关键的一步！”`;
  }
  if (hookType === "痛点警示") {
    return `“关于「${shortTitle}」，如果你最近正准备跟风，这3个隐藏坑一定要先看明白！”`;
  }
  if (hookType === "清单干货") {
    return `“45秒给你拆透「${shortTitle}」，直接拿走这3条普通人能立刻用上的结论！”`;
  }
  if (track === "AI与硬核科技") {
    return `“刚刚刷屏的「${shortTitle}」，到底是大厂画饼还是真要改写普通人的饭碗？实测拆给你看！”`;
  }
  if (track === "商业与财经") {
    return `“表面看「${shortTitle}」是条热搜，其实背后藏着一笔普通人也能看懂的真账！”`;
  }
  return `“全网都在刷「${shortTitle}」，但我用30秒带你看看热搜背后真正值得关注的信号！”`;
}

function recommendProduction(
  track: DouyinTrack,
  hookType: string,
  dimension: DouyinDimension
): {
  duration: 30 | 45 | 60;
  cast: "solo_host" | "dual_dialogue" | "cinematic_narration";
  castLabel: string;
  bgmStyle: string;
} {
  if (dimension === "hot_music") {
    return {
      duration: 30,
      cast: "cinematic_narration",
      castLabel: "卡点画面 + 情绪字幕",
      bgmStyle: "直接使用该起量热歌原声卡点",
    };
  }
  if (track === "AI与硬核科技" || track === "商业与财经") {
    return {
      duration: 45,
      cast: hookType === "强对比反差" ? "dual_dialogue" : "solo_host",
      castLabel: hookType === "强对比反差" ? "双人对话访谈" : "单人出镜口播 + 数据卡片",
      bgmStyle: "轻科技脉冲节拍 / 低频律动（人声优先 -18dB）",
    };
  }
  if (track === "影视与文娱" || track === "生活与情感") {
    return {
      duration: 30,
      cast: "cinematic_narration",
      castLabel: "电影感旁白 + 强情绪画面",
      bgmStyle: "情绪钢琴/氛围弦乐递进，第3秒重音转场",
    };
  }
  return {
    duration: 45,
    cast: "solo_host",
    castLabel: "单人出镜口播 + 实拍/录屏B-Roll",
    bgmStyle: "明快节奏鼓点，每6秒一次画面切换",
  };
}

function inferDimension(item: RawItem): DouyinDimension {
  const dim = String(item.metrics?.dimension || "");
  if (dim === "hot_video" || item.source_id === "hot_douyin_aweme") return "hot_video";
  if (dim === "hot_music" || item.source_id === "hot_douyin_music") return "hot_music";
  if (dim === "hot_word" || item.source_id === "hot_douyin" || item.platform === "douyin") {
    return "hot_word";
  }
  return "blue_ocean";
}

export function analyzeDouyinTrends(
  douyinItems: RawItem[],
  allCrossPlatformItems: RawItem[]
): DouyinTrendReport {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  // 建立跨平台关键词倒排索引，用于检测共振与蓝海差集
  const nonDouyinItems = allCrossPlatformItems.filter(
    (i) => i.platform !== "douyin" && !i.source_id.startsWith("custom_feed_")
  );
  const douyinTokenSet = new Set<string>();
  for (const item of douyinItems) {
    for (const tk of extractCoreTokens(item.title)) {
      douyinTokenSet.add(tk);
    }
  }

  const crossTokenPlatforms = new Map<string, Set<string>>();
  for (const item of nonDouyinItems) {
    for (const tk of extractCoreTokens(item.title)) {
      if (!crossTokenPlatforms.has(tk)) crossTokenPlatforms.set(tk, new Set());
      crossTokenPlatforms.get(tk)!.add(item.platform);
    }
  }

  const analyzeOne = (item: RawItem, forcedDim?: DouyinDimension): DouyinAnalyzedItem => {
    const dimension = forcedDim || inferDimension(item);
    const track = detectTrack(item.title, item.summary || "", item.category || "");
    const hookType = detectHookType(item.title);
    const tokens = extractCoreTokens(item.title);

    // 跨平台共振检测
    const matchedPlatforms = new Set<string>();
    for (const tk of tokens) {
      const plats = crossTokenPlatforms.get(tk);
      if (plats) {
        for (const p of plats) matchedPlatforms.add(p);
      }
    }
    const crossPlatforms = Array.from(matchedPlatforms).slice(0, 4);

    // 1. 热度势能 (0-35)
    const heat = Math.min(35, Math.round((Math.min(100, item.hot_score || 60) / 100) * 35));
    // 2. 跨平台共振 (0-25)
    const resonance =
      dimension === "blue_ocean"
        ? Math.min(25, 14 + crossPlatforms.length * 4)
        : Math.min(25, 8 + crossPlatforms.length * 5);
    // 3. 可拍性/情绪钩子 (0-25)
    const hookBonus =
      hookType === "悬念反常识" || hookType === "痛点警示"
        ? 23
        : hookType === "强对比反差" || hookType === "突发大事件"
          ? 21
          : 18;
    const visualizability = Math.min(25, hookBonus + (track === "AI与硬核科技" || track === "好物与消费" ? 2 : 0));
    // 4. 时效窗口红利 (0-15)
    const pubMs = Date.parse(item.published_at || item.fetched_at || nowIso);
    const ageHours = Number.isFinite(pubMs) ? Math.max(0, (nowMs - pubMs) / 3_600_000) : 6;
    const labelStr = String(item.metrics?.label || "");
    let freshness = ageHours <= 3 ? 15 : ageHours <= 8 ? 12 : ageHours <= 20 ? 9 : 6;
    if (labelStr === "新" || labelStr === "首发") freshness = 15;

    const viralScore = Math.min(99, heat + resonance + visualizability + freshness);

    // 生命周期判定
    let lifecycle: LifecycleStage = "rising";
    let lifecycleLabel = "极速上升期 · 24h黄金窗口";
    if (dimension === "blue_ocean") {
      lifecycle = "blue_ocean";
      lifecycleLabel = "蓝海萌芽期 · 领先6-24h抢跑";
    } else if (labelStr === "爆" || (item.rank !== null && item.rank <= 5 && item.hot_score >= 92)) {
      lifecycle = "peak";
      lifecycleLabel = "全民爆发期 · 需差异化切角";
    } else if (labelStr === "新" || labelStr === "首发" || ageHours <= 6) {
      lifecycle = "rising";
      lifecycleLabel = "极速上升期 · 24h黄金窗口";
    } else if (ageHours > 24) {
      lifecycle = "long_tail";
      lifecycleLabel = "长尾复盘期 · 适合深度拆解";
    }

    const prod = recommendProduction(track, hookType, dimension);
    const openingHook = buildOpeningHook(item.title, hookType, track);
    const whyViral =
      dimension === "blue_ocean"
        ? `已在 ${item.platform.toUpperCase()} 等外站率先起势（热度 ${Math.round(item.hot_score)}），抖音同类供给尚稀缺，抢发易拿自然推荐冷启动。`
        : dimension === "hot_video"
          ? `已进入抖音实时热门视频榜 #${item.rank || "-"}，${hookType}结构完播率高，适合同题异角二次创作。`
          : dimension === "hot_music"
            ? `起量热门 BGM，借势音频池流量可显著提升前3秒留存与自然推流概率。`
            : `抖音实时热点词 #${item.rank || "-"}${crossPlatforms.length > 0 ? `，且与 ${crossPlatforms.length} 个外站形成跨平台共振` : ""}，具备高搜索承接潜力。`;

    return {
      item,
      dimension,
      track,
      lifecycle,
      lifecycleLabel,
      viralScore,
      scoreBreakdown: { heat, resonance, visualizability, freshness },
      hookType,
      recommendedDuration: prod.duration,
      recommendedCast: prod.cast,
      recommendedCastLabel: prod.castLabel,
      bgmStyle: prod.bgmStyle,
      openingHook,
      whyViral,
      crossPlatforms,
    };
  };

  // 分类解析抖音原生多维条目
  const analyzedDouyin = douyinItems.map((i) => analyzeOne(i));
  const hotVideos = analyzedDouyin
    .filter((x) => x.dimension === "hot_video")
    .sort((a, b) => b.viralScore - a.viralScore);
  const hotWords = analyzedDouyin
    .filter((x) => x.dimension === "hot_word")
    .sort((a, b) => b.viralScore - a.viralScore);
  const hotMusic = analyzedDouyin
    .filter((x) => x.dimension === "hot_music")
    .sort((a, b) => b.viralScore - a.viralScore);

  // 挖掘「跨平台蓝海差集」：外站高热(hot_score>=78)且抖音热词中尚未大规模撞车的潜力选题
  const blueOceanCandidates = nonDouyinItems
    .filter((item) => item.hot_score >= 76 && /[\u4e00-\u9fff]/.test(item.title))
    .filter((item) => {
      const tokens = extractCoreTokens(item.title);
      const overlap = tokens.filter((t) => douyinTokenSet.has(t)).length;
      return overlap <= 1; // 抖音尚未饱和
    })
    .sort((a, b) => b.hot_score - a.hot_score)
    .slice(0, 24)
    .map((item) => analyzeOne(item, "blue_ocean"))
    .sort((a, b) => b.viralScore - a.viralScore);

  const combinedForStats = [...hotVideos, ...hotWords, ...blueOceanCandidates];

  // 赛道分布统计
  const trackMap = new Map<DouyinTrack, DouyinAnalyzedItem[]>();
  for (const row of combinedForStats) {
    if (!trackMap.has(row.track)) trackMap.set(row.track, []);
    trackMap.get(row.track)!.push(row);
  }
  const totalForStats = Math.max(1, combinedForStats.length);
  const trackStats: DouyinTrackStat[] = Array.from(trackMap.entries())
    .map(([track, list]) => ({
      track,
      count: list.length,
      avgViralScore: Math.round(list.reduce((s, x) => s + x.viralScore, 0) / list.length),
      sharePct: Math.round((list.length / totalForStats) * 100),
      topExample: list[0]?.item.title || "",
    }))
    .sort((a, b) => b.count - a.count);

  // 情绪钩子分布
  const hookMap = new Map<string, number>();
  for (const row of combinedForStats) {
    hookMap.set(row.hookType, (hookMap.get(row.hookType) || 0) + 1);
  }
  const hookStats: DouyinHookStat[] = Array.from(hookMap.entries())
    .map(([hookType, count]) => ({
      hookType,
      count,
      sharePct: Math.round((count / totalForStats) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  // 高频关键词云
  const kwCounts = new Map<string, number>();
  for (const row of combinedForStats) {
    for (const tk of extractCoreTokens(row.item.title)) {
      if (tk.length >= 2 && tk.length <= 8) {
        kwCounts.set(tk, (kwCounts.get(tk) || 0) + 1);
      }
    }
  }
  const hotKeywords = Array.from(kwCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([word, count]) => ({ word, count }));

  // 黄金时长推荐分布
  const goldenDurationMix = {
    d30: combinedForStats.filter((x) => x.recommendedDuration === 30).length,
    d45: combinedForStats.filter((x) => x.recommendedDuration === 45).length,
    d60: combinedForStats.filter((x) => x.recommendedDuration === 60).length,
  };

  // 未来 24-72h 爆款预测 Top 5（优先蓝海萌芽期 + 极速上升期，保证赛道多样性）
  const candidatePool = [
    ...blueOceanCandidates.slice(0, 10),
    ...hotVideos.slice(0, 8),
    ...hotWords.slice(0, 10),
  ].sort((a, b) => b.viralScore - a.viralScore);

  const predictionsTop5: DouyinAnalyzedItem[] = [];
  const usedTitles = new Set<string>();
  const trackUsedCount = new Map<DouyinTrack, number>();
  for (const cand of candidatePool) {
    if (predictionsTop5.length >= 5) break;
    const key = cand.item.title.slice(0, 12);
    if (usedTitles.has(key)) continue;
    if ((trackUsedCount.get(cand.track) || 0) >= 2 && candidatePool.length > 8) continue;
    usedTitles.add(key);
    trackUsedCount.set(cand.track, (trackUsedCount.get(cand.track) || 0) + 1);
    predictionsTop5.push(cand);
  }

  const topTrack = trackStats[0]?.track || "AI与硬核科技";
  const topHook = hookStats[0]?.hookType || "悬念反常识";
  const executiveForecast = `当前共监测 ${combinedForStats.length} 条多维短视频信号（含 ${blueOceanCandidates.length} 条跨平台蓝海抢跑选题）。主赛道风向集中在「${topTrack}」，高完播开场以「${topHook}」占比最高；建议未来 24-72 小时优先切入下方 Top 5 预测选题，采用 45 秒黄金时长 + 前 3 秒强反差钩子快速出片。`;

  return {
    generatedAt: nowIso,
    totalAnalyzed: combinedForStats.length + hotMusic.length,
    hotVideos,
    hotWords,
    hotMusic,
    blueOcean: blueOceanCandidates,
    predictionsTop5,
    trackStats,
    hookStats,
    hotKeywords,
    goldenDurationMix,
    executiveForecast,
  };
}
