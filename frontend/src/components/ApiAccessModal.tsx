import { useState } from "react";
import { Check, Code2, Copy, Globe, Plug, X } from "lucide-react";
import { getApiBase, setCustomApiBase } from "../api/client";

interface ApiAccessModalProps {
  open: boolean;
  onClose: () => void;
  onApiBaseSaved: () => void;
}

const STATIC_CDN_BASE = "https://chenzhe223-tech.github.io/whimsy-box/api/v1";

export function ApiAccessModal({ open, onClose, onApiBaseSaved }: ApiAccessModalProps) {
  const [customUrl, setCustomUrl] = useState<string>(getApiBase());
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [lang, setLang] = useState<"js" | "python" | "curl">("js");

  if (!open) return null;

  const activeEndpoint = customUrl
    ? `${customUrl.replace(/\/+$/, "")}/api/v1/radar`
    : `${STATIC_CDN_BASE}/radar.json`;

  const snippets: Record<"js" | "python" | "curl", string> = {
    js: `// 在任意 DAVYLAB 前端/Node 应用中直接调取 Whimsy-Box 雷达成果
const res = await fetch("${activeEndpoint}");
const data = await res.json();
console.log("热点总数:", data.stats.total_items);
console.log("美国 AI 前沿:", data.ai.us_items);
console.log("中国 AI 产业:", data.ai.cn_items);
console.log("五维黄金窗口:", data.clusters.clusters);`,
    python: `# 在 Python / Agent 应用中直接调取 Whimsy-Box 雷达成果
import httpx

resp = httpx.get("${activeEndpoint}", timeout=15.0)
radar = resp.json()
print("US AI:", len(radar["ai"]["us_items"]), "CN AI:", len(radar["ai"]["cn_items"]))
for item in radar["items"]["items"][:5]:
    print(item["platform"], item["title"], item["hot_score"])`,
    curl: `# 终端或工作流一键调取全量雷达 JSON
curl -s "${activeEndpoint}" | jq '.stats, .ai.by_region'`,
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const handleSaveBackend = () => {
    setCustomApiBase(customUrl);
    onApiBaseSaved();
    onClose();
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer"
        style={{ width: "min(680px, 95vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Code2 size={17} />
            <strong>DAVYLAB 开放 API 接入中心</strong>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          {/* 1. 免服务器永久在线 JSON API */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Globe size={14} /> 方式 A：永久在线静态开放 API（GitHub Pages CDN，每 3 小时自动更新，零运维免跨域）
            </div>
            {[
              { label: "全量雷达汇总 (radar.json)", url: `${STATIC_CDN_BASE}/radar.json` },
              { label: "全球/中美 AI 专栏 (ai.json)", url: `${STATIC_CDN_BASE}/ai.json` },
              { label: "全网热点流 (items.json)", url: `${STATIC_CDN_BASE}/items.json` },
              { label: "五维趋势雷达簇 (clusters.json)", url: `${STATIC_CDN_BASE}/clusters.json` },
            ].map((ep) => (
              <div
                key={ep.url}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 10px",
                  borderRadius: 7,
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--border)",
                  fontSize: 12,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{ep.label}</div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                      color: "var(--accent)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ep.url}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copyText(ep.url, ep.url)}
                >
                  {copiedKey === ep.url ? <Check size={12} /> : <Copy size={12} />}
                  {copiedKey === ep.url ? "已复制" : "复制"}
                </button>
              </div>
            ))}
          </div>

          {/* 2. 代码调用示例 */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div className="studio-chip-group">
                {(["js", "python", "curl"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`studio-chip ${lang === k ? "active" : ""}`}
                    onClick={() => setLang(k)}
                  >
                    {k === "js" ? "JavaScript / TS" : k === "python" ? "Python" : "cURL"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void copyText("snippet", snippets[lang])}
              >
                {copiedKey === "snippet" ? <Check size={12} /> : <Copy size={12} />}
                {copiedKey === "snippet" ? "已复制代码" : "一键复制调用代码"}
              </button>
            </div>
            <pre className="md-preview" style={{ maxHeight: 180 }}>
              {snippets[lang]}
            </pre>
          </div>

          {/* 3. 动态 FastAPI 实时后端绑定 */}
          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Plug size={14} /> 方式 B：绑定实时 FastAPI 后端（支持动态筛选 `/api/v1/*` 与在线采集）
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              部署后端至 Render/Railway 或本地运行后，填入后端根地址（如 <code>https://whimsy-box-backend.onrender.com</code>），当前页面将自动切换为实时交互模式；留空则使用云端静态快照。
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="search-input"
                placeholder="https://your-backend-domain.com（留空则使用 GitHub Pages 静态快照）"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={handleSaveBackend}>
                保存并重连
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
