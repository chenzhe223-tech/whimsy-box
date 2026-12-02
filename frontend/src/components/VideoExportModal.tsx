import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import {
  DavyLabMediaExporter,
  buildExportFilename,
  detectBrowserCapabilities,
  estimateFileSizeMB,
  resolveDimensions,
  type AspectRatioOption,
  type BrowserCapabilities,
  type ExportConfig,
  type ExportFormat,
  type ExportProgress,
  type ExportResult,
  type FrameRenderer,
  type PlaybackSpeed,
  type QualityLevel,
  type ResolutionPreset,
} from "../lib/davylab-media-exporter";

interface VideoExportModalProps {
  open: boolean;
  onClose: () => void;
  workName: string;
  originalDimensions: { width: number; height: number };
  /** 矢量原生渲染回调：接收逻辑画布尺寸 (logicalW, logicalH) 与动画进度 */
  renderLogicalFrame: FrameRenderer;
}

const FORMAT_OPTIONS: Array<{ id: ExportFormat; label: string; tag: string; desc: string }> = [
  { id: "mp4", label: "MP4", tag: "默认推荐", desc: "H.264 + AAC · YUV420P · Fast-Start，适配微信/朋友圈/视频号/抖音/小红书" },
  { id: "webm", label: "WebM", tag: "网页极速", desc: "VP9 / VP8 编码，适合网页内嵌与浏览器应用播放" },
  { id: "gif", label: "GIF", tag: "动图分享", desc: "优化调色板 + 无限循环，适合微信表情/动态海报轻分享" },
];

const RESOLUTION_OPTIONS: Array<{ id: ResolutionPreset; label: string }> = [
  { id: "720p", label: "720P" },
  { id: "1080p", label: "1080P" },
  { id: "2k", label: "2K" },
  { id: "4k", label: "4K" },
];

const RATIO_OPTIONS: Array<{ id: AspectRatioOption; label: string }> = [
  { id: "9:16", label: "9:16 竖屏" },
  { id: "3:4", label: "3:4 小红书" },
  { id: "16:9", label: "16:9 横屏" },
  { id: "1:1", label: "1:1 方形" },
  { id: "original", label: "原始比例" },
];

const DURATION_PRESETS = [5, 15, 30, 45, 60];
const SPEED_OPTIONS: PlaybackSpeed[] = [0.5, 1, 1.5, 2];
const QUALITY_OPTIONS: Array<{ id: QualityLevel; label: string }> = [
  { id: "standard", label: "标准" },
  { id: "high", label: "高清" },
  { id: "ultra", label: "极致" },
];

export function VideoExportModal({
  open,
  onClose,
  workName,
  originalDimensions,
  renderLogicalFrame,
}: VideoExportModalProps) {
  // 默认配置严格按规范：MP4、1080P、9:16、30 FPS、高清
  const [format, setFormat] = useState<ExportFormat>("mp4");
  const [resolution, setResolution] = useState<ResolutionPreset>("1080p");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>("9:16");
  const [fps, setFps] = useState<number>(30);
  const [durationSec, setDurationSec] = useState<number>(5);
  const [customDuration, setCustomDuration] = useState<string>("");
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [quality, setQuality] = useState<QualityLevel>("high");
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);

  const [caps, setCaps] = useState<BrowserCapabilities | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [result, setResult] = useState<ExportResult | null>(null);
  const [shareNote, setShareNote] = useState<string>("");

  const abortRef = useRef<AbortController | null>(null);

  const targetDims = useMemo(
    () => resolveDimensions(resolution, aspectRatio, originalDimensions, format),
    [resolution, aspectRatio, originalDimensions, format]
  );

  // 切换格式时动态适配合理参数（GIF 自动切低帧率并禁用音轨）
  const handleSelectFormat = (next: ExportFormat) => {
    setFormat(next);
    setResult(null);
    setErrorMsg("");
    if (next === "gif") {
      setFps(12);
      setIncludeAudio(false);
      if (durationSec > 15) setDurationSec(5);
    } else {
      setFps((prev) => (prev < 24 ? 30 : prev));
      if (next === "mp4") setIncludeAudio(true);
    }
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    void detectBrowserCapabilities(targetDims.width, targetDims.height).then((c) => {
      if (active) setCaps(c);
    });
    return () => {
      active = false;
    };
  }, [open, targetDims.width, targetDims.height]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  if (!open) return null;

  const effectiveDuration = Math.max(
    1,
    Math.min(180, Number(customDuration) > 0 ? Number(customDuration) : durationSec)
  );

  const config: ExportConfig = {
    format,
    resolution,
    aspectRatio,
    fps,
    durationSec: effectiveDuration,
    playbackSpeed,
    quality,
    includeAudio: format === "mp4" ? includeAudio : false,
    workName,
    originalDimensions,
  };

  const estimatedMB = estimateFileSizeMB(config);
  const previewFilename = buildExportFilename(workName, resolution, format);
  const fpsOptions = format === "gif" ? [10, 12, 15, 20] : [24, 30, 60];

  /** 按目标分辨率进行矢量原生重渲染（DPI 等比缩放，禁止低清放大与拉伸） */
  const renderHighResFrame: FrameRenderer = (ctx, targetW, targetH, animP) => {
    const isWide = targetW > targetH;
    const isSquare = Math.abs(targetW - targetH) < 4;
    const logicalShort = isSquare ? 960 : isWide ? 720 : 720;
    const logicalW = isWide ? Math.round((logicalShort * targetW) / targetH) : logicalShort;
    const logicalH = isWide ? logicalShort : Math.round((logicalShort * targetH) / targetW);
    const scaleX = targetW / logicalW;
    const scaleY = targetH / logicalH;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    renderLogicalFrame(ctx, logicalW, logicalH, animP);
    ctx.restore();
  };

  const handleStartExport = async () => {
    if (exporting) return;
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);
    setErrorMsg("");
    setShareNote("");
    setExporting(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await DavyLabMediaExporter.export(
        config,
        renderHighResFrame,
        (p) => setProgress(p),
        controller.signal
      );
      setResult(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorMsg("已取消导出。");
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleSave = () => {
    if (!result) return;
    DavyLabMediaExporter.download(result);
    setShareNote("已触发本地下载。");
  };

  const handleNativeShare = async () => {
    if (!result) return;
    const outcome = await DavyLabMediaExporter.shareNativeOrDownload(result);
    setShareNote(
      outcome === "shared"
        ? "已唤起系统原生分享面板（可直接保存至相册或分享至微信/抖音）。"
        : "当前桌面浏览器不支持文件级原生分享，已为您直接保存文件。"
    );
  };

  return (
    <div className="drawer-backdrop" onClick={() => !exporting && onClose()}>
      <div
        className="drawer export-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="高清动态视频导出配置"
      >
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Film size={18} />
            <div>
              <strong>DAVYLAB 高清动态视频导出引擎</strong>
              <div style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 400 }}>
                矢量原生高清重渲染 · 支持 MP4 / WebM / GIF 真编码封装
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={() => !exporting && onClose()}
            disabled={exporting}
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body" style={{ gap: 14 }}>
          {/* 1. 导出格式 */}
          <section className="exp-section">
            <div className="exp-label">导出格式</div>
            <div className="exp-format-grid">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={exporting}
                  className={`exp-format-card ${format === opt.id ? "active" : ""}`}
                  onClick={() => handleSelectFormat(opt.id)}
                >
                  <div className="exp-format-top">
                    <span className="exp-format-name">{opt.label}</span>
                    <span className="exp-format-tag">{opt.tag}</span>
                  </div>
                  <div className="exp-format-desc">{opt.desc}</div>
                </button>
              ))}
            </div>
          </section>

          {/* 2. 画质 + 比例 */}
          <div className="exp-two-col">
            <section className="exp-section">
              <div className="exp-label">视频画质（禁止低清放大）</div>
              <div className="exp-pill-row">
                {RESOLUTION_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${resolution === r.id ? "active" : ""}`}
                    onClick={() => setResolution(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="exp-section">
              <div className="exp-label">画面比例</div>
              <div className="exp-pill-row">
                {RATIO_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${aspectRatio === r.id ? "active" : ""}`}
                    onClick={() => setAspectRatio(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* 3. 帧率 + 播放速度 + 导出质量 */}
          <div className="exp-three-col">
            <section className="exp-section">
              <div className="exp-label">
                {format === "gif" ? "GIF 帧率（体积优化）" : "视频帧率 (FPS)"}
              </div>
              <div className="exp-pill-row">
                {fpsOptions.map((f) => (
                  <button
                    key={f}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${fps === f ? "active" : ""}`}
                    onClick={() => setFps(f)}
                  >
                    {f} FPS
                  </button>
                ))}
              </div>
            </section>

            <section className="exp-section">
              <div className="exp-label">播放速度</div>
              <div className="exp-pill-row">
                {SPEED_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${playbackSpeed === s ? "active" : ""}`}
                    onClick={() => setPlaybackSpeed(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </section>

            <section className="exp-section">
              <div className="exp-label">导出质量</div>
              <div className="exp-pill-row">
                {QUALITY_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${quality === q.id ? "active" : ""}`}
                    onClick={() => setQuality(q.id)}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* 4. 视频时长 + 音频兼容开关 */}
          <div className="exp-two-col">
            <section className="exp-section">
              <div className="exp-label">视频时长（秒）</div>
              <div className="exp-pill-row">
                {DURATION_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={exporting}
                    className={`studio-chip ${!customDuration && durationSec === sec ? "active" : ""}`}
                    onClick={() => {
                      setDurationSec(sec);
                      setCustomDuration("");
                    }}
                  >
                    {sec}s
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={exporting}
                  className="search-input"
                  style={{ width: 82, padding: "4px 8px", fontSize: 12 }}
                  placeholder="自定义"
                  value={customDuration}
                  onChange={(e) => setCustomDuration(e.target.value)}
                />
              </div>
            </section>

            {format === "mp4" && (
              <section className="exp-section">
                <div className="exp-label">微信 / 抖音音轨兼容</div>
                <label className="exp-checkbox">
                  <input
                    type="checkbox"
                    checked={includeAudio}
                    disabled={exporting}
                    onChange={(e) => setIncludeAudio(e.target.checked)}
                  />
                  <span>封装静音 AAC 音轨（提升微信/视频号/iOS 相册兼容性）</span>
                </label>
              </section>
            )}
          </div>

          {/* 5. 导出参数摘要与浏览器能力检测 */}
          <div className="exp-summary-box">
            <div className="exp-summary-grid">
              <div>
                <span className="exp-sum-k">输出像素</span>
                <strong className="exp-sum-v">
                  {targetDims.width} × {targetDims.height}
                </strong>
              </div>
              <div>
                <span className="exp-sum-k">预计体积</span>
                <strong className="exp-sum-v">约 {estimatedMB} MB</strong>
              </div>
              <div>
                <span className="exp-sum-k">编码引擎</span>
                <strong className="exp-sum-v">
                  {format === "gif"
                    ? "Web Worker + gifenc"
                    : format === "mp4"
                      ? caps?.mp4H264
                        ? "WebCodecs + Mediabunny"
                        : "FFmpeg.wasm 兼容引擎"
                      : caps?.webmVp9
                        ? "WebCodecs + Mediabunny"
                        : "MediaRecorder WebM"}
                </strong>
              </div>
            </div>
            <div className="exp-filename">
              文件命名：<code>{previewFilename}</code>
            </div>
          </div>

          {/* 6. 实时进度与报错重试 */}
          {exporting && progress && (
            <div className="exp-progress-box">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                  <Loader2 size={14} className="spin" />
                  {progress.message}
                </span>
                <strong style={{ fontFamily: "var(--font-mono)" }}>{progress.percent}%</strong>
              </div>
              <div className="exp-progress-track">
                <div className="exp-progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--ink-muted)" }}>
                <span>引擎：{progress.engineUsed}</span>
                <button type="button" className="btn btn-sm" onClick={handleCancel}>
                  取消导出
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="banner banner-error" style={{ justifyContent: "space-between" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <AlertCircle size={15} />
                {errorMsg}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => void handleStartExport()}>
                <RotateCcw size={12} /> 重试
              </button>
            </div>
          )}

          {/* 7. 成品回放预览 + 下载 + 移动端原生分享 */}
          {result && (
            <div className="exp-result-box">
              <div className="exp-result-head">
                <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--teal)", fontWeight: 700 }}>
                  <CheckCircle2 size={16} />
                  导出成功（{(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB）
                </span>
                <span style={{ fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--ink-muted)" }}>
                  {result.codecSummary} · {result.width}×{result.height} @ {result.fps}fps
                </span>
              </div>

              <div className="exp-preview-media">
                {result.format === "gif" ? (
                  <img src={result.url} alt={result.filename} className="exp-media-el" />
                ) : (
                  <video
                    src={result.url}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="exp-media-el"
                  />
                )}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-success" onClick={handleSave}>
                  <Download size={14} /> 保存到本地 ({result.format.toUpperCase()})
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void handleNativeShare()}>
                  <Share2 size={14} /> 手机相册 / 系统分享
                </button>
              </div>
              {shareNote && <div style={{ fontSize: 12, color: "var(--accent)" }}>{shareNote}</div>}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
            DAVYLAB 公共媒体导出引擎 · 零服务器成本纯本地编码
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose} disabled={exporting}>
              关闭
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={exporting}
              onClick={() => void handleStartExport()}
            >
              <Film size={14} />
              {exporting ? "编码导出中..." : result ? "重新导出" : `开始导出 ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
