import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Map as MapIcon,
  Palette,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import type { RawItem } from "../types/api";
import { getPlatformLabel } from "../utils/exportBrief";
import {
  EXTERNAL_POSTER_PLATFORMS,
  buildExternalPosterPrompt,
  type ExternalPosterPlatform,
} from "../utils/posterPromptBuilder";
import {
  VIRAL_GOAL_META,
  VIRAL_GOAL_ORDER_DEFAULT,
  normalizePriorityOrder,
  type ViralGoalId,
} from "../utils/viralEngine";
import {
  extractRoadbookNodesFromItems,
  renderRoadbookMapFrame,
  type RoadbookLandmark,
  type RoadbookMapContent,
  type RoadbookNode,
  type RoadbookVehicle,
} from "../utils/roadbookMapRenderer";
import {
  ASPECT_RATIOS,
  COLOR_PALETTES,
  VISUAL_STYLES,
  buildManimPy,
  buildPublishMarkdown,
  buildRemotionTsx,
  buildShotKitJson,
  downloadTextFile,
  exportPosterPng,
  getAspectPreset,
  renderRadarFrame,
  type AspectRatioId,
  type PaletteId,
  type PublishBullet,
  type PublishContent,
  type VisualStyleId,
} from "../utils/visualThemes";
import { ContentComposerPanel } from "./ContentComposerDrawer";
import { VideoExportModal } from "./VideoExportModal";

export interface PublishSeed {
  title: string;
  subtitle: string;
  items: RawItem[];
  viralPriority?: ViralGoalId[];
  recommendedStyle?: VisualStyleId;
  recommendedPalette?: PaletteId;
  recommendedRatio?: AspectRatioId;
  recommendedEngineMode?: "poster" | "roadbook";
  ts: number;
}

interface PublishCenterViewProps {
  seed: PublishSeed | null;
  pinnedItems: RawItem[];
  recentItems: RawItem[];
}

function itemsToBullets(
  items: RawItem[],
  topicType?: "ai" | "ent" | "finance" | "society" | "tech" | "mixed"
): PublishBullet[] {
  return items.slice(0, 5).map((item) => {
    const plat = getPlatformLabel(item.platform);
    let tag = "";
    if (topicType === "ent") {
      tag = `娱乐 · ${plat}`;
    } else if (topicType === "finance") {
      tag = `财经 · ${plat}`;
    } else if (topicType === "society") {
      tag = `社会 · ${plat}`;
    } else if (topicType === "tech") {
      tag = `科技 · ${plat}`;
    } else if (topicType === "ai" || item.category === "AI与具身智能") {
      tag = [item.region, item.sub_sector || plat].filter(Boolean).slice(0, 2).join(" · ");
    } else {
      tag = [item.category || plat, plat].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i).join(" · ");
    }
    return {
      tag,
      title: item.title,
      score: item.hot_score || 80,
    };
  });
}

const DEFAULT_ROADBOOK_NODES: RoadbookNode[] = [
  {
    time: "09:15",
    location: "旧金山 · 硅谷",
    actor: "OpenAI",
    content: "发布新一代多智能体推理模型，开发者生态加速",
    tag: "US · 大模型与Agent",
    x: 0.2,
    y: 0.56,
    landmark: "golden_gate",
  },
  {
    time: "11:40",
    location: "纽约 · 华尔街",
    actor: "NVIDIA",
    content: "算力芯片与数据中心液冷产业链业绩超预期",
    tag: "US · 算力芯片",
    x: 0.41,
    y: 0.34,
    landmark: "new_york",
  },
  {
    time: "14:20",
    location: "北京 · 中关村",
    actor: "智谱 / 字节",
    content: "国产大模型与行业 Agent 落地企业级工作流",
    tag: "CN · AI应用",
    x: 0.62,
    y: 0.62,
    landmark: "beijing",
  },
  {
    time: "16:50",
    location: "杭州 · 滨江",
    actor: "宇树科技",
    content: "具身智能人形机器人展示复杂地形灵巧操作",
    tag: "CN · 具身智能",
    x: 0.81,
    y: 0.42,
    landmark: "robot_lab",
  },
];

const VEHICLE_OPTIONS: Array<{ id: RoadbookVehicle; label: string }> = [
  { id: "plane", label: "✈️ 纸飞机" },
  { id: "shuttle", label: "🚐 探索快车" },
  { id: "robot", label: "🤖 具身机器人" },
  { id: "pulse", label: "📡 雷达脉冲" },
];

export function PublishCenterView({
  seed,
  pinnedItems,
  recentItems,
}: PublishCenterViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [engineMode, setEngineMode] = useState<"poster" | "roadbook">("poster");
  const [kicker, setKicker] = useState("MERIDIAN · 子午线全球情报雷达");
  const [title, setTitle] = useState("全球与中美 AI · 具身智能热点速递");
  const [subtitle, setSubtitle] = useState("硅谷 → 纽约 → 北京 → 杭州 · 跨模块实时追踪");
  const [footer, setFooter] = useState("MERIDIAN 子午线 · By DAVYLAB");
  const [bullets, setBullets] = useState<PublishBullet[]>([
    { tag: "US · 具身智能", title: "北美人形机器人加速进入产线实测，灵巧手与 VLA 成为核心分水岭", score: 94.2 },
    { tag: "CN · 大模型与Agent", title: "国产开源推理模型与多智能体框架迭代提速，API 成本下探", score: 91.5 },
    { tag: "GLOBAL · 算力产业", title: "AI 数据中心液冷与高带宽显存供应链需求持续走强", score: 86.8 },
  ]);

  // Paper-Roadbook 信息动态地图节点状态
  const [roadbookNodes, setRoadbookNodes] = useState<RoadbookNode[]>(DEFAULT_ROADBOOK_NODES);
  const [vehicle, setVehicle] = useState<RoadbookVehicle>("plane");
  const [roadbookDisclaimer, setRoadbookDisclaimer] = useState(
    "方位真实，距离已压缩，比例不按真实 · MERIDIAN 子午线 · By DAVYLAB"
  );

  const [styleId, setStyleId] = useState<VisualStyleId>("nocturne");
  const [paletteId, setPaletteId] = useState<PaletteId>("obsidian_cobalt");
  const [ratioId, setRatioId] = useState<AspectRatioId>("3:4");
  const [viralPriority, setViralPriority] = useState<ViralGoalId[]>(VIRAL_GOAL_ORDER_DEFAULT);

  const [progress, setProgress] = useState<number>(1);
  const [playing, setPlaying] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [aiPromptModalOpen, setAiPromptModalOpen] = useState<boolean>(false);
  const [extPosterPlatform, setExtPosterPlatform] = useState<ExternalPosterPlatform>("jimeng");
  const [copiedExtPrompt, setCopiedExtPrompt] = useState<boolean>(false);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [toast, setToast] = useState<string>("");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyItemsPayload = useCallback(
    (payload: {
      title: string;
      subtitle: string;
      kicker?: string;
      topicType?: "ai" | "ent" | "finance" | "society" | "tech" | "mixed";
      recommendedStyle?: VisualStyleId;
      recommendedPalette?: PaletteId;
      items: RawItem[];
    }) => {
      if (payload.kicker) setKicker(payload.kicker);
      if (payload.recommendedStyle) {
        setEngineMode("poster");
        setStyleId(payload.recommendedStyle);
      }
      if (payload.recommendedPalette) {
        setPaletteId(payload.recommendedPalette);
      }
      setTitle(payload.title);
      setSubtitle(payload.subtitle);
      if (payload.items.length > 0) {
        setBullets(itemsToBullets(payload.items, payload.topicType));
        const extractedNodes = extractRoadbookNodesFromItems(payload.items);
        setRoadbookNodes(extractedNodes);
      }
      setProgress(0);
      setPlaying(true);
    },
    []
  );

  // 当从 AI 专栏、热点流、爆款台或选题篮推送 seed 时自动载入（同时更新海报、动态地图节点与爆款视觉策略）
  useEffect(() => {
    if (!seed) return;
    applyItemsPayload({
      title: seed.title,
      subtitle: seed.subtitle,
      items: seed.items,
      recommendedStyle: seed.recommendedStyle,
      recommendedPalette: seed.recommendedPalette,
    });
    if (seed.recommendedRatio) setRatioId(seed.recommendedRatio);
    if (seed.recommendedEngineMode) setEngineMode(seed.recommendedEngineMode);
    if (seed.viralPriority && seed.viralPriority.length > 0) {
      setViralPriority(normalizePriorityOrder(seed.viralPriority));
    }
    const p1Text = seed.viralPriority?.[0]
      ? `（已套用 P1「${VIRAL_GOAL_META[seed.viralPriority[0]].label}」爆款视觉策略）`
      : "";
    setToast(`已将「${seed.title}」导入发布中心${p1Text}，并自动抽取了动态地图路书节点。`);
  }, [seed, applyItemsPayload]);

  const applyViralVisualPreset = (goal: ViralGoalId) => {
    const meta = VIRAL_GOAL_META[goal];
    const nextOrder = normalizePriorityOrder([goal, ...viralPriority.filter((g) => g !== goal)]);
    setViralPriority(nextOrder);
    setEngineMode(meta.defaultPoster.engineMode);
    setStyleId(meta.defaultPoster.styleId);
    setPaletteId(meta.defaultPoster.paletteId);
    setRatioId(meta.defaultPoster.ratioId);
    setProgress(0);
    setPlaying(true);
    setToast(`已切换为 P1「${meta.label}」爆款海报配方：${meta.posterDirection}`);
  };

  const content: PublishContent = {
    kicker,
    title,
    subtitle,
    bullets,
    footer,
    dateLabel: todayStr,
  };

  const roadbookContent: RoadbookMapContent = {
    title,
    subtitle:
      subtitle ||
      roadbookNodes.map((n) => n.location.split("·")[0].trim()).join(" → "),
    signature: footer,
    summaryBadge: `${roadbookNodes.length} 站 · 信息动态路书 · ${todayStr}`,
    disclaimer: roadbookDisclaimer,
    vehicle,
    nodes: roadbookNodes,
  };

  const aspect = getAspectPreset(ratioId);

  const drawFrame = useCallback(
    (p: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      if (engineMode === "roadbook") {
        renderRoadbookMapFrame(ctx, aspect.width, aspect.height, roadbookContent, paletteId, p);
      } else {
        renderRadarFrame(ctx, aspect.width, aspect.height, content, styleId, paletteId, p);
      }
    },
    [engineMode, aspect.width, aspect.height, content, roadbookContent, styleId, paletteId]
  );

  useEffect(() => {
    drawFrame(progress);
  }, [drawFrame, progress]);

  // 实时动画预览循环
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const start = performance.now();
    const duration = engineMode === "roadbook" ? 5600 : 3600;
    const loop = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setProgress(p);
      if (p < 1) {
        raf = requestAnimationFrame(loop);
      } else {
        setPlaying(false);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, engineMode]);

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawFrame(1);
    const stamp = todayStr.replace(/-/g, "");
    const tag = engineMode === "roadbook" ? "RoadbookMap" : styleId;
    exportPosterPng(canvas, `DAVYLAB_${tag}_${paletteId}_${stamp}.png`);
    setToast(
      engineMode === "roadbook"
        ? "高清纸艺动态地图静态海报 (.png) 已导出！"
        : "高清 PNG 信息海报已导出！"
    );
  };

  const handleCopyMarkdown = async () => {
    const md =
      engineMode === "roadbook"
        ? [
            `# ${roadbookContent.title}`,
            `> ${roadbookContent.subtitle} ｜ ${roadbookContent.signature}`,
            "",
            ...roadbookNodes.map(
              (n, i) => `${i + 1}. **${n.time} · ${n.location}（${n.actor}）**：${n.content}`
            ),
          ].join("\n")
        : buildPublishMarkdown(content);
    await navigator.clipboard.writeText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  return (
    <div className="publish-view">
      {/* 顶部功能横幅 + 双引擎切换 */}
      <div className="ai-hero-bar">
        <div>
          <div className="ai-hero-title">
            <Sparkles size={18} />
            <span>信息发布汇总与动态视觉创作中心</span>
          </div>
          <div className="ai-hero-sub">
            支持任意模块自由组合（专题 / 综合资讯），内置「7风格情报海报」与「Paper-Roadbook 纸艺动态地图路书」双引擎
          </div>
        </div>
        <div className="ai-hero-actions">
          <div className="engine-switch" role="tablist" aria-label="渲染引擎切换">
            <button
              type="button"
              className={`engine-btn ${engineMode === "poster" ? "active" : ""}`}
              onClick={() => {
                setEngineMode("poster");
                setProgress(0);
                setPlaying(true);
              }}
            >
              <LayoutGrid size={14} /> 情报海报模式
            </button>
            <button
              type="button"
              className={`engine-btn ${engineMode === "roadbook" ? "active" : ""}`}
              onClick={() => {
                setEngineMode("roadbook");
                setPaletteId("editorial_warm");
                setProgress(0);
                setPlaying(true);
              }}
            >
              <MapIcon size={14} /> 动态地图路书
            </button>
          </div>

          <button type="button" className="btn" onClick={() => setAiPromptModalOpen(true)}>
            <Wand2 size={14} /> 外部 AI 海报指令
          </button>
          <button type="button" className="btn" onClick={handleCopyMarkdown}>
            {copiedMd ? <Check size={14} /> : <Copy size={14} />}
            {copiedMd ? "已复制文案" : "复制文案"}
          </button>
          <button type="button" className="btn btn-success" onClick={handleExportPng}>
            <ImageIcon size={14} /> 原生生图 (.png)
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setExportModalOpen(true)}
          >
            <Film size={14} />
            导出动态视频
          </button>
        </div>
      </div>

      {/* 爆款目标视觉一键适配条 */}
      <div
        className="panel"
        style={{
          padding: "8px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)" }}>
          爆款海报目标一键适配（自动匹配最优风格 / 配色 / 画幅与 AI 出图指令）：
        </span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(["share", "save", "like", "reach"] as ViralGoalId[]).map((g) => {
            const meta = VIRAL_GOAL_META[g];
            const active = viralPriority[0] === g;
            return (
              <button
                key={g}
                type="button"
                className={`studio-chip ${active ? "active" : ""}`}
                style={
                  active
                    ? { background: meta.bgTint, borderColor: meta.color, color: meta.color }
                    : undefined
                }
                onClick={() => applyViralVisualPreset(g)}
                title={meta.posterDirection}
              >
                {meta.badgeText} · {meta.label}海报
              </button>
            );
          })}
        </div>
      </div>

      {toast && <div className="banner info">{toast}</div>}

      <div className="publish-layout">
        {/* 左侧：多模块素材组合器 + 视觉控制 + 内容/路书节点编辑 */}
        <div className="publish-controls">
          {/* 0. 多模块自由组合选材器 */}
          <ContentComposerPanel
            pinnedItems={pinnedItems}
            recentItems={recentItems}
            onApplySelection={(payload) => {
              applyItemsPayload(payload);
              setToast(`已组合 ${payload.items.length} 条跨模块素材，海报与动态地图路书已同步更新！`);
            }}
          />

          {/* 1. 模式专属控制：情报海报 7 风格 OR 纸艺路书载具 */}
          {engineMode === "poster" ? (
            <section className="pub-card">
              <div className="pub-card-title">
                <Sparkles size={15} />
                <span>1. 视觉与动画风格（8 种高定预设）</span>
              </div>
              <div className="style-grid">
                {VISUAL_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`style-chip ${styleId === st.id ? "active" : ""}`}
                    onClick={() => {
                      setStyleId(st.id);
                      setProgress(0);
                      setPlaying(true);
                    }}
                  >
                    <div className="style-chip-name">{st.name}</div>
                    <div className="style-chip-en">{st.enName}</div>
                    <div className="style-chip-desc">{st.desc}</div>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <section className="pub-card">
              <div className="pub-card-title">
                <MapIcon size={15} />
                <span>1. Paper-Roadbook 纸艺动态地图 · 趣味载具与氛围</span>
              </div>
              <div className="preset-row">
                {VEHICLE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`sector-pill ${vehicle === v.id ? "active" : ""}`}
                    onClick={() => {
                      setVehicle(v.id);
                      setProgress(0);
                      setPlaying(true);
                    }}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div className="pub-field-row" style={{ marginTop: 4 }}>
                <label>底部路书注脚</label>
                <input
                  className="search-input"
                  value={roadbookDisclaimer}
                  onChange={(e) => setRoadbookDisclaimer(e.target.value)}
                />
              </div>
            </section>
          )}

          {/* 2. 7 套高级配色方案 */}
          <section className="pub-card">
            <div className="pub-card-title">
              <Palette size={15} />
              <span>2. 高级感配色方案（8 套大师调色盘）</span>
            </div>
            <div className="palette-grid">
              {COLOR_PALETTES.map((pal) => (
                <button
                  key={pal.id}
                  type="button"
                  className={`palette-chip ${paletteId === pal.id ? "active" : ""}`}
                  onClick={() => setPaletteId(pal.id)}
                >
                  <div className="palette-swatches">
                    <span style={{ background: pal.bg }} />
                    <span style={{ background: pal.accent }} />
                    <span style={{ background: pal.accent2 }} />
                  </div>
                  <span className="palette-name">{pal.name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 3. 画幅与标题/节点编辑 */}
          <section className="pub-card">
            <div className="pub-card-title">
              <span>
                3. {engineMode === "roadbook" ? "动态地图路书节点（时间 / 地点 / 人物 / 内容）" : "发布汇总内容与画幅"}
              </span>
              <div className="ratio-pills">
                {ASPECT_RATIOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`ratio-pill ${ratioId === r.id ? "active" : ""}`}
                    onClick={() => setRatioId(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pub-form">
              <div className="pub-field-row">
                <label>主标题</label>
                <input
                  className="search-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="pub-field-row">
                <label>{engineMode === "roadbook" ? "路线副标题（如：硅谷 → 北京 → 杭州）" : "副标题 / 导语"}</label>
                <input
                  className="search-input"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                />
              </div>

              {engineMode === "roadbook" ? (
                <>
                  <div className="pub-bullets-head">
                    <span>地图路书站点（最多 5 站，载具将按顺序飞行/行驶）</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={roadbookNodes.length >= 5}
                      onClick={() =>
                        setRoadbookNodes((prev) => [
                          ...prev,
                          {
                            time: "今日 18:00",
                            location: "上海 · 张江",
                            actor: "前沿机构",
                            content: "新增动态地图情报站点...",
                            tag: "热点追踪",
                            x: 0.5 + (prev.length % 2 === 0 ? 0.24 : -0.24),
                            y: 0.42 + (prev.length % 2 === 0 ? 0.14 : -0.06),
                            landmark: "shanghai",
                          },
                        ])
                      }
                    >
                      <Plus size={12} /> 新增站点
                    </button>
                  </div>
                  <div className="roadbook-nodes-list">
                    {roadbookNodes.map((node, idx) => (
                      <div key={idx} className="roadbook-node-row">
                        <div className="roadbook-node-top">
                          <span className="node-badge">S0{idx + 1}</span>
                          <input
                            className="search-input node-sm"
                            value={node.time}
                            onChange={(e) =>
                              setRoadbookNodes((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, time: e.target.value } : it))
                              )
                            }
                            placeholder="时间"
                          />
                          <input
                            className="search-input node-sm"
                            value={node.location}
                            onChange={(e) =>
                              setRoadbookNodes((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, location: e.target.value } : it))
                              )
                            }
                            placeholder="地点"
                          />
                          <input
                            className="search-input node-sm"
                            value={node.actor}
                            onChange={(e) =>
                              setRoadbookNodes((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, actor: e.target.value } : it))
                              )
                            }
                            placeholder="人物/主体"
                          />
                          <select
                            className="select-pill"
                            value={node.landmark}
                            onChange={(e) =>
                              setRoadbookNodes((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, landmark: e.target.value as RoadbookLandmark } : it
                                )
                              )
                            }
                            style={{ padding: "4px 6px", fontSize: 11.5 }}
                          >
                            <option value="golden_gate">金门大桥</option>
                            <option value="beijing">北京天坛飞檐</option>
                            <option value="shanghai">上海东方明珠</option>
                            <option value="jiangnan">江南拱桥宝塔</option>
                            <option value="new_york">纽约摩天楼</option>
                            <option value="tokyo">富士山鸟居</option>
                            <option value="robot_lab">卡通机器人</option>
                            <option value="oil_rig">油田磕头机</option>
                            <option value="cinema_stage">影视舞台</option>
                            <option value="finance_tower">金融K线塔</option>
                          </select>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={roadbookNodes.length <= 2}
                            onClick={() => setRoadbookNodes((prev) => prev.filter((_, i) => i !== idx))}
                            title="删除站点"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <input
                          className="search-input"
                          value={node.content}
                          onChange={(e) =>
                            setRoadbookNodes((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, content: e.target.value } : it))
                            )
                          }
                          placeholder="该站点核心信息内容"
                        />
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="pub-bullets-head">
                    <span>核心情报要点（最多 5 条）</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={bullets.length >= 5}
                      onClick={() =>
                        setBullets((prev) => [
                          ...prev,
                          { tag: "AI 前沿", title: "输入新的热点要点...", score: 85 },
                        ])
                      }
                    >
                      <Plus size={12} /> 新增一条
                    </button>
                  </div>
                  <div className="pub-bullets-list">
                    {bullets.map((b, idx) => (
                      <div key={idx} className="pub-bullet-item">
                        <input
                          className="search-input pub-tag-input"
                          value={b.tag}
                          onChange={(e) =>
                            setBullets((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, tag: e.target.value } : it))
                            )
                          }
                          placeholder="标签"
                        />
                        <input
                          className="search-input pub-title-input"
                          value={b.title}
                          onChange={(e) =>
                            setBullets((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it))
                            )
                          }
                          placeholder="情报标题"
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setBullets((prev) => prev.filter((_, i) => i !== idx))}
                          title="删除"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="pub-field-row">
                <label>品牌署名</label>
                <input
                  className="search-input"
                  value={footer}
                  onChange={(e) => setFooter(e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* 4. 开源生态专业工程导出 */}
          <section className="pub-card">
            <div className="pub-card-title">
              <Code2 size={15} />
              <span>4. 专业视频工程脚本一键导出（ShotKit / Remotion / Manim）</span>
            </div>
            <div className="export-eco-grid">
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadTextFile(
                    buildShotKitJson(content, styleId, paletteId, ratioId),
                    `WhimsyBox_ShotKit_${todayStr}.json`,
                    "application/json;charset=utf-8"
                  )
                }
              >
                <Download size={13} /> ShotKit 分镜 (.json)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadTextFile(
                    buildRemotionTsx(content, styleId, paletteId, ratioId),
                    `WhimsyRadarVideo.tsx`
                  )
                }
              >
                <Download size={13} /> Remotion 组件 (.tsx)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadTextFile(
                    buildManimPy(content, styleId, paletteId),
                    `whimsy_radar_scene.py`
                  )
                }
              >
                <Download size={13} /> Manim 脚本 (.py)
              </button>
            </div>
          </section>
        </div>

        {/* 右侧：实时高清画布预览舞台 */}
        <div className="publish-stage">
          <div className="stage-toolbar">
            <span className="stage-meta">
              {engineMode === "roadbook" ? "🗺️ 纸艺动态地图路书" : "📊 情报海报"} · {aspect.label} ({aspect.width}×{aspect.height})
            </span>
            <div className="stage-play-controls">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setProgress(0);
                  setPlaying(true);
                }}
              >
                <Play size={12} /> {engineMode === "roadbook" ? "播放航迹动画" : "播放入场动效"}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(progress * 100)}
                onChange={(e) => {
                  setPlaying(false);
                  setProgress(Number(e.target.value) / 100);
                }}
                aria-label="动画进度"
                style={{ width: 110 }}
              />
            </div>
          </div>
          <div className="stage-canvas-frame">
            <canvas
              ref={canvasRef}
              width={aspect.width}
              height={aspect.height}
              className="stage-canvas"
            />
          </div>
        </div>
      </div>

      <VideoExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        workName={title || "MERIDIAN_动态海报"}
        defaultNarration={
          engineMode === "roadbook"
            ? `${title}。${roadbookNodes
                .map((n, i) => `第${i + 1}站，${n.location}，${n.actor}：${n.content}`)
                .join("。")}。以上由 DAVYLAB 子午线情报雷达为您播报。`
            : `${title}。${subtitle}。${bullets
                .slice(0, 4)
                .map((b, i) => `第${i + 1}条，${b.title}`)
                .join("。")}。关注 DAVYLAB，获取每日热点洞察。`
        }
        originalDimensions={{ width: aspect.width, height: aspect.height }}
        renderLogicalFrame={(ctx, w, h, p) => {
          if (engineMode === "roadbook") {
            renderRoadbookMapFrame(ctx, w, h, roadbookContent, paletteId, p);
          } else {
            renderRadarFrame(ctx, w, h, content, styleId, paletteId, p);
          }
        }}
      />

      {/* 外部 AI 海报编辑指令一键生成弹窗（双轨并行：原生构建 + 外部 AI 移交） */}
      {aiPromptModalOpen && (
        <div className="drawer-backdrop" onClick={() => setAiPromptModalOpen(false)}>
          <div
            className="drawer export-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="外部 AI 海报编辑指令"
          >
            <div className="drawer-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Wand2 size={17} />
                <div>
                  <strong>一键生成外部 AI 海报编辑指令</strong>
                  <div style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 400 }}>
                    实时同步当前热点内容、风格、十六进制色板与画幅，直接粘贴至外部 AI 平台出图
                  </div>
                </div>
              </div>
              <button type="button" className="btn-icon" onClick={() => setAiPromptModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="drawer-body" style={{ gap: 12 }}>
              <div className="handoff-tool-grid">
                {EXTERNAL_POSTER_PLATFORMS.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    className={`handoff-tool-card ${extPosterPlatform === pl.id ? "active" : ""}`}
                    onClick={() => setExtPosterPlatform(pl.id)}
                  >
                    <div className="handoff-tool-name">{pl.name}</div>
                    <div className="handoff-tool-proto">{pl.desc}</div>
                  </button>
                ))}
              </div>
              <pre className="md-preview" style={{ maxHeight: 380 }}>
                {buildExternalPosterPrompt({
                  platform: extPosterPlatform,
                  engineMode,
                  content,
                  roadbook: roadbookContent,
                  styleId,
                  paletteId,
                  ratioId,
                  viralPriority,
                })}
              </pre>
            </div>
            <div className="drawer-footer">
              <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                支持即梦 / 豆包 / ChatGPT / Nano Banana / Midjourney / Lovart
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const text = buildExternalPosterPrompt({
                      platform: extPosterPlatform,
                      engineMode,
                      content,
                      roadbook: roadbookContent,
                      styleId,
                      paletteId,
                      ratioId,
                      viralPriority,
                    });
                    downloadTextFile(text, `DAVYLAB_PosterPrompt_${extPosterPlatform}_${todayStr}.md`);
                  }}
                >
                  <Download size={13} /> 下载 .md 指令
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    const text = buildExternalPosterPrompt({
                      platform: extPosterPlatform,
                      engineMode,
                      content,
                      roadbook: roadbookContent,
                      styleId,
                      paletteId,
                      ratioId,
                      viralPriority,
                    });
                    await navigator.clipboard.writeText(text);
                    setCopiedExtPrompt(true);
                    setTimeout(() => setCopiedExtPrompt(false), 1800);
                  }}
                >
                  {copiedExtPrompt ? <Check size={14} /> : <Copy size={14} />}
                  {copiedExtPrompt ? "已复制海报指令" : "一键复制海报指令"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
