# Whimsy-Box RADAR · By DAVYLAB

> **全域热点实时情报雷达 · 中美 AI 与具身智能专栏 · 纸艺动态地图路书 · 多 AI 工具全量素材移交工坊**

由 **DAVYLAB** 打造的跨平台热点监控、趋势聚类分析、AI 与具身智能前沿情报追踪及多模态视觉发布工作台。

## 核心能力

- **全域实时热点流**：覆盖微博、抖音、今日头条、B站、百度热搜、36氪、少数派、虎嗅、中新网等 L1 权威信源，支持 L2 自定义 RSS 订阅源与 L3 联邦联网搜索/正文评论深挖。
- **全球 · 中美 AI 与具身智能专栏**：美国硅谷前沿（US）与中国 AI / 具身产业链（CN）双轨单列对照，内置纯 SVG 占比环图与赛道分布可视化。
- **五维趋势雷达**：跨平台话题簇自动聚类与 5 维趋势评分（共振度、传播速度、情绪浓度、蓝海度、账号适配度），自动识别 6–18h 黄金窗口。
- **深思脚本工坊（6 大 AI 工具移交）**：一键生成微信贴图包、单篇/系列漫画分镜、公众号深度长文、全平台短视频脚本及微信/抖音/小红书/X/INS 五渠道分发矩阵，并按 **ChatGPT / Codex / Claude / Gemini / Antigravity / WorkBuddy** 协议一键编译移交指令。
- **信息发布汇总与动态视觉中心**：支持跨模块自由混编（专题 / 综合资讯），内置 **7 种风格情报海报** + **Paper-Roadbook 纸艺微缩地标动态地图** 双引擎 × **7 套高级配色** × **3 种画幅**，浏览器内一键导出高清 `.png` 海报、`.webm` 动态视频及 ShotKit / Remotion / Manim 工程脚本。

## 本地快速启动

### 1. 启动后端（FastAPI + SQLite）
```bash
cd backend
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. 启动前端（React + Vite）
```bash
cd frontend
npm install
npm run dev
```

## 云端部署

- **前端（GitHub Pages）**：推送至 `main` 分支即通过 `.github/workflows/deploy-pages.yml` 自动构建并发布。如需连接云端后端，请在 GitHub 仓库 `Settings -> Secrets and variables -> Actions -> Variables` 中添加 `VITE_API_BASE=https://<your-backend-domain>`。
- **后端（Render / Railway / Zeabur / Docker）**：根目录已提供 `render.yaml` 与 `backend/Dockerfile`，可直接关联本仓库一键部署 FastAPI 服务。

---
*Crafted by **DAVYLAB***
