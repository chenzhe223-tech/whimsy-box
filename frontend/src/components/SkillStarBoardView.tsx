import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  CheckSquare,
  Download,
  ExternalLink,
  FileText,
  Film,
  GitFork,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lightbulb,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Star,
  TrendingUp,
  Video,
  Wand2,
} from "lucide-react";
import { fetchGithubSkillReadme, fetchGithubSkills } from "../api/client";
import type {
  GitHubSkillItem,
  RawItem,
  SkillAiInsight,
  SkillBoardMode,
  SkillBoardResponse,
  SkillRegionFilter,
  SkillSpecialTrackId,
  SkillTrackId,
} from "../types/api";
import { downloadMarkdown, formatRelativeTime } from "../utils/exportBrief";
import {
  SKILL_SPECIAL_TRACKS,
  SKILL_TRACK_META_MAP,
  analyzeSkillHeuristic,
  buildSkillStudioSeed,
  buildSkillsBoardMarkdown,
  formatStarCount,
  generateSkillAiInsight,
  getDeltaSourceLabel,
  getSkillTracks,
  loadCachedSkillInsights,
  saveCachedSkillInsight,
  skillToRawItem,
  sortAndFilterSkills,
} from "../utils/skillRadarEngine";
import type { StudioSeed } from "./StudioView";

interface SkillStarBoardViewProps {
  pinnedHashes: Set<string>;
  onTogglePin: (item: RawItem) => void;
  onSendToStudio: (seed: StudioSeed) => void;
  onSendToPublish: (title: string, subtitle: string, items: RawItem[]) => void;
  onSendToThinkTank?: (focusText: string) => void;
  onOpenLlmSettings?: () => void;
}

export function SkillStarBoardView({
  pinnedHashes,
  onTogglePin,
  onSendToStudio,
  onSendToPublish,
  onSendToThinkTank,
  onOpenLlmSettings,
}: SkillStarBoardViewProps) {
  const [board, setBoard] = useState<SkillBoardResponse | null>(null);
  const [boardMode, setBoardMode] = useState<SkillBoardMode>("global");
  const [trackFilter, setTrackFilter] = useState<SkillTrackId>("all");
  const [regionFilter, setRegionFilter] = useState<SkillRegionFilter>("ALL");
  const [kindFilter, setKindFilter] = useState<string>("");
  const [langFilter, setLangFilter] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");

  const [aiInsights, setAiInsights] = useState<Record<string, SkillAiInsight>>(() =>
    loadCachedSkillInsights()
  );
  const [analyzingKey, setAnalyzingKey] = useState<string | null>(null);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());

  const loadBoard = useCallback(async (forceLive = false) => {
    if (forceLive) setRefreshing(true);
    else setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetchGithubSkills(forceLive);
      setBoard(res);
      if (forceLive) {
        setStatusMsg(
          res.data_source === "edge_live_github"
            ? `已从边缘实时通道刷新 ${res.counts.total} 个仓库`
            : `已加载最新快照（${res.counts.total} 个仓库）`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "加载开源 Skill 摘星榜失败");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadBoard(false);
  }, [loadBoard]);

  const trackCounts = useMemo(() => {
    const map: Record<SkillSpecialTrackId, number> = {
      ui_design: 0,
      video_motion: 0,
      image_gen: 0,
      video_gen: 0,
      data_scraping: 0,
    };
    for (const it of board?.items || []) {
      if (regionFilter !== "ALL" && it.region !== regionFilter) continue;
      for (const tid of getSkillTracks(it)) {
        map[tid] += 1;
      }
    }
    return map;
  }, [board, regionFilter]);

  const activeTrackMeta = trackFilter !== "all" ? SKILL_TRACK_META_MAP[trackFilter] : null;

  const trackScopedItems = useMemo(() => {
    const base = board?.items || [];
    if (trackFilter === "all") return base;
    return base.filter((it) => getSkillTracks(it).includes(trackFilter));
  }, [board, trackFilter]);

  const kindOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of trackScopedItems) {
      counts.set(it.skill_kind, (counts.get(it.skill_kind) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [trackScopedItems]);

  const langOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of trackScopedItems) {
      if (it.language) counts.set(it.language, (counts.get(it.language) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [trackScopedItems]);

  const visibleItems = useMemo(
    () =>
      sortAndFilterSkills(board?.items || [], {
        boardMode,
        region: regionFilter,
        track: trackFilter,
        kind: kindFilter,
        language: langFilter,
        keyword,
      }),
    [board, boardMode, regionFilter, trackFilter, kindFilter, langFilter, keyword]
  );

  const cnTotal = useMemo(
    () => trackScopedItems.filter((i) => i.region === "CN").length,
    [trackScopedItems]
  );
  const globalTotal = useMemo(
    () => trackScopedItems.filter((i) => i.region === "GLOBAL").length,
    [trackScopedItems]
  );
  const topWeeklyItem = useMemo(() => {
    const withDelta = trackScopedItems.filter((i) => i.stars_7d_delta !== null);
    withDelta.sort((a, b) => (b.stars_7d_delta || 0) - (a.stars_7d_delta || 0));
    return withDelta[0] || null;
  }, [trackScopedItems]);

  const handleAnalyzeAi = async (item: GitHubSkillItem) => {
    const key = item.full_name.toLowerCase();
    setAnalyzingKey(key);
    setErrorMsg("");
    setStatusMsg(`正在拉取 ${item.full_name} README 并执行 AI 深度拆解...`);
    try {
      const readme = await fetchGithubSkillReadme(item.full_name).catch(() => "");
      const insight = await generateSkillAiInsight(item, readme);
      const next = saveCachedSkillInsight(item.full_name, insight);
      setAiInsights(next);
      setStatusMsg(
        `已完成「${item.name}」AI 深度拆解（${insight.basedOnReadme ? "含 README 核验" : "基于简介与元数据"}）`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      if (/API Key|模型配置/.test(msg)) {
        onOpenLlmSettings?.();
      }
    } finally {
      setAnalyzingKey(null);
    }
  };

  const toggleSelect = (fullName: string) => {
    const k = fullName.toLowerCase();
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const handleBatchPublish = () => {
    const picked = (board?.items || []).filter((it) =>
      selectedSet.has(it.full_name.toLowerCase())
    );
    if (picked.length === 0) return;
    const rawItems = picked.map((it) => skillToRawItem(it, aiInsights[it.full_name.toLowerCase()]));
    const modeLabel = boardMode === "rising" ? "周上升最快榜" : "全球摘星榜";
    const trackPrefix = activeTrackMeta ? `${activeTrackMeta.label}专项 · ` : "";
    const regLabel =
      regionFilter === "CN" ? "中国开源" : regionFilter === "GLOBAL" ? "全球生态" : "全球/中国精选";
    onSendToPublish(
      `开源 Skill ${trackPrefix}${modeLabel} · ${regLabel} Top ${picked.length}`,
      `By DAVYLAB · 方案 A 开源工具雷达（${new Date().toLocaleDateString("zh-CN")}）`,
      rawItems
    );
  };

  const handleExportMd = () => {
    const trackPrefix = activeTrackMeta ? `${activeTrackMeta.label}专项 · ` : "";
    const label = `开源 Skill ${trackPrefix}${boardMode === "rising" ? "周上升最快榜" : "全球摘星榜"}（${regionFilter}）`;
    const md = buildSkillsBoardMarkdown(visibleItems.slice(0, 50), label);
    downloadMarkdown(`meridian-skills-${trackFilter}-${boardMode}-${regionFilter.toLowerCase()}.md`, md);
  };

  const renderTrackIcon = (tid: SkillTrackId) => {
    switch (tid) {
      case "ui_design":
        return <LayoutTemplate size={14} />;
      case "video_motion":
        return <Film size={14} />;
      case "image_gen":
        return <Wand2 size={14} />;
      case "video_gen":
        return <Video size={14} />;
      case "data_scraping":
        return <Radar size={14} />;
      default:
        return <Layers size={14} />;
    }
  };

  const weeklyModeHint =
    board?.weekly_delta_mode === "snapshot_7d"
      ? `真实 7 日快照差分（已积累 ${board.history_days_count} 天）`
      : board?.weekly_delta_mode === "trending_weekly"
      ? "GitHub Trending 周榜实抓 + 新建仓增速估算（积累满 7 天后切换全量 Δ7d）"
      : "近 14 天新建仓增速折算估算（积累满 7 天后切换真实 Δ7d）";

  return (
    <div className="skill-board-wrap">
      {/* KPI Header */}
      <div className="panel skill-kpi-bar">
        <div className="skill-kpi-left">
          <div className="skill-title-row">
            <Star size={17} className="skill-accent-star" />
            <h2 className="skill-board-title">开源 Skill 摘星榜</h2>
            <span className="skill-track-pill">方案 A · 开源工具雷达</span>
          </div>
          <p className="skill-board-sub">
            聚焦 GitHub AI Agent Skill、MCP Server、Claude Code / Codex 插件与自动化工作流；
            中国/世界为启发式自动识别，周增速口径：<strong>{weeklyModeHint}</strong>
            {board?.generated_at ? ` · 更新于 ${formatRelativeTime(board.generated_at)}` : ""}
          </p>
        </div>

        <div className="skill-kpi-cards">
          <div className="skill-mini-stat">
            <span>{activeTrackMeta ? `${activeTrackMeta.shortLabel}榜` : "入榜项目"}</span>
            <strong>{trackScopedItems.length}</strong>
          </div>
          <div className="skill-mini-stat">
            <span>中国 CN</span>
            <strong style={{ color: "#e11d48" }}>{cnTotal}</strong>
          </div>
          <div className="skill-mini-stat">
            <span>世界 GLOBAL</span>
            <strong style={{ color: "#2563eb" }}>{globalTotal}</strong>
          </div>
          <div className="skill-mini-stat">
            <span>本周领涨</span>
            <strong style={{ color: "#059669" }}>
              {topWeeklyItem?.stars_7d_delta ? `+${formatStarCount(topWeeklyItem.stars_7d_delta)}` : "-"}
            </strong>
          </div>
        </div>
      </div>

      {/* Specialized Track Boards */}
      <div className="panel skill-track-panel">
        <div className="skill-track-grid" role="tablist" aria-label="专项榜单切换">
          <button
            type="button"
            className={`skill-track-card ${trackFilter === "all" ? "active" : ""}`}
            onClick={() => {
              setTrackFilter("all");
              setKindFilter("");
              setLangFilter("");
            }}
          >
            <div className="skill-track-card-top">
              <span className="skill-track-icon all">{renderTrackIcon("all")}</span>
              <strong>全部综合榜</strong>
              <span className="skill-track-count">
                {regionFilter === "ALL"
                  ? board?.counts.total ?? 0
                  : (board?.items || []).filter((i) => i.region === regionFilter).length}
              </span>
            </div>
            <span className="skill-track-desc">全量 Skill / MCP / Agent / 工作流</span>
          </button>

          {SKILL_SPECIAL_TRACKS.map((tr) => {
            const isActive = trackFilter === tr.id;
            return (
              <button
                key={tr.id}
                type="button"
                className={`skill-track-card ${isActive ? "active" : ""}`}
                style={
                  isActive
                    ? { borderColor: tr.color, boxShadow: `0 0 0 1px ${tr.color}` }
                    : undefined
                }
                onClick={() => {
                  setTrackFilter(tr.id);
                  setKindFilter("");
                  setLangFilter("");
                }}
              >
                <div className="skill-track-card-top">
                  <span
                    className="skill-track-icon"
                    style={{ color: tr.color, background: `${tr.color}18`, borderColor: `${tr.color}40` }}
                  >
                    {renderTrackIcon(tr.id)}
                  </span>
                  <strong>{tr.label}</strong>
                  <span className="skill-track-count">{trackCounts[tr.id]}</span>
                </div>
                <span className="skill-track-desc">{tr.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode & Filters */}
      <div className="panel skill-controls">
        <div className="skill-controls-row">
          <div className="skill-mode-switch" role="tablist" aria-label="榜单切换">
            <button
              type="button"
              className={`skill-mode-btn ${boardMode === "global" ? "active" : ""}`}
              onClick={() => setBoardMode("global")}
            >
              <Globe size={14} />
              全球摘星总榜
            </button>
            <button
              type="button"
              className={`skill-mode-btn ${boardMode === "rising" ? "active" : ""}`}
              onClick={() => setBoardMode("rising")}
            >
              <TrendingUp size={14} />
              周上升最快榜
            </button>
          </div>

          <div className="chip-row" aria-label="地区筛选">
            {(
              [
                ["ALL", `全部 (${trackScopedItems.length})`],
                ["CN", `中国 CN (${cnTotal})`],
                ["GLOBAL", `世界 GLOBAL (${globalTotal})`],
              ] as Array<[SkillRegionFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`chip ${regionFilter === val ? "chip-active" : ""}`}
                onClick={() => setRegionFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="skill-right-actions">
            {selectedSet.size > 0 && (
              <button type="button" className="btn btn-primary" onClick={handleBatchPublish}>
                <Sparkles size={13} />
                打包 {selectedSet.size} 项送发布台
              </button>
            )}
            <button type="button" className="btn" onClick={handleExportMd} disabled={visibleItems.length === 0}>
              <Download size={13} />
              导出 MD
            </button>
            <button
              type="button"
              className="btn"
              disabled={refreshing || loading}
              onClick={() => void loadBoard(true)}
            >
              <RefreshCw size={13} className={refreshing ? "spin" : ""} />
              {refreshing ? "刷新中..." : "实时刷新"}
            </button>
          </div>
        </div>

        <div className="skill-controls-row skill-controls-sub">
          <div className="chip-row">
            <button
              type="button"
              className={`chip ${kindFilter === "" ? "chip-active" : ""}`}
              onClick={() => setKindFilter("")}
            >
              全部类型
            </button>
            {kindOptions.map(([k, cnt]) => (
              <button
                key={k}
                type="button"
                className={`chip ${kindFilter === k ? "chip-active" : ""}`}
                onClick={() => setKindFilter(kindFilter === k ? "" : k)}
              >
                {k} ({cnt})
              </button>
            ))}
          </div>

          <div className="skill-search-group">
            <select
              className="skill-lang-select"
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              aria-label="编程语言筛选"
            >
              <option value="">全部语言</option>
              {langOptions.map(([lang, cnt]) => (
                <option key={lang} value={lang}>
                  {lang} ({cnt})
                </option>
              ))}
            </select>
            <div className="skill-search-box">
              <Search size={13} />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜仓库 / 技能 / topic..."
              />
            </div>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="banner banner-info">
          <span>{statusMsg}</span>
          <button type="button" className="btn-icon" onClick={() => setStatusMsg("")}>
            ✕
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="banner banner-error">
          <span>{errorMsg}</span>
          <button type="button" className="btn-icon" onClick={() => setErrorMsg("")}>
            ✕
          </button>
        </div>
      )}

      {/* List */}
      {loading && !board ? (
        <div className="panel skill-empty">正在加载开源 Skill 摘星榜...</div>
      ) : visibleItems.length === 0 ? (
        <div className="panel skill-empty">
          当前筛选条件下暂无匹配仓库，试试切换地区/类型或清空关键词。
        </div>
      ) : (
        <div className="skill-grid">
          {visibleItems.map((item, idx) => {
            const key = item.full_name.toLowerCase();
            const h = analyzeSkillHeuristic(item);
            const ai = aiInsights[key];
            const deltaMeta = getDeltaSourceLabel(item);
            const rawItem = skillToRawItem(item, ai);
            const isPinned = pinnedHashes.has(rawItem.item_hash);
            const isSelected = selectedSet.has(key);
            const isAnalyzing = analyzingKey === key;

            return (
              <article key={item.full_name} className={`panel skill-card ${isSelected ? "selected" : ""}`}>
                <div className="skill-card-head">
                  <div className="skill-card-title-group">
                    <button
                      type="button"
                      className="btn-icon skill-check-btn"
                      onClick={() => toggleSelect(item.full_name)}
                      title="勾选用于打包生成榜单海报/视频"
                    >
                      {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                    </button>
                    <span className={`skill-rank-badge ${idx < 3 ? "top" : ""}`}>#{idx + 1}</span>
                    {item.owner_avatar && (
                      <img src={item.owner_avatar} alt={item.owner_login} className="skill-avatar" loading="lazy" />
                    )}
                    <div className="skill-name-col">
                      <a
                        href={item.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="skill-repo-link"
                      >
                        <span>{item.full_name}</span>
                        <ExternalLink size={12} />
                      </a>
                      <div className="skill-badges">
                        <span
                          className={`skill-region-tag ${item.region === "CN" ? "cn" : "global"}`}
                          title={`地区判定依据：${item.region_reason}`}
                        >
                          {item.region === "CN" ? "CN · 中国" : "GLOBAL · 世界"}
                        </span>
                        <span className="skill-kind-tag">{item.skill_kind}</span>
                        {getSkillTracks(item).map((tid) => {
                          const tm = SKILL_TRACK_META_MAP[tid];
                          return (
                            <button
                              key={tid}
                              type="button"
                              className="skill-track-chip"
                              style={{
                                color: tm.color,
                                borderColor: `${tm.color}45`,
                                background: `${tm.color}12`,
                              }}
                              onClick={() => {
                                setTrackFilter(tid);
                                setKindFilter("");
                                setLangFilter("");
                              }}
                              title={`点击切换到「${tm.label}」专项榜`}
                            >
                              {tm.shortLabel}
                            </button>
                          );
                        })}
                        <span className="skill-meta-tag">{item.language}</span>
                        <span className="skill-meta-tag">{item.license}</span>
                        <span className={`skill-activity-tag tone-${h.activityTone}`}>{h.activityLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="skill-metrics">
                    <div className="skill-metric-main" title={`累计 ${item.stars} Stars`}>
                      <Star size={14} className="skill-accent-star" />
                      <strong>{formatStarCount(item.stars)}</strong>
                    </div>
                    <div className="skill-metric-sub" title={`Forks ${item.forks} / Issues ${item.open_issues}`}>
                      <GitFork size={12} />
                      <span>{formatStarCount(item.forks)}</span>
                    </div>
                    <div className={`skill-delta-pill ${deltaMeta.badgeClass}`} title={item.delta_note}>
                      {item.stars_7d_delta !== null ? (
                        <>
                          +{formatStarCount(item.stars_7d_delta)}
                          {item.stars_7d_pct !== null ? ` (${item.stars_7d_pct}%)` : ""}
                        </>
                      ) : (
                        "基线中"
                      )}
                      <small>{deltaMeta.label}</small>
                    </div>
                  </div>
                </div>

                {/* Structured Analysis: Purpose / Scope / Dev Advice */}
                <div className={`skill-analysis-box ${ai ? "ai-enriched" : ""}`}>
                  {ai && (
                    <div className="skill-ai-badge-row">
                      <span>✨ AI 深度拆解（{ai.modelUsed} · {ai.basedOnReadme ? "已读 README" : "元数据版"}）</span>
                      <span>{formatRelativeTime(ai.generatedAt)}</span>
                    </div>
                  )}
                  <div className="skill-analysis-line">
                    <span className="skill-field-label">主要作用</span>
                    <span className="skill-field-val">{ai?.mainPurpose || h.mainPurpose}</span>
                  </div>
                  <div className="skill-analysis-line">
                    <span className="skill-field-label">应用范围</span>
                    <span className="skill-field-val">
                      {(ai?.applicationScopes || h.applicationScopes).map((s) => (
                        <span key={s} className="skill-scope-chip">
                          {s}
                        </span>
                      ))}
                      <em className="skill-target-users">适合：{ai?.targetUsers || h.targetUsers}</em>
                    </span>
                  </div>
                  <div className="skill-analysis-line">
                    <span className="skill-field-label">开发建议</span>
                    <span className="skill-field-val">{ai?.devAdvice || h.devAdvice}</span>
                  </div>
                  <div className="skill-analysis-line">
                    <span className="skill-field-label warn">避坑提示</span>
                    <span className="skill-field-val muted">{ai?.riskNote || h.riskNote}</span>
                  </div>
                  {ai?.workflowIdeas && ai.workflowIdeas.length > 0 && (
                    <div className="skill-analysis-line">
                      <span className="skill-field-label">落地工作流</span>
                      <span className="skill-field-val">{ai.workflowIdeas.join(" ｜ ")}</span>
                    </div>
                  )}
                  <div className="skill-material-strip">
                    <span><strong>文</strong> {ai?.articleAngle || h.materialAngles.article}</span>
                    <span><strong>图</strong> {ai?.stickerAngle || h.materialAngles.sticker}</span>
                    <span><strong>影</strong> {ai?.videoAngle || h.materialAngles.video}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="skill-card-actions">
                  <button
                    type="button"
                    className="btn skill-btn-ai"
                    disabled={isAnalyzing}
                    onClick={() => void handleAnalyzeAi(item)}
                  >
                    <Sparkles size={13} className={isAnalyzing ? "spin" : ""} />
                    {isAnalyzing ? "拆解中..." : ai ? "重跑 AI 拆解" : "AI 深度拆解"}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onSendToStudio(buildSkillStudioSeed(item, "article", ai))}
                  >
                    <FileText size={13} />
                    做文章
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onSendToStudio(buildSkillStudioSeed(item, "sticker", ai))}
                  >
                    <ImageIcon size={13} />
                    做贴图
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onSendToStudio(buildSkillStudioSeed(item, "video", ai))}
                  >
                    <Film size={13} />
                    做视频
                  </button>
                  {onSendToThinkTank && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        onSendToThinkTank(
                          `重点研判开源 Skill「${item.full_name}」（${item.region}，★${item.stars}，${item.skill_kind}）：${ai?.mainPurpose || h.mainPurpose}`
                        )
                      }
                    >
                      <Lightbulb size={13} />
                      送智囊团
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn ${isPinned ? "btn-primary" : ""}`}
                    onClick={() => onTogglePin(rawItem)}
                  >
                    <Bookmark size={13} />
                    {isPinned ? "已收藏" : "收藏"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
