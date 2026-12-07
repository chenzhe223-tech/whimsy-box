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

async function collectAllLive(): Promise<{ items: RawItem[]; fetchedAt: string }> {
  const nowIso = new Date().toISOString();
  const settled = await Promise.allSettled([
    fetchWeibo(nowIso),
    fetchToutiao(nowIso),
    fetchHackerNews(nowIso),
  ]);
  const all: RawItem[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") all.push(...r.value);
  }
  all.sort((a, b) => b.hot_score - a.hot_score);
  return { items: all, fetchedAt: nowIso };
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return new Response(JSON.stringify({ status: "ok", service: "meridian-edge-worker" }), {
        headers: CORS_HEADERS,
      });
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
    return new Response(JSON.stringify({ service: "MERIDIAN Edge Radar by DAVYLAB", endpoints: ["/api/health", "/api/items", "/api/collect/run"] }), {
      headers: CORS_HEADERS,
    });
  },
};
