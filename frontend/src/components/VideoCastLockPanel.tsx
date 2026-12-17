import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Lock,
  Palette,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import type {
  FrameOneCharacter,
  FrameOneConnectionState,
  FrameOneVisualStyle,
} from "../utils/frameOneBridge";
import {
  NARRATIVE_STYLE_OPTIONS,
  type NarrativeStyleSelection,
} from "../utils/narrativeScriptEngine";
import {
  GOLDEN_DURATION_OPTIONS,
  VIDEO_CAST_OPTIONS,
  type CastConsistencyBundle,
  type GoldenDurationSec,
  type VideoAspectRatio,
  type VideoCastMode,
} from "../utils/videoStudioPromptBuilder";

interface VideoCastLockPanelProps {
  narrativeStyle: NarrativeStyleSelection;
  onChangeNarrativeStyle: (v: NarrativeStyleSelection) => void;
  videoDuration: GoldenDurationSec;
  onChangeVideoDuration: (v: GoldenDurationSec) => void;
  videoAspect: VideoAspectRatio;
  onChangeVideoAspect: (v: VideoAspectRatio) => void;
  videoCastMode: VideoCastMode;
  onChangeVideoCastMode: (v: VideoCastMode) => void;
  activeVisualStyle: FrameOneVisualStyle;
  onChangeVideoStyleId: (id: string) => void;
  frameOneUrl: string;
  onChangeFrameOneUrl: (url: string) => void;
  frameOneState: FrameOneConnectionState;
  probingFrameOne: boolean;
  onSyncFrameOne: (url: string) => void;
  activeCastBundle: CastConsistencyBundle;
  onToggleCharacter: (id: string) => void;
  customCharacterAnchor: string;
  onChangeCustomCharacterAnchor: (v: string) => void;
}

export function VideoCastLockPanel({
  narrativeStyle,
  onChangeNarrativeStyle,
  videoDuration,
  onChangeVideoDuration,
  videoAspect,
  onChangeVideoAspect,
  videoCastMode,
  onChangeVideoCastMode,
  activeVisualStyle,
  onChangeVideoStyleId,
  frameOneUrl,
  onChangeFrameOneUrl,
  frameOneState,
  probingFrameOne,
  onSyncFrameOne,
  activeCastBundle,
  onToggleCharacter,
  customCharacterAnchor,
  onChangeCustomCharacterAnchor,
}: VideoCastLockPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const castLabel =
    VIDEO_CAST_OPTIONS.find((c) => c.id === videoCastMode)?.label || "单人出镜口播";
  const charSummary = activeCastBundle.characters
    .map((c: FrameOneCharacter) => c.name.split("（")[0])
    .join(" + ");

  return (
    <div
      className="studio-config-group"
      style={{
        gridColumn: "1 / -1",
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 10,
        padding: "10px 13px",
        borderRadius: 10,
        background: "var(--bg-subtle)",
        border: "1px solid var(--line)",
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          background: "transparent",
          border: "none",
          padding: 0,
          cursor: "pointer",
          textAlign: "left",
          width: "100%",
        }}
      >
        <span
          className="studio-config-label"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--ink)" }}
        >
          <Clapperboard size={14} style={{ color: "var(--accent)" }} />
          短视频导演参数 &amp; 角色/画风锁定
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--ink-muted)" }}>
          <span>
            {videoDuration === "auto" ? "智能定长" : `${videoDuration}s`} · {videoAspect} · {castLabel} · 锁脸：{charSummary} · {activeVisualStyle.name}
          </span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>

      {expanded && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="pill"
              style={{
                fontSize: 11,
                background: frameOneState.connected ? "rgba(16,185,129,0.12)" : "var(--bg-card)",
                color: frameOneState.connected ? "#047857" : "var(--ink-muted)",
                border: `1px solid ${frameOneState.connected ? "rgba(16,185,129,0.4)" : "var(--line)"}`,
              }}
            >
              {frameOneState.connected
                ? `FrameOne 已连接（${frameOneState.styles.length}画风 · ${frameOneState.characters.length}角色）`
                : `本机 FrameOne 未启动（已启用内置一致性锁）`}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="text"
                className="input"
                value={frameOneUrl}
                onChange={(e) => onChangeFrameOneUrl(e.target.value)}
                style={{ width: 158, padding: "3px 8px", fontSize: 11.5 }}
                title="FrameOne 本地服务地址（默认 http://127.0.0.1:8787）"
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={probingFrameOne}
                onClick={() => onSyncFrameOne(frameOneUrl)}
              >
                <RefreshCw size={12} className={probingFrameOne ? "spin" : ""} />
                {probingFrameOne ? "探测中..." : "同步 FrameOne"}
              </button>
            </div>
          </div>

          <div className="studio-chip-group" style={{ gap: 8 }}>
            <select
              className="select-pill"
              value={narrativeStyle}
              onChange={(e) => onChangeNarrativeStyle(e.target.value as NarrativeStyleSelection)}
              style={{ padding: "4px 9px", fontSize: 12, maxWidth: 230 }}
            >
              {NARRATIVE_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  题材：{opt.label}
                </option>
              ))}
            </select>
            <select
              className="select-pill"
              value={String(videoDuration)}
              onChange={(e) =>
                onChangeVideoDuration(
                  (e.target.value === "auto" ? "auto" : Number(e.target.value)) as GoldenDurationSec
                )
              }
              style={{ padding: "4px 9px", fontSize: 12 }}
            >
              {GOLDEN_DURATION_OPTIONS.map((opt) => (
                <option key={String(opt.sec)} value={String(opt.sec)}>
                  {opt.label}（{opt.shots}）
                </option>
              ))}
            </select>
            <select
              className="select-pill"
              value={videoAspect}
              onChange={(e) => onChangeVideoAspect(e.target.value as VideoAspectRatio)}
              style={{ padding: "4px 9px", fontSize: 12 }}
            >
              <option value="9:16">9:16 竖屏（抖音/视频号/Shorts）</option>
              <option value="16:9">16:9 横屏（YouTube/B站/短片）</option>
            </select>
            <select
              className="select-pill"
              value={videoCastMode}
              onChange={(e) => onChangeVideoCastMode(e.target.value as VideoCastMode)}
              style={{ padding: "4px 9px", fontSize: 12 }}
            >
              {VIDEO_CAST_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Palette size={13} style={{ color: "var(--accent)" }} />
              <select
                className="select-pill"
                value={activeVisualStyle.id}
                onChange={(e) => onChangeVideoStyleId(e.target.value)}
                style={{ padding: "4px 9px", fontSize: 12, maxWidth: 250 }}
              >
                {frameOneState.styles.map((st) => (
                  <option key={st.id} value={st.id}>
                    画风：{st.name}（{st.tag}）
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11.5, color: "var(--ink-muted)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 700, color: "var(--ink)" }}>
                <UserCheck size={13} style={{ color: "var(--teal)" }} />
                角色一致性锁定（{videoCastMode === "dual_dialogue" ? "双人最多选 2 位" : "单人锁定 1 位主角"}）：
              </span>
              <span>{activeVisualStyle.desc}</span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {frameOneState.characters.map((ch) => {
                const isPicked = activeCastBundle.characters.some((x) => x.id === ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onToggleCharacter(ch.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px",
                      borderRadius: 99,
                      fontSize: 12,
                      fontWeight: isPicked ? 700 : 500,
                      cursor: "pointer",
                      background: isPicked ? "var(--accent-soft, rgba(185,28,28,0.1))" : "var(--bg-card)",
                      color: isPicked ? "var(--accent)" : "var(--ink)",
                      border: `1.2px solid ${isPicked ? "var(--accent)" : "var(--line)"}`,
                    }}
                    title={ch.visual_anchor}
                  >
                    {ch.avatar_url && (
                      <img
                        src={ch.avatar_url}
                        alt={ch.name}
                        style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }}
                      />
                    )}
                    {isPicked && <Lock size={11} />}
                    <span>{ch.name}</span>
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              className="input"
              value={customCharacterAnchor}
              onChange={(e) => onChangeCustomCharacterAnchor(e.target.value)}
              placeholder="可选：自定义外貌定妆词（如：30岁东亚女性，齐肩黑发，驼色风衣，全片严禁换脸换装）"
              style={{ fontSize: 12, padding: "6px 10px" }}
            />
          </div>
        </>
      )}
    </div>
  );
}
