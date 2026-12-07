import type { FetchResult, RawItem } from "../types/api";

const EMBODIED_KW = [
  "具身智能", "人形机器人", "机器人", "机械臂", "灵巧手", "宇树", "unitree",
  "智元", "optimus", "figure", "humanoid", "embodied", "robotics", "robot", "vla",
];
const COMPUTE_KW = [
  "英伟达", "nvidia", "blackwell", "gpu", "算力", "芯片", "昇腾", "寒武纪",
  "台积电", "tsmc", "amd", "hbm", "cuda", "chip", "semiconductor",
];
const LLM_KW = [
  "大模型", "llm", "agent", "智能体", "openai", "gpt", "claude", "anthropic",
  "gemini", "deepseek", "通义", "千问", "qwen", "豆包", "kimi", "智谱", "llama",
  "sora", "mcp", "cursor", "codex", "hugging face", "deepmind",
];
const US_KW = [
  "openai", "anthropic", "claude", "nvidia", "英伟达", "google", "deepmind",
  "gemini", "meta", "microsoft", "tesla", "optimus", "figure", "硅谷", "美国", "美股",
];
const CN_KW = [
  "deepseek", "通义", "千问", "阿里", "字节", "豆包", "腾讯", "百度", "华为",
  "智谱", "kimi", "宇树", "智元", "小米", "中国", "国产", "北京", "上海", "深圳", "杭州",
];
const MEME_NOISE = ["整活", "小剧场", "吐槽", "鬼畜", "搞笑", "灭霸", "谈文学"];
const ENT_KW = ["电影", "票房", "电视剧", "综艺", "明星", "演员", "歌手", "演唱会", "红毯", "星光大赏", "剧集"];
const FIN_KW = ["巴菲特", "buffett", "道指", "纳斯达克", "美股", "a股", "股市", "财报", "央行", "美联储", "降息", "黄金", "汇率", "ipo"];

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `live_${(h >>> 0).toString(16)}`;
}

function classifyLiveItem(
  title: string,
  summary: string,
  defaultCategory: string,
  defaultRegion = "GLOBAL",
  forceAi = false
): { category: string; region: string; sub_sector: string } {
  const tl = title.toLowerCase();
  const comb = `${title} ${summary.slice(0, 180)}`.toLowerCase();
  const isMeme = MEME_NOISE.some((w) => tl.includes(w));

  let sub_sector = "";
  if (!isMeme) {
    if (EMBODIED_KW.some((k) => comb.includes(k))) sub_sector = "具身智能与机器人";
    else if (COMPUTE_KW.some((k) => comb.includes(k))) sub_sector = "算力芯片与产业";
    else if (LLM_KW.some((k) => comb.includes(k))) sub_sector = "大模型与Agent";
    else if (forceAi || /\bai\b|人工智能|aigc/i.test(tl)) sub_sector = "AI应用与生态";
  }

  let region = defaultRegion;
  const hasUs = US_KW.some((k) => comb.includes(k));
  const hasCn = CN_KW.some((k) => comb.includes(k));
  if (hasCn && !hasUs) region = "CN";
  else if (hasUs && !hasCn) region = "US";
  else if (/[\u4e00-\u9fff]{3,}/.test(title) && defaultRegion === "GLOBAL") region = "CN";

  let category = defaultCategory;
  if (sub_sector) category = "AI与具身智能";
  else if (ENT_KW.some((k) => tl.includes(k)) || isMeme) category = "娱乐综艺";
  else if (FIN_KW.some((k) => comb.includes(k))) category = "财经资讯";

  return { category, region, sub_sector };
}

function computeFreshnessScore(base: number, publishedAt: string | null): number {
  if (!publishedAt) return base;
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return base;
  const ageH = Math.max(0, (Date.now() - ts) / 3_600_000);
  if (ageH <= 3) return Math.min(99.5, Number((base + 18).toFixed(2)));
  if (ageH <= 8) return Math.min(98.0, Number((base + 12).toFixed(2)));
  if (ageH <= 20) return Math.min(95.0, Number((base + 6).toFixed(2)));
  if (ageH > 48) return Math.max(20.0, Number((base - 20).toFixed(2)));
  return base;
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

/** 1. Hacker News Firebase 官方实时 API（原生支持浏览器 CORS） */
async function fetchHackerNewsLive(): Promise<RawItem[]> {
  const nowIso = new Date().toISOString();
  const idsResp = await fetchWithTimeout("https://hacker-news.firebaseio.com/v0/topstories.json", 6000);
  if (!idsResp.ok) throw new Error(`HN HTTP ${idsResp.status}`);
  const ids = ((await idsResp.json()) as number[]).slice(0, 18);

  const stories = await Promise.all(
    ids.map(async (id) => {
      try {
        const r = await fetchWithTimeout(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, 4500);
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    })
  );

  const items: RawItem[] = [];
  stories.forEach((st, idx) => {
    if (!st || !st.title) return;
    const title = String(st.title).trim();
    const url = String(st.url || `https://news.ycombinator.com/item?id=${st.id}`);
    const score = Number(st.score || 0);
    const comments = Number(st.descendants || 0);
    const pubIso = st.time ? new Date(Number(st.time) * 1000).toISOString() : nowIso;
    const summary = `HN 实时热榜 · 评分 ${score} · 评论 ${comments}`;
    const cls = classifyLiveItem(title, summary, "科技资讯", "US", false);
    const baseScore = Math.min(96, 62 + Math.min(score, 600) * 0.045 + Math.min(comments, 300) * 0.02);
    items.push({
      id: Date.now() + idx,
      item_hash: simpleHash(`hackernews|${title}`),
      source_id: "horizon_hn",
      platform: "hackernews",
      category: cls.category,
      title,
      summary,
      url,
      author: String(st.by || "hn"),
      rank: idx + 1,
      hot_score: computeFreshnessScore(baseScore, pubIso),
      metrics: { hn_score: score, comments, live_browser: true },
      region: cls.region,
      sub_sector: cls.sub_sector,
      published_at: pubIso,
      fetched_at: nowIso,
    });
  });
  return items;
}

/** 2. GitHub 实时高星活跃 AI / 具身智能开源项目（原生支持浏览器 CORS） */
async function fetchGitHubAiLive(): Promise<RawItem[]> {
  const nowIso = new Date().toISOString();
  const since = new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10);
  const q = encodeURIComponent(`(topic:llm OR topic:ai-agents OR topic:robotics OR topic:embodied-ai) pushed:>=${since}`);
  const resp = await fetchWithTimeout(
    `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=12`,
    6500
  );
  if (!resp.ok) throw new Error(`GitHub HTTP ${resp.status}`);
  const data = (await resp.json()) as { items?: Array<Record<string, unknown>> };
  const repos = data.items || [];

  return repos.map((repo, idx) => {
    const fullName = String(repo.full_name || "");
    const desc = String(repo.description || "");
    const title = desc ? `${fullName}: ${desc}`.slice(0, 160) : fullName;
    const stars = Number(repo.stargazers_count || 0);
    const lang = String(repo.language || "Code");
    const pubIso = String(repo.pushed_at || nowIso);
    const summary = `GitHub ⭐ ${stars.toLocaleString()} · ${lang} · 实时活跃开源`;
    const cls = classifyLiveItem(title, desc, "AI与具身智能", "GLOBAL", true);
    return {
      id: Date.now() + 100 + idx,
      item_hash: simpleHash(`github_ai|${fullName}`),
      source_id: "horizon_github_ai",
      platform: "github_ai",
      category: "AI与具身智能",
      title,
      summary,
      url: String(repo.html_url || ""),
      author: String((repo.owner as { login?: string } | undefined)?.login || "github"),
      rank: idx + 1,
      hot_score: computeFreshnessScore(Math.min(95, 64 + Math.min(stars, 40000) * 0.0007), pubIso),
      metrics: { stars, language: lang, live_browser: true },
      region: cls.region,
      sub_sector: cls.sub_sector || "大模型与Agent",
      published_at: pubIso,
      fetched_at: nowIso,
    };
  });
}

/** 3. Reddit 全球突发与 AI/机器人实时讨论（原生支持浏览器 CORS） */
async function fetchRedditLive(
  subreddit: string,
  sourceId: string,
  defaultCategory: string,
  defaultRegion: string,
  forceAi: boolean
): Promise<RawItem[]> {
  const nowIso = new Date().toISOString();
  const rssUrl = `https://www.reddit.com/r/${subreddit}/hot/.rss`;
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}&count=12`;
  const resp = await fetchWithTimeout(apiUrl, 7500);
  if (!resp.ok) throw new Error(`Reddit r/${subreddit} RSS HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    status?: string;
    items?: Array<{
      title?: string;
      link?: string;
      pubDate?: string;
      author?: string;
      description?: string;
    }>;
  };
  if (data.status !== "ok" || !Array.isArray(data.items)) {
    throw new Error(`Reddit r/${subreddit} rss2json status=${data.status || "unknown"}`);
  }

  return data.items
    .filter((entry) => Boolean(entry.title))
    .slice(0, 12)
    .map((entry, idx) => {
      const title = String(entry.title || "").trim();
      const pubIso = entry.pubDate ? new Date(entry.pubDate.replace(" ", "T") + "Z").toISOString() : nowIso;
      const safePubIso = Number.isFinite(Date.parse(pubIso)) ? pubIso : nowIso;
      const summary = `r/${subreddit} 实时热帖 · 社区高互动讨论`;
      const cls = classifyLiveItem(title, "", defaultCategory, defaultRegion, forceAi);
      const base = Math.max(66, 88 - idx * 1.8);
      return {
        id: Date.now() + 200 + idx,
        item_hash: simpleHash(`reddit_${subreddit}|${title}`),
        source_id: sourceId,
        platform: `reddit_${subreddit.toLowerCase()}`,
        category: cls.category,
        title,
        summary,
        url: String(entry.link || ""),
        author: String(entry.author || `r/${subreddit}`),
        rank: idx + 1,
        hot_score: computeFreshnessScore(base, safePubIso),
        metrics: { live_browser: true },
        region: cls.region,
        sub_sector: cls.sub_sector,
        published_at: safePubIso,
        fetched_at: nowIso,
      };
    });
}

interface LiveRssSpec {
  sourceId: string;
  platform: string;
  category: string;
  region: string;
  rssUrl: string;
  forceAi?: boolean;
}

const LIVE_RSS_SPECS: LiveRssSpec[] = [
  {
    sourceId: "breaking_gnews_cn",
    platform: "gnews_cn",
    category: "社会新闻",
    region: "CN",
    rssUrl: "https://news.google.com/rss?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
  },
  {
    sourceId: "breaking_gnews_cn_biz",
    platform: "gnews_cn_biz",
    category: "财经资讯",
    region: "CN",
    rssUrl: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
  },
  {
    sourceId: "breaking_gnews_cn_ent",
    platform: "gnews_cn_ent",
    category: "娱乐综艺",
    region: "CN",
    rssUrl: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
  },
  {
    sourceId: "breaking_gnews_world",
    platform: "gnews_world",
    category: "社会新闻",
    region: "US",
    rssUrl: "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en",
  },
  {
    sourceId: "breaking_bbc_world",
    platform: "bbc_world",
    category: "社会新闻",
    region: "GLOBAL",
    rssUrl: "https://feeds.bbci.co.uk/news/world/rss.xml",
  },
  {
    sourceId: "ai_cn_qbitai",
    platform: "qbitai",
    category: "AI与具身智能",
    region: "CN",
    rssUrl: "https://www.qbitai.com/feed",
    forceAi: true,
  },
  {
    sourceId: "ai_us_techcrunch",
    platform: "techcrunch_ai",
    category: "AI与具身智能",
    region: "US",
    rssUrl: "https://techcrunch.com/category/artificial-intelligence/feed/",
    forceAi: true,
  },
];

/** 4. 全球与中文实时突发 RSS（通过公开 rss2json API 零后端实时拉取） */
async function fetchLiveRssViaGateway(spec: LiveRssSpec): Promise<RawItem[]> {
  const nowIso = new Date().toISOString();
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(spec.rssUrl)}`;
  const resp = await fetchWithTimeout(apiUrl, 7000);
  if (!resp.ok) throw new Error(`RSS2JSON HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    status?: string;
    items?: Array<{
      title?: string;
      link?: string;
      pubDate?: string;
      description?: string;
      author?: string;
    }>;
  };
  if (data.status !== "ok" || !Array.isArray(data.items)) {
    throw new Error("RSS2JSON invalid payload");
  }

  const out: RawItem[] = [];
  data.items.slice(0, 15).forEach((entry, idx) => {
    const title = String(entry.title || "").trim();
    if (!title) return;
    const rawDesc = String(entry.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const pubDate = entry.pubDate ? new Date(entry.pubDate.replace(" ", "T") + "Z") : null;
    const pubIso = pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate.toISOString() : nowIso;
    const ageH = (Date.now() - Date.parse(pubIso)) / 3_600_000;
    if (ageH > 36) return; // 严格过滤超过 36 小时的过期旧闻

    const cls = classifyLiveItem(title, rawDesc, spec.category, spec.region, Boolean(spec.forceAi));
    const base = Math.max(58, 84 - idx * 1.6);
    out.push({
      id: Date.now() + 500 + idx,
      item_hash: simpleHash(`${spec.platform}|${title}`),
      source_id: spec.sourceId,
      platform: spec.platform,
      category: cls.category,
      title,
      summary: rawDesc.slice(0, 140) || `实时突发快讯 · ${spec.platform}`,
      url: String(entry.link || ""),
      author: String(entry.author || spec.platform),
      rank: idx + 1,
      hot_score: computeFreshnessScore(base, pubIso),
      metrics: { live_browser: true, breaking: true },
      region: cls.region,
      sub_sector: cls.sub_sector,
      published_at: pubIso,
      fetched_at: nowIso,
    });
  });
  return out;
}

export interface LiveBrowserCollectOutcome {
  items: RawItem[];
  results: FetchResult[];
  collectedAt: string;
  okSources: number;
  totalSources: number;
}

/**
 * 浏览器端全网并发实时直采引擎（适用于 GitHub Pages 静态托管：点「立即采集」即可实时拉取当前分钟最新全球与中国头条）
 */
export async function collectLiveInBrowser(onlyAi = false): Promise<LiveBrowserCollectOutcome> {
  const collectedAt = new Date().toISOString();
  const tasks: Array<{ sourceId: string; platform: string; run: () => Promise<RawItem[]> }> = [
    { sourceId: "horizon_hn", platform: "hackernews", run: fetchHackerNewsLive },
    { sourceId: "horizon_github_ai", platform: "github_ai", run: fetchGitHubAiLive },
    {
      sourceId: "horizon_reddit_localllama",
      platform: "reddit_localllama",
      run: () => fetchRedditLive("LocalLLaMA", "horizon_reddit_localllama", "AI与具身智能", "US", true),
    },
    {
      sourceId: "horizon_reddit_robotics",
      platform: "reddit_robotics",
      run: () => fetchRedditLive("robotics", "horizon_reddit_robotics", "AI与具身智能", "GLOBAL", true),
    },
  ];

  if (!onlyAi) {
    tasks.push({
      sourceId: "live_reddit_worldnews",
      platform: "gnews_world",
      run: () => fetchRedditLive("worldnews", "live_reddit_worldnews", "社会新闻", "GLOBAL", false),
    });
  }

  for (const spec of LIVE_RSS_SPECS) {
    if (onlyAi && !spec.forceAi) continue;
    tasks.push({
      sourceId: spec.sourceId,
      platform: spec.platform,
      run: () => fetchLiveRssViaGateway(spec),
    });
  }

  const settled = await Promise.all(
    tasks.map(async (t) => {
      const start = performance.now();
      try {
        const items = await t.run();
        const res: FetchResult = {
          source_id: t.sourceId,
          platform: t.platform,
          status: items.length > 0 ? "ok" : "error",
          fetched_count: items.length,
          inserted_count: items.length,
          error_message: items.length === 0 ? "无 36h 内新数据" : "",
          duration_ms: Math.round(performance.now() - start),
        };
        return { items, res };
      } catch (err) {
        const res: FetchResult = {
          source_id: t.sourceId,
          platform: t.platform,
          status: "error",
          fetched_count: 0,
          inserted_count: 0,
          error_message: err instanceof Error ? err.message : String(err),
          duration_ms: Math.round(performance.now() - start),
        };
        return { items: [] as RawItem[], res };
      }
    })
  );

  const allItems: RawItem[] = [];
  const results: FetchResult[] = [];
  for (const s of settled) {
    results.push(s.res);
    allItems.push(...s.items);
  }

  const dedup = Array.from(new Map(allItems.map((i) => [i.item_hash, i])).values()).sort(
    (a, b) => b.hot_score - a.hot_score
  );
  const okSources = results.filter((r) => r.status === "ok").length;

  return {
    items: dedup,
    results,
    collectedAt,
    okSources,
    totalSources: results.length,
  };
}
