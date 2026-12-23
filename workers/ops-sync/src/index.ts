/**
 * DAVYLAB · 经营数据同步中心（Ops Sync Center）
 *
 * 单向只读快照：本地抓取脚本 POST /api/ops/publish 写入，whimsy-box 前端 GET /api/ops/snapshot 拉取。
 * 数据存 Workers KV（binding: OPS），仅持有密钥者可读。
 *
 * 鉴权：Authorization: Bearer <key>（GET 也支持 ?key=，便于前端把地址存成一条 URL）。
 * 环境变量：OPS_WRITE_KEY（发布）、OPS_READ_KEY（读取）。
 */

export interface Env {
  OPS: KVNamespace;
  OPS_READ_KEY?: string;
  OPS_WRITE_KEY?: string;
}

const SCHEMA = "davylab.ops.sync.v1";
const ALLOWED = [
  "https://chenzhe223-tech.github.io",
  "http://localhost:5173",
  "http://localhost:4173",
];

function cors(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin":
      origin && ALLOWED.includes(origin) ? origin : ALLOWED[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, If-None-Match",
    "Access-Control-Expose-Headers": "ETag",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function bearer(req: Request, url: URL): string {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  return (m?.[1] || url.searchParams.get("key") || "").trim();
}

function json(
  body: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const h = cors(req.headers.get("Origin"));
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });

    if (url.pathname === "/api/ops/health") {
      return json({ status: "ok", service: "meridian-ops-sync" }, 200, h);
    }

    if (url.pathname === "/api/ops/publish") {
      if (req.method !== "POST") return json({ error: "method" }, 405, h);
      if (!env.OPS_WRITE_KEY || bearer(req, url) !== env.OPS_WRITE_KEY) {
        return json({ error: "unauthorized" }, 401, h);
      }
      const text = await req.text();
      if (text.length > 2_000_000) return json({ error: "too_large" }, 413, h);
      let snap: { schema?: string; rows?: unknown[]; [k: string]: unknown };
      try {
        snap = JSON.parse(text);
      } catch {
        return json({ error: "bad_json" }, 400, h);
      }
      if (snap?.schema !== SCHEMA || !Array.isArray(snap.rows)) {
        return json({ error: "bad_schema" }, 400, h);
      }
      const version = new Date().toISOString();
      const body = JSON.stringify({ ...snap, received_at: version });
      await env.OPS.put("latest", body);
      await env.OPS.put("version", version);
      return json(
        { ok: true, version, rows: snap.rows.length, bytes: body.length },
        200,
        h,
      );
    }

    if (url.pathname === "/api/ops/snapshot") {
      if (req.method !== "GET") return json({ error: "method" }, 405, h);
      if (!env.OPS_READ_KEY || bearer(req, url) !== env.OPS_READ_KEY) {
        return json({ error: "unauthorized" }, 401, h);
      }
      const version = (await env.OPS.get("version")) || "";
      if (version && req.headers.get("If-None-Match") === version) {
        return new Response(null, {
          status: 304,
          headers: { ...h, ETag: version },
        });
      }
      const body = await env.OPS.get("latest");
      if (!body) return json({ error: "empty" }, 404, h);
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          ...h,
          ETag: version,
        },
      });
    }

    return json({ error: "not_found" }, 404, h);
  },
};
