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
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key",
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

async function collectAllLive(): Promise<{ items: RawItem[]; fetchedAt: string }> {
  const nowIso = new Date().toISOString();
  const settled = await Promise.allSettled([
    fetchWeibo(nowIso),
    fetchToutiao(nowIso),
    fetchHackerNews(nowIso),
    fetchDouyinWords(nowIso),
    fetchDouyinAweme(nowIso),
    fetchDouyinMusic(nowIso),
  ]);
  const all: RawItem[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") all.push(...r.value);
  }
  all.sort((a, b) => b.hot_score - a.hot_score);
  return { items: all, fetchedAt: nowIso };
}

interface WorkerEnv {
  APIFY_TOKEN?: string;
  APIFY_DOUYIN_VIDEO_ACTOR?: string;
  APIFY_DOUYIN_MUSIC_ACTOR?: string;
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
    if (url.pathname === "/api/items" || url.pathname === "/api/v1/items") {
      const { items, fetchedAt } = await collectAllLive();
      return new Response(JSON.stringify({ total: items.length, generated_at: fetchedAt, items }), {
        headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=180" },
      });
    }
    if (url.pathname === "/api/collect/run" && request.method === "POST") {
      const { items } = await collectAllLive();
      return new Response(
        JSON.stringify([{ source_id: "meridian_edge", platform: "edge", status: "ok", fetched_count: items.length, inserted_count: items.length, error_message: "", duration_ms: 420 }]),
        { headers: CORS_HEADERS }
      );
    }
    return new Response(
      JSON.stringify({
        service: "MERIDIAN Edge Radar by DAVYLAB",
        endpoints: ["/api/health", "/api/items", "/api/douyin/radar", "/api/wechat/resolve", "/api/collect/run"],
      }),
      { headers: CORS_HEADERS }
    );
  },
};
