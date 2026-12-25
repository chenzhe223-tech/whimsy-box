/**
 * MERIDIAN (子午线) Edge Live Radar Worker · By DAVYLAB
 * 免费部署至 Cloudflare Workers，为 GitHub Pages 前端提供毫秒级实时全球/中国热榜与突发快讯 API（零 CORS 限制）。
 */

interface RawItem {
  id: number;
  item_hash: string;
  source_id: string;
  platform: string;
  category: string;
  title: string;
  summary: string;
  url: string;
  author: string;
  rank: number | null;
  hot_score: number;
  metrics: Record<string, unknown>;
  region: string;
  sub_sector: string;
  published_at: string | null;
  fetched_at: string;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key, Authorization, x-goog-api-key, Api-Revision, X-Access-Password",
  "Content-Type": "application/json; charset=utf-8",
};

function hashKey(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `edge_${(h >>> 0).toString(16)}`;
}

async function fetchJsonSafe(url: string, headers: Record<string, string> = {}): Promise<any> {
  const resp = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 MERIDIAN-Edge/1.0 (DAVYLAB)", ...headers },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

async function fetchWeibo(nowIso: string): Promise<RawItem[]> {
  const data = await fetchJsonSafe("https://weibo.com/ajax/side/hotSearch", {
    Referer: "https://weibo.com/",
  });
  const rows: any[] = data?.data?.realtime || [];
  return rows.slice(0, 30).map((r, i) => {
    const word = String(r.word || r.note || "").trim();
    const num = Number(r.num || 0);
    return {
      id: i + 1,
      item_hash: hashKey(`weibo|${word}`),
      source_id: "hot_weibo",
      platform: "weibo",
      category: /剧|综|娱|电影|星/.test(String(r.label_name || r.category || "")) ? "娱乐综艺" : "社媒热榜",
      title: word,
      summary: `微博热搜 · 热度 ${num}`,
      url: `https://s.weibo.com/weibo?q=${encodeURIComponent(word)}`,
      author: "weibo",
      rank: i + 1,
      hot_score: Math.max(40, Number((96 - i * 1.4).toFixed(2))),
      metrics: { raw_heat: num },
      region: "CN",
      sub_sector: "",
      published_at: nowIso,
      fetched_at: nowIso,
    };
  });
}

async function fetchToutiao(nowIso: string): Promise<RawItem[]> {
  const data = await fetchJsonSafe("https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc");
  const rows: any[] = data?.data || [];
  return rows.slice(0, 30).map((r, i) => {
    const title = String(r.Title || "").trim();
    const hot = Number(r.HotValue || 0);
    return {
      id: 100 + i,
      item_hash: hashKey(`toutiao|${title}`),
      source_id: "hot_toutiao",
      platform: "toutiao",
      category: "社会新闻",
      title,
      summary: `今日头条热榜 · 热度 ${hot}`,
      url: String(r.Url || ""),
      author: "toutiao",
      rank: i + 1,
      hot_score: Math.max(40, Number((95 - i * 1.4).toFixed(2))),
      metrics: { hot_value: hot },
      region: "CN",
      sub_sector: "",
      published_at: nowIso,
      fetched_at: nowIso,
    };
  });
}

async function fetchHackerNews(nowIso: string): Promise<RawItem[]> {
  const ids: number[] = (await fetchJsonSafe("https://hacker-news.firebaseio.com/v0/topstories.json")).slice(0, 15);
  const stories = await Promise.all(
    ids.map((id) => fetchJsonSafe(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).catch(() => null))
  );
  return stories
    .filter((s) => s && s.title)
    .map((s, i) => ({
      id: 200 + i,
      item_hash: hashKey(`hn|${s.title}`),
      source_id: "horizon_hn",
      platform: "hackernews",
      category: /ai|llm|gpt|claude|robot|nvidia|deepseek/i.test(s.title) ? "AI与具身智能" : "科技资讯",
      title: String(s.title),
      summary: `Hacker News · Score ${s.score || 0} · Comments ${s.descendants || 0}`,
      url: String(s.url || `https://news.ycombinator.com/item?id=${s.id}`),
      author: String(s.by || "hn"),
      rank: i + 1,
      hot_score: Math.min(99, Number((72 + Math.min(Number(s.score || 0), 500) * 0.05).toFixed(2))),
      metrics: { hn_score: s.score || 0 },
      region: "US",
      sub_sector: /robot|humanoid|embodied/i.test(s.title) ? "具身智能与机器人" : /ai|llm|gpt|claude/i.test(s.title) ? "大模型与Agent" : "",
      published_at: s.time ? new Date(Number(s.time) * 1000).toISOString() : nowIso,
      fetched_at: nowIso,
    }));
}

async function fetchDouyinWords(nowIso: string): Promise<RawItem[]> {
  const data = await fetchJsonSafe("https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/");
  const rows: any[] = data?.word_list || data?.data?.word_list || [];
  const labelMap: Record<number, string> = { 1: "新", 2: "荐", 3: "热", 4: "爆", 5: "首发" };
  return rows.slice(0, 35).map((r, i) => {
    const word = String(r.word || "").trim();
    const hot = Number(r.hot_value || 0);
    const label = labelMap[Number(r.label || 0)] || "";
    const videoCount = Number(r.video_count || 0);
    return {
      id: 300 + i,
      item_hash: hashKey(`douyin_word|${word}`),
      source_id: "hot_douyin",
      platform: "douyin",
      category: "短视频热榜",
      title: word,
      summary: `抖音热度值 ${hot}${label ? ` · 标签:${label}` : ""}${videoCount ? ` · 衍生视频 ${videoCount}` : ""}`,
      url: `https://www.douyin.com/search/${encodeURIComponent(word)}`,
      author: "douyin",
      rank: i + 1,
      hot_score: Math.max(45, Number((97 - i * 1.3).toFixed(2))),
      metrics: { hot_value: hot, label, video_count: videoCount, dimension: "hot_word" },
      region: "CN",
      sub_sector: "",
      published_at: nowIso,
      fetched_at: nowIso,
    };
  });
}

async function fetchDouyinAweme(nowIso: string): Promise<RawItem[]> {
  const data = await fetchJsonSafe("https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/aweme/");
  const rows: any[] = data?.aweme_list || data?.data?.aweme_list || [];
  return rows.slice(0, 25).map((r, i) => {
    const aweme = r.aweme_info || r;
    const desc = String(aweme.desc || r.word || "").trim();
    const awemeId = String(aweme.aweme_id || "");
    const author = String(aweme.author?.nickname || "");
    const stats = aweme.statistics || {};
    const digg = Number(stats.digg_count || 0);
    const comment = Number(stats.comment_count || 0);
    const share = Number(stats.share_count || 0);
    const hot = Number(r.hot_value || digg || 0);
    const durationSec = Math.round(Number(aweme.video?.duration || 0) / 1000);
    return {
      id: 400 + i,
      item_hash: hashKey(`douyin_aweme|${awemeId || desc}`),
      source_id: "hot_douyin_aweme",
      platform: "douyin",
      category: "短视频热榜",
      title: desc.slice(0, 120),
      summary: `抖音爆款视频 · 热度 ${hot}${digg ? ` · 点赞 ${digg}` : ""}${durationSec ? ` · 时长 ${durationSec}s` : ""}`,
      url: awemeId ? `https://www.douyin.com/video/${awemeId}` : `https://www.douyin.com/search/${encodeURIComponent(desc.slice(0, 40))}`,
      author,
      rank: i + 1,
      hot_score: Math.max(48, Number((98 - i * 1.4).toFixed(2))),
      metrics: { hot_value: hot, digg_count: digg, comment_count: comment, share_count: share, duration_sec: durationSec, dimension: "hot_video" },
      region: "CN",
      sub_sector: "",
      published_at: nowIso,
      fetched_at: nowIso,
    };
  });
}

async function fetchDouyinMusic(nowIso: string): Promise<RawItem[]> {
  const data = await fetchJsonSafe("https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/music/");
  const rows: any[] = data?.music_list || data?.data?.music_list || [];
  return rows.slice(0, 20).map((r, i) => {
    const m = r.music_info || r;
    const title = String(m.title || "").trim();
    const author = String(m.author || "").trim();
    const userCount = Number(m.user_count || r.hot_value || 0);
    const durationSec = Number(m.duration || 0);
    return {
      id: 500 + i,
      item_hash: hashKey(`douyin_music|${title}|${author}`),
      source_id: "hot_douyin_music",
      platform: "douyin",
      category: "短视频热榜",
      title: `🎵 ${title}${author ? ` - ${author}` : ""}`,
      summary: `抖音起量 BGM · 使用人数 ${userCount}${durationSec ? ` · 时长 ${durationSec}s` : ""}`,
      url: `https://www.douyin.com/search/${encodeURIComponent(`${title} BGM`)}`,
      author,
      rank: i + 1,
      hot_score: Math.max(45, Number((93 - i * 1.5).toFixed(2))),
      metrics: { hot_value: userCount, user_count: userCount, duration_sec: durationSec, dimension: "hot_music" },
      region: "CN",
      sub_sector: "",
      published_at: nowIso,
      fetched_at: nowIso,
    };
  });
}

async function resolveWechatAccount(articleUrl: string, accountName: string): Promise<Record<string, unknown>> {
  let detectedName = accountName.trim();
  let detectedBiz = "";
  let detectedTitle = "";
  let isStickerPost = false;

  if (articleUrl && /mp\.weixin\.qq\.com/i.test(articleUrl)) {
    try {
      const resp = await fetch(articleUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        },
      });
      if (resp.ok) {
        const html = await resp.text();
        const nickMatch = html.match(/var\s+nickname\s*=\s*htmlDecode\("([^"]+)"\)/) || html.match(/<strong[^>]*class="profile_nickname"[^>]*>([^<]+)<\/strong>/);
        const bizMatch = html.match(/var\s+biz\s*=\s*"([^"]+)"/) || html.match(/__biz=([A-Za-z0-9=]+)/);
        const titleMatch = html.match(/var\s+msg_title\s*=\s*'([^']+)'/) || html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
        const showTypeMatch = html.match(/item_show_type\s*[:=]\s*['"]?(\d+)['"]?/);
        if (nickMatch?.[1] && !detectedName) detectedName = nickMatch[1].trim();
        if (bizMatch?.[1]) detectedBiz = bizMatch[1].trim();
        if (titleMatch?.[1]) detectedTitle = titleMatch[1].trim();
        if (showTypeMatch?.[1] === "8") isStickerPost = true;
      }
    } catch {
      // Fallback to provided name
    }
  }

  return {
    account_name: detectedName,
    biz: detectedBiz,
    sample_title: detectedTitle,
    is_sticker_post: isStickerPost,
  };
}

interface SourceMeta {
  source_id: string;
  name: string;
  platform: string;
  category: string;
  tier: string;
  description: string;
  last_status: string;
  last_fetched_at: string | null;
  last_count: number;
  last_error: string;
}

interface FetchResult {
  source_id: string;
  platform: string;
  status: "ok" | "error";
  fetched_count: number;
  inserted_count: number;
  error_message: string;
  duration_ms: number;
}

interface EdgeCollectorSpec {
  source_id: string;
  name: string;
  platform: string;
  category: string;
  tier: string;
  description: string;
  run: (nowIso: string) => Promise<RawItem[]>;
}

const EDGE_CACHE_TTL_MS = 180_000;

interface EdgeCacheState {
  fetchedAt: string;
  fetchedAtMs: number;
  itemsBySource: Map<string, RawItem[]>;
  sources: Map<string, SourceMeta>;
}

let edgeCache: EdgeCacheState | null = null;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeXmlEntities(m[1]) : "";
}

async function fetchBreakingRss(
  spec: {
    source_id: string;
    platform: string;
    category: string;
    region: string;
    rssUrl: string;
  },
  nowIso: string
): Promise<RawItem[]> {
  const resp = await fetch(spec.rssUrl, {
    headers: { "User-Agent": "Mozilla/5.0 MERIDIAN-Edge/1.0 (DAVYLAB)" },
  });
  if (!resp.ok) throw new Error(`RSS HTTP ${resp.status}`);
  const xml = await resp.text();
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const out: RawItem[] = [];
  const nowMs = Date.now();

  for (let i = 0; i < blocks.length && out.length < 25; i++) {
    const block = blocks[i];
    const title = extractXmlTag(block, "title");
    if (!title) continue;
    const link = extractXmlTag(block, "link");
    const pubRaw = extractXmlTag(block, "pubDate");
    const desc = extractXmlTag(block, "description");
    const author = extractXmlTag(block, "source") || spec.platform;
    const pubDate = pubRaw ? new Date(pubRaw) : null;
    const pubIso = pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate.toISOString() : nowIso;
    const ageH = Math.max(0, (nowMs - Date.parse(pubIso)) / 3_600_000);
    if (ageH > 36) continue;

    const base = Math.max(58, 84 - i * 1.4);
    const boost = ageH <= 3 ? 15 : ageH <= 8 ? 9 : ageH <= 18 ? 4 : -6;
    out.push({
      id: 800 + out.length,
      item_hash: hashKey(`${spec.platform}|${title}`),
      source_id: spec.source_id,
      platform: spec.platform,
      category: spec.category,
      title,
      summary: desc.slice(0, 140) || `实时突发快讯 · ${author}`,
      url: link,
      author,
      rank: out.length + 1,
      hot_score: Number(Math.min(99.5, Math.max(35, base + boost)).toFixed(2)),
      metrics: { breaking: true, edge_live: true, age_hours: Number(ageH.toFixed(2)) },
      region: spec.region,
      sub_sector: "",
      published_at: pubIso,
      fetched_at: nowIso,
    });
  }
  return out;
}

const EDGE_COLLECTORS: EdgeCollectorSpec[] = [
  {
    source_id: "breaking_gnews_cn",
    name: "Google News · 中文实时头条",
    platform: "gnews_cn",
    category: "社会新闻",
    tier: "L1",
    description: "中文全网当日重大突发新闻与实时头条",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_gnews_cn",
          platform: "gnews_cn",
          category: "社会新闻",
          region: "CN",
          rssUrl: "https://news.google.com/rss?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
        },
        nowIso
      ),
  },
  {
    source_id: "breaking_gnews_cn_biz",
    name: "Google News · 中文财经突发",
    platform: "gnews_cn_biz",
    category: "财经资讯",
    tier: "L1",
    description: "中国与全球重大财经、股市、商界人物实时快讯",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_gnews_cn_biz",
          platform: "gnews_cn_biz",
          category: "财经资讯",
          region: "CN",
          rssUrl: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
        },
        nowIso
      ),
  },
  {
    source_id: "breaking_gnews_world",
    name: "Google News · 全球重大突发",
    platform: "gnews_world",
    category: "社会新闻",
    tier: "L1",
    description: "全球重大突发事件、人物与国际头条（分钟级更新）",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_gnews_world",
          platform: "gnews_world",
          category: "社会新闻",
          region: "US",
          rssUrl: "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en",
        },
        nowIso
      ),
  },
  {
    source_id: "breaking_gnews_world_biz",
    name: "Google News · 全球财经快讯",
    platform: "gnews_world_biz",
    category: "财经资讯",
    tier: "L1",
    description: "全球金融市场、科技巨头与重磅人物实时财经快讯",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_gnews_world_biz",
          platform: "gnews_world_biz",
          category: "财经资讯",
          region: "US",
          rssUrl: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
        },
        nowIso
      ),
  },
  {
    source_id: "breaking_bbc_world",
    name: "BBC World · 全球突发要闻",
    platform: "bbc_world",
    category: "社会新闻",
    tier: "L1",
    description: "BBC 全球权威实时突发新闻电讯",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_bbc_world",
          platform: "bbc_world",
          category: "社会新闻",
          region: "GLOBAL",
          rssUrl: "https://feeds.bbci.co.uk/news/world/rss.xml",
        },
        nowIso
      ),
  },
  {
    source_id: "breaking_gnews_cn_ent",
    name: "Google News · 中文娱乐明星快讯",
    platform: "gnews_cn_ent",
    category: "娱乐综艺",
    tier: "L1",
    description: "明星动态、影视剧集、综艺八卦实时娱乐快讯",
    run: (nowIso) =>
      fetchBreakingRss(
        {
          source_id: "breaking_gnews_cn_ent",
          platform: "gnews_cn_ent",
          category: "娱乐综艺",
          region: "CN",
          rssUrl: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
        },
        nowIso
      ),
  },
  {
    source_id: "hot_weibo",
    name: "微博热搜榜",
    platform: "weibo",
    category: "社媒热榜",
    tier: "L1",
    description: "微博实时热搜与文娱热点（Edge 边缘直采）",
    run: fetchWeibo,
  },
  {
    source_id: "hot_douyin",
    name: "抖音热点榜",
    platform: "douyin",
    category: "短视频热榜",
    tier: "L1",
    description: "抖音实时热点上升词与短视频热门话题",
    run: fetchDouyinWords,
  },
  {
    source_id: "hot_douyin_aweme",
    name: "抖音爆款视频榜",
    platform: "douyin",
    category: "短视频热榜",
    tier: "L1",
    description: "抖音热门爆款短视频实时榜",
    run: fetchDouyinAweme,
  },
  {
    source_id: "hot_douyin_music",
    name: "抖音起量 BGM 榜",
    platform: "douyin",
    category: "短视频热榜",
    tier: "L1",
    description: "抖音热门飙升背景音乐榜",
    run: fetchDouyinMusic,
  },
  {
    source_id: "hot_toutiao",
    name: "今日头条热榜",
    platform: "toutiao",
    category: "社会新闻",
    tier: "L1",
    description: "今日头条全网社会热点与大众资讯风向",
    run: fetchToutiao,
  },
  {
    source_id: "horizon_hn",
    name: "Hacker News 热榜",
    platform: "hackernews",
    category: "科技资讯",
    tier: "L1",
    description: "全球极客与硅谷 AI/工程热点实时风向",
    run: fetchHackerNews,
  },
];

async function collectEdgeSources(
  forceRefresh = false,
  sourceId?: string
): Promise<{ items: RawItem[]; sources: SourceMeta[]; results: FetchResult[]; fetchedAt: string }> {
  const nowMs = Date.now();
  if (!forceRefresh && !sourceId && edgeCache && nowMs - edgeCache.fetchedAtMs < EDGE_CACHE_TTL_MS) {
    const cachedItems = Array.from(edgeCache.itemsBySource.values())
      .flat()
      .sort((a, b) => b.hot_score - a.hot_score);
    return {
      items: cachedItems,
      sources: EDGE_COLLECTORS.map((c) => edgeCache!.sources.get(c.source_id)!).filter(Boolean),
      results: [],
      fetchedAt: edgeCache.fetchedAt,
    };
  }

  const nowIso = new Date().toISOString();
  const state: EdgeCacheState = edgeCache || {
    fetchedAt: nowIso,
    fetchedAtMs: nowMs,
    itemsBySource: new Map(),
    sources: new Map(
      EDGE_COLLECTORS.map((c) => [
        c.source_id,
        {
          source_id: c.source_id,
          name: c.name,
          platform: c.platform,
          category: c.category,
          tier: c.tier,
          description: c.description,
          last_status: "idle",
          last_fetched_at: null,
          last_count: 0,
          last_error: "",
        },
      ])
    ),
  };

  const targets = sourceId
    ? EDGE_COLLECTORS.filter((c) => c.source_id === sourceId)
    : EDGE_COLLECTORS;

  const results: FetchResult[] = await Promise.all(
    targets.map(async (spec) => {
      const start = Date.now();
      try {
        const rows = await spec.run(nowIso);
        state.itemsBySource.set(spec.source_id, rows);
        state.sources.set(spec.source_id, {
          source_id: spec.source_id,
          name: spec.name,
          platform: spec.platform,
          category: spec.category,
          tier: spec.tier,
          description: spec.description,
          last_status: rows.length > 0 ? "ok" : "error",
          last_fetched_at: nowIso,
          last_count: rows.length,
          last_error: rows.length === 0 ? "上游未返回有效条目" : "",
        });
        return {
          source_id: spec.source_id,
          platform: spec.platform,
          status: rows.length > 0 ? "ok" : "error",
          fetched_count: rows.length,
          inserted_count: rows.length,
          error_message: rows.length === 0 ? "上游未返回有效条目" : "",
          duration_ms: Date.now() - start,
        } satisfies FetchResult;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const prev = state.sources.get(spec.source_id);
        state.sources.set(spec.source_id, {
          source_id: spec.source_id,
          name: spec.name,
          platform: spec.platform,
          category: spec.category,
          tier: spec.tier,
          description: spec.description,
          last_status: "error",
          last_fetched_at: prev?.last_fetched_at ?? null,
          last_count: prev?.last_count ?? 0,
          last_error: msg,
        });
        return {
          source_id: spec.source_id,
          platform: spec.platform,
          status: "error",
          fetched_count: 0,
          inserted_count: 0,
          error_message: msg,
          duration_ms: Date.now() - start,
        } satisfies FetchResult;
      }
    })
  );

  state.fetchedAt = nowIso;
  state.fetchedAtMs = nowMs;
  edgeCache = state;

  const all = Array.from(state.itemsBySource.values())
    .flat()
    .sort((a, b) => b.hot_score - a.hot_score);
  const sources = EDGE_COLLECTORS.map((c) => state.sources.get(c.source_id)!).filter(Boolean);
  return { items: all, sources, results, fetchedAt: nowIso };
}

interface WorkerEnv {
  APIFY_TOKEN?: string;
  APIFY_DOUYIN_VIDEO_ACTOR?: string;
  APIFY_DOUYIN_MUSIC_ACTOR?: string;
  DEEPSEEK_API_KEY?: string;
  GEMINI_API_KEY?: string;
  LLM_ACCESS_PASSWORD?: string;
  GITHUB_TOKEN?: string;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getManagedLlmAccess(request: Request, env: WorkerEnv) {
  const hasDeepSeek = Boolean(env.DEEPSEEK_API_KEY && env.DEEPSEEK_API_KEY.trim().length > 8);
  const hasGemini = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 8);
  const hasManagedKeys = hasDeepSeek || hasGemini;
  const expected = (env.LLM_ACCESS_PASSWORD || "").trim();
  const passwordConfigured = expected.length > 0;
  const provided = (request.headers.get("X-Access-Password") || "").trim();
  const passwordVerified =
    passwordConfigured && provided.length > 0 && constantTimeEqual(provided, expected);
  const canUseManaged = hasManagedKeys && passwordVerified;
  return {
    hasDeepSeek,
    hasGemini,
    hasManagedKeys,
    passwordConfigured,
    passwordVerified,
    canUseManaged,
  };
}

const GITHUB_EDGE_CACHE_TTL_MS = 6 * 3600 * 1000;
let githubSkillsEdgeCache: { fetchedAtMs: number; payload: Record<string, unknown> } | null = null;

const EDGE_CN_ORGS = new Set([
  "deepseek-ai", "qwenlm", "bytedance", "volcengine", "thudm", "zhipuai",
  "tencent", "tencentcloudbase", "alibaba", "aliyun", "modelscope", "baidu",
  "paddlepaddle", "openmmlab", "internlm", "01-ai", "moonshotai", "baichuan-inc",
  "stepfun-ai", "minimax-ai", "siliconflow", "langgenius", "labring", "infiniflow",
  "lobehub", "chatchat-space", "hiyouga", "datawhalechina", "bilibili", "meituan",
  "jd-opensource", "netease-youdao", "netease", "antgroup", "alipay", "huawei",
  "mindspore-ai", "xiaomi", "kuaishou", "xprobe", "coze-dev", "dify-ai", "cherryhq",
  "zhayujie", "songquanpeng", "binary-husky", "yidadaa", "rockbenben", "pengzhile",
]);

function classifyRepoRegionEdge(repo: any): { region: "CN" | "GLOBAL"; reason: string } {
  const login = String(repo?.owner?.login || "").trim().toLowerCase();
  const desc = String(repo?.description || "");
  const homepage = String(repo?.homepage || "").toLowerCase();
  const topics: string[] = Array.isArray(repo?.topics) ? repo.topics.map((t: any) => String(t).toLowerCase()) : [];

  if (EDGE_CN_ORGS.has(login)) {
    return { region: "CN", reason: `命中已知中国开源团队/组织（${login}）` };
  }
  if (homepage.includes("gitee.com") || homepage.includes("feishu.cn") || desc.toLowerCase().includes("gitee.com")) {
    return { region: "CN", reason: "包含 Gitee / 飞书等国内站点入口" };
  }
  if ((desc.match(/[\u4e00-\u9fff]/g) || []).length >= 2) {
    return { region: "CN", reason: "项目简介包含中文说明" };
  }
  if (topics.some((t) => /[\u4e00-\u9fff]/.test(t) || ["chinese", "zh-cn", "cn", "china"].includes(t))) {
    return { region: "CN", reason: "主题标签含中文/中国社区标识" };
  }
  if (/中文|国产|国内|wechat|weixin|公众号|小红书|抖音|bilibili|feishu|dingtalk/i.test(desc)) {
    return { region: "CN", reason: "简介涉及中文生态或国内平台" };
  }
  return { region: "GLOBAL", reason: "默认归入全球开源生态（未命中 CN 启发式特征）" };
}

const EDGE_SPECIAL_TRACK_RULES: Array<[string, string[]]> = [
  [
    "ui_design",
    [
      "ui", "ux", "figma", "design-system", "design system", "shadcn", "tailwind",
      "component", "wireframe", "storyboard", "prototype", "landing page", "stitch",
      "theme", "design", "前端", "界面", "组件", "设计系统", "设计",
    ],
  ],
  [
    "video_motion",
    [
      "remotion", "manim", "motion", "animation", "keyframe", "after effects",
      "lottie", "gsap", "three.js", "webgl", "shader", "subtitle", "caption",
      "ffmpeg", "capcut", "jianying", "video-edit", "video edit", "timeline",
      "transition", "kinetic", "动效", "动画", "剪辑", "字幕", "转场", "片头",
    ],
  ],
  [
    "image_gen",
    [
      "comfyui", "stable-diffusion", "stable diffusion", "flux", "midjourney",
      "sdxl", "lora", "controlnet", "text-to-image", "image-gen", "image generation",
      "imagen", "diffusion", "inpainting", "upscal", "poster", "infographic",
      "comic", "manga", "sticker", "生图", "文生图", "出图", "绘画", "海报", "漫画", "图像生成",
    ],
  ],
  [
    "video_gen",
    [
      "text-to-video", "image-to-video", "video-gen", "video generation", "sora",
      "kling", "veo", "runway", "wan2", "hunyuanvideo", "cogvideo", "mochi",
      "seedance", "hailuo", "ltx-video", "animatediff", "lip-sync", "lipsync",
      "digital human", "talking-head", "文生视频", "图生视频", "视频生成", "数字人", "口播", "可灵", "混元视频",
    ],
  ],
  [
    "data_scraping",
    [
      "crawl", "scrape", "scraping", "scraper", "crawler", "spider", "firecrawl",
      "crawl4ai", "playwright", "puppeteer", "selenium", "headless", "rss", "feed",
      "extractor", "markdownify", "browser-use", "web-search", "deep-research",
      "fetch", "monitor", "抓取", "爬虫", "采集", "情报", "监控", "订阅",
    ],
  ],
];

function classifyRepoTracksEdge(repo: any, sourceTags: string[]): string[] {
  const text = `${repo?.name || ""} ${repo?.description || ""} ${(repo?.topics || []).join(" ")}`.toLowerCase();
  const out: string[] = [];
  for (const [trackId, words] of EDGE_SPECIAL_TRACK_RULES) {
    if (sourceTags.includes(`track_${trackId}`)) {
      out.push(trackId);
      continue;
    }
    for (const w of words) {
      if (w.length <= 2) {
        const re = new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`);
        if (re.test(text)) {
          out.push(trackId);
          break;
        }
      } else if (text.includes(w)) {
        out.push(trackId);
        break;
      }
    }
  }
  return out;
}

function classifyRepoKindEdge(repo: any, sourceTags: string[]): string {
  const text = `${repo?.name || ""} ${repo?.description || ""} ${(repo?.topics || []).join(" ")}`.toLowerCase();
  if (text.includes("mcp") || sourceTags.includes("mcp_server")) return "MCP 工具";
  if (text.includes("skill.md") || text.includes("agent-skills") || sourceTags.includes("agent_skills")) return "Agent Skill";
  if (text.includes("claude-code") || text.includes("codex") || text.includes("cursor")) return "编程智能体插件";
  if (text.includes("workflow") || text.includes("automation") || text.includes("n8n") || text.includes("工作流")) return "自动化工作流";
  if (text.includes("rag") || text.includes("knowledge") || text.includes("memory") || text.includes("知识库")) return "知识库/RAG";
  if (text.includes("agent") || text.includes("智能体")) return "AI Agent 框架";
  return "开源效率工具";
}

function buildGithubHeaders(env: WorkerEnv): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": "MERIDIAN-Edge-SkillRadar/1.0 (DAVYLAB)",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (env.GITHUB_TOKEN && env.GITHUB_TOKEN.trim()) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN.trim()}`;
  }
  return headers;
}

async function fetchGithubSkillsEdge(env: WorkerEnv, forceRefresh = false): Promise<Record<string, unknown>> {
  const nowMs = Date.now();
  if (!forceRefresh && githubSkillsEdgeCache && nowMs - githubSkillsEdgeCache.fetchedAtMs < GITHUB_EDGE_CACHE_TTL_MS) {
    return { ...githubSkillsEdgeCache.payload, cached: true };
  }
  const nowIso = new Date(nowMs).toISOString();
  const since14d = new Date(nowMs - 14 * 86400 * 1000).toISOString().slice(0, 10);
  const queries: Array<[string, string]> = [
    ["topic:agent-skills stars:>=15 archived:false", "agent_skills"],
    ["topic:claude-code stars:>=30 archived:false", "claude_code"],
    ["topic:mcp-server stars:>=80 archived:false", "mcp_server"],
    ["topic:ai-agent stars:>=300 archived:false", "ai_agent"],
    ["topic:codex stars:>=30 archived:false", "codex"],
    ["智能体 OR 工作流 stars:>=120 archived:false", "cn_agent"],
    ['("ui design" OR "design system" OR shadcn OR figma) (ai OR mcp OR skill OR agent OR generator) stars:>=60 archived:false', "track_ui_design"],
    ['(remotion OR manim OR "motion graphics" OR ffmpeg) (ai OR agent OR mcp OR skill OR video) stars:>=50 archived:false', "track_video_motion"],
    ['(comfyui OR flux OR "text-to-image" OR "image generation") stars:>=150 archived:false', "track_image_gen"],
    ['("text-to-video" OR "image-to-video" OR "video generation" OR hunyuanvideo OR cogvideo OR kling) stars:>=100 archived:false', "track_video_gen"],
    ["(crawl4ai OR firecrawl OR browser-use OR scraper OR crawler OR rss) (ai OR llm OR mcp OR agent) stars:>=80 archived:false", "track_data_scraping"],
    [`(mcp OR agent OR skill OR claude OR codex) created:>=${since14d} stars:>=10 archived:false`, "rising_new"],
  ];
  const headers = buildGithubHeaders(env);
  const repoMap = new Map<string, any>();
  const tagsMap = new Map<string, Set<string>>();

  await Promise.allSettled(
    queries.map(async ([q, tag]) => {
      const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=20`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const resp = await fetch(url, { headers, signal: controller.signal });
        if (!resp.ok) return;
        const data = (await resp.json()) as { items?: any[] };
        for (const raw of data.items || []) {
          const fn = String(raw?.full_name || "").trim();
          if (!fn) continue;
          const k = fn.toLowerCase();
          const prev = repoMap.get(k);
          if (!prev || Number(raw.stargazers_count || 0) > Number(prev.stargazers_count || 0)) {
            repoMap.set(k, raw);
          }
          if (!tagsMap.has(k)) tagsMap.set(k, new Set());
          tagsMap.get(k)!.add(tag);
        }
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const items = Array.from(repoMap.entries()).map(([k, r]) => {
    const stars = Number(r.stargazers_count || 0);
    const forks = Number(r.forks_count || 0);
    const createdAt = r.created_at || null;
    const pushedAt = r.pushed_at || null;
    const ageDays = createdAt ? Math.max(0.5, (nowMs - Date.parse(createdAt)) / 86400000) : 999;
    const pushedDays = pushedAt ? Math.max(0.5, (nowMs - Date.parse(pushedAt)) / 86400000) : 999;
    const { region, reason } = classifyRepoRegionEdge(r);
    const sourceTags = Array.from(tagsMap.get(k) || []);
    const isNewVelocity = ageDays <= 21;
    const weeklyDelta = isNewVelocity ? Math.round((stars / Math.max(ageDays, 1)) * Math.min(7, ageDays)) : null;
    const growthPct =
      weeklyDelta !== null && stars > weeklyDelta && stars - weeklyDelta >= 5
        ? Math.round((weeklyDelta / (stars - weeklyDelta)) * 1000) / 10
        : null;
    const recencyBonus = pushedDays <= 7 ? 18 : pushedDays <= 30 ? 12 : pushedDays <= 90 ? 5 : -6;
    const forkRatio = stars > 0 ? forks / stars : 0;
    const globalScore = Math.round(Math.min(99.9, Math.pow(stars, 0.28) * 6.5 + recencyBonus + Math.min(14, forkRatio * 45)) * 10) / 10;

    return {
      full_name: String(r.full_name || ""),
      name: String(r.name || ""),
      owner_login: String(r.owner?.login || ""),
      owner_avatar: String(r.owner?.avatar_url || ""),
      html_url: String(r.html_url || `https://github.com/${r.full_name}`),
      homepage: String(r.homepage || ""),
      description: String(r.description || "").trim(),
      language: String(r.language || "Multi/Markdown"),
      license: String(r.license?.spdx_id || r.license?.name || "未标注"),
      topics: Array.isArray(r.topics) ? r.topics.slice(0, 10).map(String) : [],
      stars,
      forks,
      open_issues: Number(r.open_issues_count || 0),
      created_at: createdAt,
      pushed_at: pushedAt,
      age_days: Math.round(ageDays * 10) / 10,
      region,
      region_reason: reason,
      skill_kind: classifyRepoKindEdge(r, sourceTags),
      special_tracks: classifyRepoTracksEdge(r, sourceTags),
      source_tags: sourceTags.sort(),
      stars_7d_delta: weeklyDelta,
      stars_7d_pct: growthPct,
      delta_source: isNewVelocity ? "new_repo_velocity" : "none",
      delta_note: isNewVelocity
        ? `近 ${Math.round(ageDays)} 天新建仓库增速折算（估算）`
        : "实时通道不含 7 日历史快照，完整 Δ7d 请看定时快照",
      global_score: globalScore,
    };
  });

  items.sort((a, b) => b.stars - a.stars || b.global_score - a.global_score);
  const pickedMap = new Map<string, (typeof items)[number]>();
  for (const [trackId] of EDGE_SPECIAL_TRACK_RULES) {
    for (const it of items.filter((x) => x.special_tracks.includes(trackId)).slice(0, 18)) {
      pickedMap.set(it.full_name.toLowerCase(), it);
    }
  }
  for (const it of items) {
    if (pickedMap.size >= 140) break;
    pickedMap.set(it.full_name.toLowerCase(), it);
  }
  const limited = Array.from(pickedMap.values()).sort(
    (a, b) => b.stars - a.stars || b.global_score - a.global_score
  );
  const cnCount = limited.filter((i) => i.region === "CN").length;
  const byTrack: Record<string, number> = {};
  for (const [trackId] of EDGE_SPECIAL_TRACK_RULES) {
    byTrack[trackId] = limited.filter((i) => i.special_tracks.includes(trackId)).length;
  }
  const payload: Record<string, unknown> = {
    schema: "davylab.whimsybox.skills.v1",
    brand: "DAVYLAB",
    generated_at: nowIso,
    data_source: "edge_live_github",
    scope: "ai-agent-skills-mcp-workflows",
    history_days_count: 0,
    weekly_delta_mode: "new_repo_velocity",
    counts: {
      total: limited.length,
      cn: cnCount,
      global: limited.length - cnCount,
      with_weekly_delta: limited.filter((i) => i.stars_7d_delta !== null).length,
      by_track: byTrack,
    },
    items: limited,
  };
  if (limited.length > 0) {
    githubSkillsEdgeCache = { fetchedAtMs: nowMs, payload };
  }
  return payload;
}

const ALLOWED_LLM_UPSTREAMS: Record<string, string[]> = {
  "api.deepseek.com": ["/v1/chat/completions", "/chat/completions"],
  "generativelanguage.googleapis.com": [
    "/v1beta/openai/chat/completions",
    "/v1beta/interactions",
  ],
  "api.openai.com": ["/v1/chat/completions"],
  "openrouter.ai": ["/api/v1/chat/completions"],
};

const MAX_LLM_BODY_BYTES = 160_000;

interface NewsFactArticle {
  title: string;
  source: string;
  published_at: string;
  url: string;
  snippet: string;
  excerpt: string;
}

function parseNewsRssXml(xml: string, fallbackSource: string): NewsFactArticle[] {
  const results: NewsFactArticle[] = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches.slice(0, 10)) {
    const titleRaw = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    const linkRaw = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "";
    const descRaw = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || "";
    const pubRaw = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || "";
    const srcRaw =
      block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ||
      block.match(/<News:Source[^>]*>([\s\S]*?)<\/News:Source>/i)?.[1] ||
      fallbackSource;
    const title = decodeXmlEntities(titleRaw);
    const url = decodeXmlEntities(linkRaw);
    const snippet = decodeXmlEntities(descRaw).slice(0, 360);
    if (!title) continue;
    results.push({
      title,
      source: decodeXmlEntities(srcRaw) || fallbackSource,
      published_at: decodeXmlEntities(pubRaw),
      url,
      snippet,
      excerpt: "",
    });
  }
  return results;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 5500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml, text/html;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
    });
    if (!resp.ok) return "";
    return await resp.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

function buildCompactNewsQuery(raw: string): string {
  const cleaned = raw
    .replace(/[《》「」【】“”"'：:，,。！？!?]/g, " ")
    .replace(/(发布|公布|出炉|官宣|回应|热议|刷屏|最新|重磅|突然|刚刚|到底|怎么看)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const parts = cleaned.split(" ").filter((p) => p.length >= 2);
  if (parts.length >= 2) return parts.slice(0, 3).join(" ");
  return cleaned.slice(0, 14) || raw.slice(0, 14);
}

function extractReadableExcerpt(html: string): string {
  if (!html) return "";
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");
  const paras: string[] = [];
  const pMatches = cleaned.match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
  for (const p of pMatches) {
    const text = decodeXmlEntities(p);
    if (text.length < 24 || text.length > 420) continue;
    if (/版权所有|违法和不良信息|ICP备|下载客户端|扫码关注|责任编辑|免责声明/.test(text)) continue;
    paras.push(text);
  }
  if (paras.length === 0) return "";
  // Prioritize paragraphs containing numbers, percentages, metrics, or policy terms
  const scored = paras.map((text, idx) => {
    const hasNum = /\d+(\.\d+)?(%|万|亿|元|项|家|倍|年|月|日|吨|公里|人次)/.test(text) ? 3 : 0;
    const earlyBonus = idx < 5 ? 1.5 : 0;
    return { text, idx, score: hasNum + earlyBonus };
  });
  const top = scored
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, 5)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.text);
  return top.join("\n").slice(0, 950);
}

async function researchPublicFacts(
  query: string,
  extraUrls: string[] = []
): Promise<{ query: string; fetched_at: string; articles: NewsFactArticle[]; sources_checked: string[] }> {
  const cleanQ = query.trim().slice(0, 120);
  const compactQ = buildCompactNewsQuery(cleanQ);
  const nowIso = new Date().toISOString();
  const sourcesChecked: string[] = [];

  const queriesToRun = compactQ && compactQ !== cleanQ ? [cleanQ, compactQ] : [cleanQ];
  const fetchTasks: Array<Promise<{ src: string; xml: string }>> = [];
  for (const q of queriesToRun) {
    fetchTasks.push(
      fetchTextWithTimeout(
        `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`,
        5500
      ).then((xml) => ({ src: "google_news_rss", xml })),
      fetchTextWithTimeout(
        `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`,
        5500
      ).then((xml) => ({ src: "bing_news_rss", xml }))
    );
  }

  const settled = await Promise.all(fetchTasks);
  const combined: NewsFactArticle[] = [];
  for (const r of settled) {
    if (!r.xml) continue;
    const parsed = parseNewsRssXml(
      r.xml,
      r.src === "google_news_rss" ? "Google News" : "Bing News"
    );
    if (parsed.length > 0) {
      sourcesChecked.push(r.src);
      combined.push(...parsed);
    }
  }

  // Deduplicate by normalized title prefix
  const seen = new Set<string>();
  const unique: NewsFactArticle[] = [];
  for (const art of combined) {
    const key = art.title.replace(/[\s\-_|·，。！？「」【】]/g, "").slice(0, 20).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(art);
    if (unique.length >= 8) break;
  }

  // Enrich up to 3 direct readable URLs (either from search or extraUrls)
  const candidateUrls: Array<{ idx: number; url: string }> = [];
  unique.forEach((a, idx) => {
    if (
      a.url &&
      /^https?:\/\//i.test(a.url) &&
      !/news\.google\.com\/rss\/articles|s\.weibo\.com|douyin\.com\/search/i.test(a.url)
    ) {
      candidateUrls.push({ idx, url: a.url });
    }
  });

  await Promise.all(
    candidateUrls.slice(0, 3).map(async ({ idx, url }) => {
      let targetUrl = url;
      try {
        const u = new URL(url);
        const unwrapped = u.searchParams.get("url");
        if (unwrapped && /^https?:\/\//i.test(unwrapped)) {
          targetUrl = unwrapped;
        }
      } catch {
        // keep original
      }
      const html = await fetchTextWithTimeout(targetUrl, 4000);
      const excerpt = extractReadableExcerpt(html);
      if (excerpt) {
        unique[idx].excerpt = excerpt;
        unique[idx].url = targetUrl;
      }
    })
  );

  // Also attempt extra source URLs passed from Radar items (skip search pages)
  const cleanExtras = extraUrls
    .filter(
      (u) =>
        typeof u === "string" &&
        /^https?:\/\//i.test(u) &&
        !/s\.weibo\.com|douyin\.com\/search|news\.google\.com/i.test(u)
    )
    .slice(0, 2);
  if (cleanExtras.length > 0) {
    const extraResults = await Promise.all(
      cleanExtras.map(async (u) => {
        const html = await fetchTextWithTimeout(u, 4000);
        const excerpt = extractReadableExcerpt(html);
        if (!excerpt) return null;
        const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || cleanQ;
        return {
          title: decodeXmlEntities(titleMatch).slice(0, 120),
          source: new URL(u).hostname.replace(/^www\./, ""),
          published_at: nowIso,
          url: u,
          snippet: excerpt.slice(0, 240),
          excerpt,
        } satisfies NewsFactArticle;
      })
    );
    for (const item of extraResults) {
      if (item) {
        sourcesChecked.push("direct_url_extract");
        unique.unshift(item);
      }
    }
  }

  return {
    query: cleanQ,
    fetched_at: nowIso,
    articles: unique.slice(0, 8),
    sources_checked: Array.from(new Set(sourcesChecked)),
  };
}

function resolveAllowedLlmUpstream(raw: unknown): { url: URL; host: string } | null {
  const candidate =
    typeof raw === "string" && raw.trim()
      ? raw.trim()
      : "https://api.deepseek.com/v1/chat/completions";
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const allowedPaths = ALLOWED_LLM_UPSTREAMS[host];
  if (!allowedPaths) return null;
  const normPath = parsed.pathname.replace(/\/+$/, "");
  if (!allowedPaths.includes(normPath)) return null;
  return { url: parsed, host };
}

async function fetchApifyActorRows(
  actorId: string,
  token: string,
  mode: "last" | "sync"
): Promise<any[]> {
  const normId = actorId.trim().replace(/\//g, "~");
  if (!normId || !token) return [];
  if (mode === "last") {
    const lastResp = await fetch(
      `https://api.apify.com/v2/acts/${normId}/runs/last/dataset/items?token=${encodeURIComponent(token)}&limit=35&clean=true`
    );
    if (lastResp.ok) {
      const data = await lastResp.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  }
  const syncResp = await fetch(
    `https://api.apify.com/v2/acts/${normId}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&limit=35&clean=true`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }
  );
  if (!syncResp.ok) return [];
  const data = await syncResp.json();
  return Array.isArray(data) ? data : [];
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80:")) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

interface ParsedFeedEntry {
  title: string;
  url: string;
  summary: string;
  author: string;
  published_at: string;
  image_count: number;
  is_sticker_post: boolean;
}

function parseRssOrAtomXml(xml: string, fallbackAuthor: string): ParsedFeedEntry[] {
  const results: ParsedFeedEntry[] = [];
  const rssBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const atomBlocks = rssBlocks.length > 0 ? [] : xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
  const blocks = rssBlocks.length > 0 ? rssBlocks : atomBlocks;
  const nowIso = new Date().toISOString();

  for (const block of blocks.slice(0, 40)) {
    const titleRaw = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    const title = decodeXmlEntities(titleRaw);
    if (!title) continue;

    let link = "";
    const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
    if (hrefMatch?.[1]) {
      link = decodeXmlEntities(hrefMatch[1]);
    } else {
      const linkRaw = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "";
      link = decodeXmlEntities(linkRaw);
    }

    const contentRaw =
      block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i)?.[1] ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ||
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ||
      "";
    const imageCount = (contentRaw.match(/<img\b/gi) || []).length;
    const summary = decodeXmlEntities(contentRaw).slice(0, 380);
    const isSticker =
      /item_show_type["']?\s*[:=]\s*["']?8\b/i.test(contentRaw) ||
      /贴图|图集|小绿书|组图/.test(title) ||
      (imageCount >= 3 && summary.length < 220);

    const authorRaw =
      block.match(/<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/i)?.[1] ||
      block.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1] ||
      block.match(/<author[^>]*>([\s\S]*?)<\/author>/i)?.[1] ||
      block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ||
      fallbackAuthor;
    const pubRaw =
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ||
      block.match(/<published[^>]*>([\s\S]*?)<\/published>/i)?.[1] ||
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1] ||
      "";
    const pubTs = pubRaw ? Date.parse(decodeXmlEntities(pubRaw)) : NaN;
    const published_at = Number.isFinite(pubTs) ? new Date(pubTs).toISOString() : nowIso;

    results.push({
      title,
      url: link,
      summary,
      author: decodeXmlEntities(authorRaw) || fallbackAuthor,
      published_at,
      image_count: imageCount,
      is_sticker_post: isSticker,
    });
  }
  return results;
}

const DOMAIN_QUERY_HINTS: Record<string, string> = {
  AI前沿: "AI",
  科技应用: "科技",
  财经商业: "商业",
  消费研究: "评测",
  知识科普: "科普",
  社会观察: "杂志",
};

const AMBIGUOUS_ACCOUNT_HINTS: Record<string, string> = {
  量子位: "量子位 AI",
  人物: "人物 杂志",
  果壳: "果壳 科普",
  博物: "博物 科普",
  混知: "混知 科普",
  机器之心: "机器之心 AI",
  新智元: "新智元 AI",
  晚点latepost: "晚点LatePost",
};

async function fetchL2BenchmarkArticles(
  accountName: string,
  category = ""
): Promise<{
  account: string;
  fetched_at: string;
  articles: NewsFactArticle[];
  sources_checked: string[];
}> {
  const cleanName = accountName.trim().slice(0, 60);
  const nameLower = cleanName.toLowerCase();
  const nowIso = new Date().toISOString();
  const sourcesChecked: string[] = [];

  const disambiguated =
    AMBIGUOUS_ACCOUNT_HINTS[nameLower] ||
    `${cleanName} ${DOMAIN_QUERY_HINTS[category] || ""}`.trim();

  const tasks: Array<Promise<{ src: string; xml: string }>> = [
    fetchTextWithTimeout(
      `https://www.bing.com/news/search?q=${encodeURIComponent(disambiguated)}&format=rss`,
      5500
    ).then((xml) => ({ src: "bing_news_disambiguated", xml })),
    fetchTextWithTimeout(
      `https://www.bing.com/news/search?q=${encodeURIComponent(`${cleanName} 公众号`)}&format=rss`,
      5500
    ).then((xml) => ({ src: "bing_news_mp", xml })),
    fetchTextWithTimeout(
      `https://www.bing.com/news/search?q=${encodeURIComponent(cleanName)}&format=rss`,
      5500
    ).then((xml) => ({ src: "bing_news_exact", xml })),
    fetchTextWithTimeout(
      `https://news.google.com/rss/search?q=${encodeURIComponent(disambiguated)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`,
      5500
    ).then((xml) => ({ src: "google_news_disambiguated", xml })),
  ];

  const settled = await Promise.all(tasks);
  const combined: NewsFactArticle[] = [];
  for (const r of settled) {
    if (!r.xml) continue;
    const parsed = parseNewsRssXml(r.xml, cleanName);
    if (parsed.length > 0) {
      sourcesChecked.push(r.src);
      combined.push(...parsed);
    }
  }

  const shortAlias = nameLower.replace(/(公众号|官方|研究室|研究所|实验室|周刊)$/g, "").trim();
  const seen = new Set<string>();
  const unique: NewsFactArticle[] = [];

  // Filter obvious non-media physics/PR noise for ambiguous names like 量子位
  const filtered = combined.filter((art) => {
    const text = `${art.title} ${art.snippet}`;
    if (nameLower === "量子位" && /微云全息|NASDAQ|HOLO|量子点|空穴自旋|超导量子比特芯片通稿/i.test(text)) {
      return false;
    }
    return true;
  });

  // Prioritize articles whose source or title explicitly references this benchmark account
  const ranked = [...filtered].sort((a, b) => {
    const score = (art: NewsFactArticle) => {
      const srcLower = art.source.toLowerCase();
      const titleLower = art.title.toLowerCase();
      if (srcLower.includes(nameLower)) return 5;
      if (titleLower.includes(nameLower)) return 4;
      if (shortAlias.length >= 2 && (srcLower.includes(shortAlias) || titleLower.includes(shortAlias))) return 2;
      if (category && `${art.title} ${art.snippet}`.includes(category.slice(0, 2))) return 1;
      return 0;
    };
    return score(b) - score(a);
  });

  for (const art of ranked) {
    const key = art.title.replace(/[\s\-_|·，。！？「」【】]/g, "").slice(0, 22).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(art);
    if (unique.length >= 12) break;
  }

  // Enrich top 2 direct readable URLs with numeric/key excerpts
  const readable = unique
    .map((a, idx) => ({ a, idx }))
    .filter(
      ({ a }) =>
        a.url &&
        /^https?:\/\//i.test(a.url) &&
        !/news\.google\.com\/rss\/articles|mp\.weixin\.qq\.com/i.test(a.url)
    )
    .slice(0, 2);

  await Promise.all(
    readable.map(async ({ a, idx }) => {
      let target = a.url;
      try {
        const parsed = new URL(a.url);
        const bingTarget = parsed.searchParams.get("url");
        if (bingTarget && /^https?:\/\//i.test(bingTarget)) target = bingTarget;
      } catch {
        // ignore
      }
      const html = await fetchTextWithTimeout(target, 4000);
      const excerpt = extractReadableExcerpt(html);
      if (excerpt) unique[idx].excerpt = excerpt;
    })
  );

  return {
    account: cleanName,
    fetched_at: nowIso,
    articles: unique,
    sources_checked: Array.from(new Set(sourcesChecked)),
  };
}

function normalizeApifyRows(rows: any[], kind: "hot_video" | "hot_music", nowIso: string): RawItem[] {
  return rows
    .slice(0, 35)
    .map((r, i) => {
      const isMusic = kind === "hot_music";
      const titleRaw = isMusic
        ? String(r.title || r.musicTitle || r.soundName || r.name || "").trim()
        : String(r.desc || r.title || r.text || r.videoTitle || r.word || "").trim();
      if (!titleRaw) return null;
      const author = String(
        typeof r.author === "object" && r.author
          ? r.author.nickname || r.author.name || ""
          : r.authorName || r.artist || r.author || ""
      ).trim();
      const digg = Number(r.statistics?.digg_count || r.diggCount || r.likes || r.likeCount || 0);
      const userCount = Number(r.user_count || r.useCount || r.usageCount || r.hot_value || r.hotValue || digg || 0);
      const url = String(
        r.url ||
          r.webVideoUrl ||
          r.shareUrl ||
          r.playUrl ||
          `https://www.douyin.com/search/${encodeURIComponent(titleRaw.slice(0, 40))}`
      ).trim();
      return {
        id: (isMusic ? 700 : 600) + i,
        item_hash: hashKey(`apify_${kind}|${titleRaw}|${author}`),
        source_id: isMusic ? "hot_douyin_music" : "hot_douyin_aweme",
        platform: "douyin",
        category: "短视频热榜",
        title: isMusic ? `🎵 ${titleRaw}${author ? ` - ${author}` : ""}` : titleRaw.slice(0, 120),
        summary: isMusic
          ? `Apify 抖音起量 BGM · 使用量 ${userCount}`
          : `Apify 抖音爆款视频 · 热度 ${userCount}${digg ? ` · 点赞 ${digg}` : ""}`,
        url,
        author,
        rank: i + 1,
        hot_score: Math.max(50, Number((98 - i * 1.3).toFixed(2))),
        metrics: { hot_value: userCount, digg_count: digg, user_count: userCount, dimension: kind, provider: "apify" },
        region: "CN",
        sub_sector: "",
        published_at: nowIso,
        fetched_at: nowIso,
      } as RawItem;
    })
    .filter((x): x is RawItem => Boolean(x));
}

export default {
  async fetch(request: Request, env: WorkerEnv = {}): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return new Response(JSON.stringify({ status: "ok", service: "meridian-edge-worker" }), {
        headers: CORS_HEADERS,
      });
    }
    if (url.pathname === "/api/douyin/apify") {
      const nowIso = new Date().toISOString();
      const token = env.APIFY_TOKEN || "";
      const videoActor = url.searchParams.get("video_actor") || env.APIFY_DOUYIN_VIDEO_ACTOR || "";
      const musicActor = url.searchParams.get("music_actor") || env.APIFY_DOUYIN_MUSIC_ACTOR || "";
      const mode = url.searchParams.get("mode") === "sync" ? "sync" : "last";
      if (!token) {
        return new Response(
          JSON.stringify({ error: "Worker 未配置 APIFY_TOKEN Secret", items: [] }),
          { status: 400, headers: CORS_HEADERS }
        );
      }
      const [vRows, mRows] = await Promise.all([
        videoActor ? fetchApifyActorRows(videoActor, token, mode) : Promise.resolve([]),
        musicActor ? fetchApifyActorRows(musicActor, token, mode) : Promise.resolve([]),
      ]);
      const items = [
        ...normalizeApifyRows(vRows, "hot_video", nowIso),
        ...normalizeApifyRows(mRows, "hot_music", nowIso),
      ];
      return new Response(JSON.stringify({ generated_at: nowIso, mode, total: items.length, items }), {
        headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" },
      });
    }
    if (url.pathname === "/api/douyin/radar") {
      const nowIso = new Date().toISOString();
      const [words, videos, music] = await Promise.allSettled([
        fetchDouyinWords(nowIso),
        fetchDouyinAweme(nowIso),
        fetchDouyinMusic(nowIso),
      ]);
      const items: RawItem[] = [
        ...(words.status === "fulfilled" ? words.value : []),
        ...(videos.status === "fulfilled" ? videos.value : []),
        ...(music.status === "fulfilled" ? music.value : []),
      ];
      return new Response(JSON.stringify({ generated_at: nowIso, total: items.length, items }), {
        headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" },
      });
    }
    if (url.pathname === "/api/wechat/resolve") {
      const targetUrl = url.searchParams.get("url") || "";
      const accountName = url.searchParams.get("name") || "";
      const info = await resolveWechatAccount(targetUrl, accountName);
      return new Response(JSON.stringify(info), { headers: CORS_HEADERS });
    }
    if (url.pathname === "/api/sources") {
      const force = url.searchParams.get("force") === "1";
      const { sources } = await collectEdgeSources(force);
      return new Response(JSON.stringify(sources), {
        headers: { ...CORS_HEADERS, "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/api/stats") {
      const force = url.searchParams.get("force") === "1";
      const { items, fetchedAt } = await collectEdgeSources(force);
      const by_platform: Record<string, number> = {};
      const by_category: Record<string, number> = {};
      for (const it of items) {
        by_platform[it.platform] = (by_platform[it.platform] || 0) + 1;
        by_category[it.category] = (by_category[it.category] || 0) + 1;
      }
      return new Response(
        JSON.stringify({
          total_items: items.length,
          by_platform,
          by_category,
          last_fetched_at: fetchedAt,
        }),
        { headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
      );
    }
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const platform = url.searchParams.get("platform") || "";
      const category = url.searchParams.get("category") || "";
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
      const { items } = await collectEdgeSources(false);
      const tokens = q.split(/\s+/).filter(Boolean);
      let filtered = items.filter((i) => {
        if (platform && i.platform !== platform) return false;
        if (category && i.category !== category) return false;
        if (tokens.length === 0) return true;
        const hay = `${i.title} ${i.summary} ${i.category} ${i.platform}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      });
      return new Response(
        JSON.stringify({ query: q, total: filtered.length, items: filtered.slice(0, limit) }),
        { headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
      );
    }
    if (url.pathname === "/api/items" || url.pathname === "/api/v1/items") {
      const force = url.searchParams.get("force") === "1";
      const platform = url.searchParams.get("platform") || "";
      const category = url.searchParams.get("category") || "";
      const sourceId = url.searchParams.get("source_id") || "";
      const hours = Number(url.searchParams.get("hours") || 0);
      const sortBy = url.searchParams.get("sort_by") || "hot_score";
      const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 90)));

      const { items, fetchedAt } = await collectEdgeSources(force);
      let list = [...items];
      if (platform) list = list.filter((i) => i.platform === platform);
      if (category) list = list.filter((i) => i.category === category);
      if (sourceId) list = list.filter((i) => i.source_id === sourceId);
      if (hours > 0) {
        const cutoffMs = Date.now() - hours * 3_600_000;
        const within = list.filter((i) => {
          const ts = Date.parse(i.published_at || i.fetched_at || "");
          return Number.isFinite(ts) && ts >= cutoffMs;
        });
        if (within.length > 0) list = within;
      }
      if (sortBy === "fetched_at") {
        list.sort((a, b) =>
          (b.published_at || b.fetched_at || "").localeCompare(a.published_at || a.fetched_at || "")
        );
      } else {
        list.sort((a, b) => b.hot_score - a.hot_score);
      }
      return new Response(
        JSON.stringify({
          total: list.length,
          generated_at: fetchedAt,
          items: list.slice(offset, offset + limit),
        }),
        {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=60" },
        }
      );
    }
    if (url.pathname === "/api/llm/status") {
      const access = getManagedLlmAccess(request, env);
      return new Response(
        JSON.stringify({
          deepseek_managed: access.canUseManaged && access.hasDeepSeek,
          gemini_managed: access.canUseManaged && access.hasGemini,
          password_required: access.hasManagedKeys,
          password_configured: access.passwordConfigured,
          password_verified: access.passwordVerified,
        }),
        { headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
      );
    }
    if (url.pathname === "/api/l2/benchmark-fetch" && request.method === "POST") {
      try {
        const body = (await request.json()) as { name?: string; category?: string };
        const name = String(body?.name || "").trim();
        if (!name) {
          return new Response(JSON.stringify({ error: "Missing account name" }), {
            status: 400,
            headers: CORS_HEADERS,
          });
        }
        const data = await fetchL2BenchmarkArticles(name, String(body?.category || ""));
        return new Response(JSON.stringify(data), {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Benchmark fetch failed",
            articles: [],
          }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/l2/rss-proxy" && request.method === "POST") {
      try {
        const body = (await request.json()) as { url?: string; author?: string };
        const rawUrl = String(body?.url || "").trim();
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          return new Response(JSON.stringify({ error: "Invalid RSS URL" }), {
            status: 400,
            headers: CORS_HEADERS,
          });
        }
        if (parsed.protocol !== "https:" || isBlockedPrivateHost(parsed.hostname)) {
          return new Response(
            JSON.stringify({ error: "Only public HTTPS RSS/Atom URLs are allowed" }),
            { status: 403, headers: CORS_HEADERS }
          );
        }
        const xml = await fetchTextWithTimeout(parsed.toString(), 7500);
        if (!xml || xml.length > 1_200_000) {
          return new Response(
            JSON.stringify({ error: "RSS source empty or too large", items: [] }),
            { status: 502, headers: CORS_HEADERS }
          );
        }
        const items = parseRssOrAtomXml(xml, String(body?.author || parsed.hostname));
        return new Response(
          JSON.stringify({
            url: parsed.toString(),
            fetched_at: new Date().toISOString(),
            items,
          }),
          { headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" } }
        );
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: err instanceof Error ? err.message : "RSS proxy failed",
            items: [],
          }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/research/facts" && request.method === "POST") {
      try {
        const body = (await request.json()) as { query?: string; urls?: string[] };
        const q = String(body?.query || "").trim();
        if (!q) {
          return new Response(JSON.stringify({ error: "Missing query" }), {
            status: 400,
            headers: CORS_HEADERS,
          });
        }
        const data = await researchPublicFacts(q, Array.isArray(body?.urls) ? body.urls : []);
        return new Response(JSON.stringify(data), {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Fact research failed",
            articles: [],
          }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/llm/gemini-interactions" && request.method === "POST") {
      try {
        const rawBodyText = await request.text();
        if (rawBodyText.length > MAX_LLM_BODY_BYTES) {
          return new Response(
            JSON.stringify({ error: "Request payload too large (max 160KB)" }),
            { status: 413, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
          );
        }
        const headerKey =
          (request.headers.get("x-goog-api-key") || "").trim() ||
          (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
        let apiKey = "";
        if (headerKey.length >= 10) {
          apiKey = headerKey;
        } else {
          const access = getManagedLlmAccess(request, env);
          if (access.canUseManaged && access.hasGemini) {
            apiKey = (env.GEMINI_API_KEY || "").trim();
          } else {
            return new Response(
              JSON.stringify({
                error: access.passwordConfigured
                  ? "需要输入平台访问密码才能使用托管 Gemini API，或在「AI 引擎」中填写您自己的本地 API Key。"
                  : "托管 Gemini API 已锁定（尚未配置 LLM_ACCESS_PASSWORD），请在「AI 引擎」中填写您自己的本地 API Key。",
                code: "ACCESS_PASSWORD_REQUIRED",
              }),
              { status: 401, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
            );
          }
        }
        const apiRevision = request.headers.get("Api-Revision") || "2026-05-20";
        const upstreamResp = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
              "Api-Revision": apiRevision,
            },
            body: rawBodyText,
          }
        );
        const respText = await upstreamResp.text();
        return new Response(respText, {
          status: upstreamResp.status,
          headers: { ...CORS_HEADERS, "Cache-Control": "no-store" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Gemini interactions proxy failed",
          }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (
      (url.pathname === "/api/llm/chat" || url.pathname === "/api/deepseek/review") &&
      request.method === "POST"
    ) {
      try {
        const rawBodyText = await request.text();
        if (rawBodyText.length > MAX_LLM_BODY_BYTES) {
          return new Response(
            JSON.stringify({ error: "Request payload too large (max 160KB)" }),
            { status: 413, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
          );
        }
        const body = JSON.parse(rawBodyText) as Record<string, unknown>;
        const resolved = resolveAllowedLlmUpstream(body.upstream_url);
        if (!resolved) {
          return new Response(
            JSON.stringify({
              error:
                "Blocked upstream_url: only allowlisted HTTPS LLM endpoints (DeepSeek / Gemini / OpenAI / OpenRouter) are permitted.",
            }),
            { status: 403, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
          );
        }
        let authHeader = request.headers.get("Authorization") || "";
        if (!authHeader.startsWith("Bearer ") || authHeader.length < 14) {
          const access = getManagedLlmAccess(request, env);
          if (resolved.host === "api.deepseek.com" && access.canUseManaged && access.hasDeepSeek) {
            authHeader = `Bearer ${(env.DEEPSEEK_API_KEY || "").trim()}`;
          } else if (
            resolved.host === "generativelanguage.googleapis.com" &&
            access.canUseManaged &&
            access.hasGemini
          ) {
            authHeader = `Bearer ${(env.GEMINI_API_KEY || "").trim()}`;
          } else {
            return new Response(
              JSON.stringify({
                error: access.passwordConfigured
                  ? "需要输入平台访问密码才能使用托管 AI API，或在「AI 引擎」中填写您自己的本地 API Key。"
                  : "托管 AI API 已锁定，请在「AI 引擎」中填写您自己的本地 API Key。",
                code: "ACCESS_PASSWORD_REQUIRED",
              }),
              { status: 401, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
            );
          }
        }
        const forwardPayload: Record<string, unknown> = { ...body };
        delete forwardPayload.upstream_url;
        const upstreamResp = await fetch(resolved.url.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: authHeader,
          },
          body: JSON.stringify(forwardPayload),
        });
        const respText = await upstreamResp.text();
        return new Response(respText, {
          status: upstreamResp.status,
          headers: { ...CORS_HEADERS, "Cache-Control": "no-store" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            error: err instanceof Error ? err.message : "LLM proxy failed",
          }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/github/skills" && request.method === "GET") {
      try {
        const refresh = url.searchParams.get("refresh") === "1";
        const data = await fetchGithubSkillsEdge(env, refresh);
        const count = Number((data.counts as any)?.total || 0);
        if (count === 0) {
          return new Response(
            JSON.stringify({ error: "GitHub API rate-limited or unreachable", ...data }),
            { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
          );
        }
        return new Response(JSON.stringify(data), {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=1800" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err instanceof Error ? err.message : "GitHub skills fetch failed" }),
          { status: 502, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/github/readme" && request.method === "GET") {
      const repo = (url.searchParams.get("repo") || "").trim();
      if (!/^[A-Za-z0-9_.\-]+\/[A-Za-z0-9_.\-]+$/.test(repo)) {
        return new Response(JSON.stringify({ error: "Invalid repo parameter" }), {
          status: 400,
          headers: CORS_HEADERS,
        });
      }
      try {
        const resp = await fetch(`https://api.github.com/repos/${repo}/readme`, {
          headers: {
            ...buildGithubHeaders(env),
            Accept: "application/vnd.github.raw+json",
          },
        });
        if (!resp.ok) {
          return new Response(
            JSON.stringify({ error: `README HTTP ${resp.status}`, repo, readme: "" }),
            { status: resp.status === 404 ? 404 : 502, headers: CORS_HEADERS }
          );
        }
        const text = (await resp.text()).slice(0, 6000);
        return new Response(JSON.stringify({ repo, readme: text }), {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=3600" },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ error: err instanceof Error ? err.message : "README fetch failed", repo, readme: "" }),
          { status: 502, headers: CORS_HEADERS }
        );
      }
    }
    if (url.pathname === "/api/collect/run" && request.method === "POST") {
      const sourceId = url.searchParams.get("source_id") || undefined;
      if (sourceId && !EDGE_COLLECTORS.some((c) => c.source_id === sourceId)) {
        return new Response(
          JSON.stringify({ error: "Source not supported by meridian-edge-worker", source_id: sourceId }),
          { status: 404, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
        );
      }
      const { results } = await collectEdgeSources(true, sourceId);
      return new Response(JSON.stringify(results), {
        headers: { ...CORS_HEADERS, "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/" || url.pathname === "") {
      return new Response(
        JSON.stringify({
          service: "MERIDIAN Edge Radar by DAVYLAB",
          endpoints: [
            "/api/health",
            "/api/sources",
            "/api/stats",
            "/api/items",
            "/api/search",
            "/api/douyin/radar",
            "/api/wechat/resolve",
            "/api/collect/run",
            "/api/llm/status",
            "/api/llm/chat",
            "/api/llm/gemini-interactions",
            "/api/research/facts",
            "/api/l2/benchmark-fetch",
            "/api/l2/rss-proxy",
            "/api/github/skills",
            "/api/github/readme",
          ],
        }),
        { headers: CORS_HEADERS }
      );
    }
    return new Response(
      JSON.stringify({
        error: "Not found",
        path: url.pathname,
        service: "meridian-edge-worker",
      }),
      { status: 404, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
    );
  },
};
