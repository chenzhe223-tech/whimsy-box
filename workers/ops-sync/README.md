# meridian-ops-sync · 经营数据同步中心

把本地抓取的公众号经营快照（`davylab.ops.sync.v1`）单向发布到 Workers KV，供 whimsy-box 前端定时拉取合并。

- `POST /api/ops/publish`：`Authorization: Bearer <OPS_WRITE_KEY>`，body 为快照 JSON（schema=`davylab.ops.sync.v1`，`rows[]` 必填）。
- `GET /api/ops/snapshot`：`Authorization: Bearer <OPS_READ_KEY>`（或 `?key=`），返回最新快照；支持 `If-None-Match` → 304。
- `GET /api/ops/health`：健康检查。

部署：`npx wrangler deploy`；密钥：`npx wrangler secret put OPS_WRITE_KEY` / `OPS_READ_KEY`（不写入仓库）。

快照行结构同 `frontend/src/ops/model.ts` 的 `Row`：`{date,title,type,topic,period,id,series,url,v[13]}`。
