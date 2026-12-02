import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Mic,
  Music,
  Play,
  RotateCcw,
  Share2,
  Square,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { getApiBase } from "../api/client";
import {
  BGM_PRESETS,
  DavyLabMediaExporter,
  buildExportFilename,
  decodeAudioBlob,
  detectBrowserCapabilities,
  estimateFileSizeMB,
  playAudioBufferPreview,
  renderMixedAudioBuffer,
  resolveDimensions,
  type AspectRatioOption,
  type AudioMixConfig,
  type BgmPresetId,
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
  defaultNarration?: string;
  originalDimensions: { width: number; height: number };
  /** 矢量原生渲染回调：接收逻辑画布尺寸 (logicalW, logicalH) 与动画进度 */
  renderLogicalFrame: FrameRenderer;
}

const FORMAT_OPTIONS: Array<{ id: ExportFormat; label: string; tag: string; desc: string }> = [
  { id: "mp4", label: "MP4", tag: "默认推荐", desc: "H.264 + AAC · YUV420P · Fast-Start，适配微信/朋友圈/视频号/抖音/小红书" },
  { id: "webm", label: "WebM", tag: "网页极速", desc: "VP9 + Opus 编码，适合网页内嵌与浏览器应用播放" },
  { id: "gif", label: "GIF", tag: "动图分享", desc: "优化调色板 + 无限循环，适合微信表情/动态海报轻分享（无音频）" },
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

const TTS_VOICES = [
  { id: "zh-CN-YunxiNeural", label: "新闻男声（云希）" },
  { id: "zh-CN-XiaoxiaoNeural", label: "知性女声（晓晓）" },
  { id: "zh-CN-YunyangNeural", label: "财经播音（云扬）" },
  { id: "zh-CN-XiaoyiNeural", label: "活力娱记（晓伊）" },
  { id: "en-US-AndrewNeural", label: "English News (Andrew)" },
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
  defaultNarration = "",
  originalDimensions,
  renderLogicalFrame,
}: VideoExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("mp4");
  const [resolution, setResolution] = useState<ResolutionPreset>("1080p");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>("9:16");
  const [fps, setFps] = useState<number>(30);
  const [durationSec, setDurationSec] = useState<number>(5);
  const [customDuration, setCustomDuration] = useState<string>("");
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [quality, setQuality] = useState<QualityLevel>("high");
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);

  // 背景音乐与配音旁白状态
  const [bgmPreset, setBgmPreset] = useState<BgmPresetId>("tech_pulse");
  const [bgmVolume, setBgmVolume] = useState<number>(0.45);
  const [customBgmBuffer, setCustomBgmBuffer] = useState<AudioBuffer | null>(null);
  const [customBgmName, setCustomBgmName] = useState<string>("");

  const [narrationText, setNarrationText] = useState<string>(defaultNarration);
  const [ttsVoice, setTtsVoice] = useState<string>("zh-CN-YunxiNeural");
  const [ttsLoading, setTtsLoading] = useState<boolean>(false);
  const [voiceoverBuffer, setVoiceoverBuffer] = useState<AudioBuffer | null>(null);
  const [voiceoverLabel, setVoiceoverLabel] = useState<string>("");
  const [voiceoverVolume, setVoiceoverVolume] = useState<number>(1.0);
  const [autoDucking, setAutoDucking] = useState<boolean>(true);
  const [audioStatusMsg, setAudioStatusMsg] = useState<string>("");

  const [recordingMic, setRecordingMic] = useState<boolean>(false);
  const [auditioning, setAuditioning] = useState<boolean>(false);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const stopPreviewRef = useRef<(() => void) | null>(null);

  const [caps, setCaps] = useState<BrowserCapabilities | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [result, setResult] = useState<ExportResult | null>(null);
  const [shareNote, setShareNote] = useState<string>("");

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (defaultNarration) setNarrationText(defaultNarration);
  }, [defaultNarration]);

  const targetDims = useMemo(
    () => resolveDimensions(resolution, aspectRatio, originalDimensions, format),
    [resolution, aspectRatio, originalDimensions, format]
  );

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
      setIncludeAudio(true);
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
      stopPreviewRef.current?.();
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  if (!open) return null;

  const effectiveDuration = Math.max(
    1,
    Math.min(180, Number(customDuration) > 0 ? Number(customDuration) : durationSec)
  );

  const audioMix: AudioMixConfig = {
    bgmPreset,
    customBgmBuffer,
    bgmVolume,
    voiceoverBuffer,
    voiceoverVolume,
    autoDucking,
  };

  const config: ExportConfig = {
    format,
    resolution,
    aspectRatio,
    fps,
    durationSec: effectiveDuration,
    playbackSpeed,
    quality,
    includeAudio: format !== "gif" && includeAudio,
    audioMix: format !== "gif" && includeAudio ? audioMix : undefined,
    workName,
    originalDimensions,
  };

  const estimatedMB = estimateFileSizeMB(config);
  const previewFilename = buildExportFilename(workName, resolution, format);
  const fpsOptions = format === "gif" ? [10, 12, 15, 20] : [24, 30, 60];

  const handleUploadBgm = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await decodeAudioBlob(file);
      setCustomBgmBuffer(buf);
      setCustomBgmName(`${file.name} (${buf.duration.toFixed(1)}s)`);
      setBgmPreset("custom");
      setAudioStatusMsg(`已加载本地背景音乐：${file.name}`);
    } catch {
      setAudioStatusMsg("音乐文件解码失败，请上传标准 MP3 / WAV / M4A 文件。");
    }
  };

  const handleUploadVoice = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await decodeAudioBlob(file);
      setVoiceoverBuffer(buf);
      setVoiceoverLabel(`本地配音：${file.name} (${buf.duration.toFixed(1)}s)`);
      setAudioStatusMsg(`已加载配音旁白（${buf.duration.toFixed(1)}s），导出时将自动混音烧录。`);
    } catch {
      setAudioStatusMsg("配音文件解码失败，请上传标准 MP3 / WAV / M4A 文件。");
    }
  };

  const handleSynthesizeAiVoice = async () => {
    if (!narrationText.trim() || ttsLoading) return;
    setTtsLoading(true);
    setAudioStatusMsg("正在调用 edge-tts 神经网络语音合成...");
    try {
      const base = getApiBase();
      const resp = await fetch(`${base}/api/tts/synthesize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: narrationText.trim(), voice: ttsVoice }),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}（纯静态托管无后端时，可使用下方「麦克风录制」或「上传配音」）`);
      }
      const blob = await resp.blob();
      const buf = await decodeAudioBlob(blob);
      setVoiceoverBuffer(buf);
      setVoiceoverLabel(`AI 神经配音 (${buf.duration.toFixed(1)}s)`);
      setAudioStatusMsg(`AI 神经配音合成成功（${buf.duration.toFixed(1)}s），建议将视频时长设为 ${Math.ceil(buf.duration + 1)} 秒以上。`);
    } catch (err) {
      setAudioStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTtsLoading(false);
    }
  };

  const handleToggleMicRecord = async () => {
    if (recordingMic) {
      micRecorderRef.current?.stop();
      setRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          const buf = await decodeAudioBlob(blob);
          setVoiceoverBuffer(buf);
          setVoiceoverLabel(`麦克风真人旁白 (${buf.duration.toFixed(1)}s)`);
          setAudioStatusMsg(`真人旁白录制完成（${buf.duration.toFixed(1)}s），导出 MP4/WebM 时将自动混入！`);
        } catch {
          setAudioStatusMsg("录音解码失败，请重试。");
        }
      };
      rec.start();
      micRecorderRef.current = rec;
      setRecordingMic(true);
      setAudioStatusMsg("正在录制麦克风旁白... 请对着麦克风朗读，完成后点击「停止录制」。");
    } catch {
      setAudioStatusMsg("无法访问麦克风，请检查浏览器录音权限。");
    }
  };

  const handleAuditionMix = async () => {
    if (auditioning) {
      stopPreviewRef.current?.();
      stopPreviewRef.current = null;
      setAuditioning(false);
      return;
    }
    setAuditioning(true);
    try {
      const mixed = await renderMixedAudioBuffer(Math.min(effectiveDuration, 10), audioMix);
      if (!mixed.buffer) {
        setAudioStatusMsg("当前未开启 BGM 也未添加旁白，请先选择一首 BGM 或录制/上传旁白。");
        setAuditioning(false);
        return;
      }
      const stop = playAudioBufferPreview(mixed.buffer);
      stopPreviewRef.current = stop;
      setTimeout(() => {
        setAuditioning(false);
      }, Math.min(effectiveDuration, 10) * 1000);
    } catch {
      setAuditioning(false);
    }
  };

  const handleBrowserSpeechPreview = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(narrationText.slice(0, 300));
    utter.lang = "zh-CN";
    window.speechSynthesis.speak(utter);
    setAudioStatusMsg("正在使用系统朗读试听台词（注：系统朗读仅用于试听节奏，烧录进视频请用 AI 神经配音 / 麦克风录制 / 上传配音）。");
  };

  const renderHighResFrame: FrameRenderer = (ctx, targetW, targetH, animP) => {
    const isWide = targetW > targetH;
    const isSquare = Math.abs(targetW - targetH) < 4;
    const logicalShort = isSquare ? 960 : 720;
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
    stopPreviewRef.current?.();
    setAuditioning(false);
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
                矢量原生高清重渲染 · 支持 MP4 / WebM / GIF · 内置 BGM 与配音混音台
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

          {/* 4. 视频时长 */}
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
                style={{ width: 88, padding: "4px 8px", fontSize: 12 }}
                placeholder="自定义秒"
                value={customDuration}
                onChange={(e) => setCustomDuration(e.target.value)}
              />
            </div>
          </section>

          {/* 5. 背景音乐与配音旁白混音台（GIF 模式自动隐藏） */}
          {format !== "gif" && (
            <section className="exp-audio-box">
              <div className="exp-audio-head">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
                  <Music size={15} />
                  <span>背景音乐（BGM）与配音旁白混音台</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={exporting}
                    onClick={() => void handleAuditionMix()}
                  >
                    {auditioning ? <Square size={11} /> : <Play size={11} />}
                    {auditioning ? "停止试听" : "试听混音"}
                  </button>
                  <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={includeAudio}
                      disabled={exporting}
                      onChange={(e) => setIncludeAudio(e.target.checked)}
                    />
                    启用音频轨
                  </label>
                </div>
              </div>

              {includeAudio && (
                <>
                  {/* BGM 选择 + 音量 */}
                  <div className="exp-pill-row">
                    {BGM_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={exporting}
                        className={`studio-chip ${bgmPreset === p.id ? "active" : ""}`}
                        title={p.desc}
                        onClick={() => setBgmPreset(p.id)}
                      >
                        {p.name}
                      </button>
                    ))}
                    <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                      <Upload size={11} /> 上传本地 BGM
                      <input
                        type="file"
                        accept="audio/*"
                        style={{ display: "none" }}
                        onChange={(e) => void handleUploadBgm(e.target.files?.[0])}
                      />
                    </label>
                  </div>

                  {customBgmName && bgmPreset === "custom" && (
                    <div style={{ fontSize: 11.5, color: "var(--teal)" }}>已选本地音乐：{customBgmName}</div>
                  )}

                  {/* 旁白台词与 3 种真实烧录配音方式 */}
                  <div className="exp-section" style={{ marginTop: 4 }}>
                    <div className="exp-label" style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>配音旁白台词（自动根据画布生成，可微调）</span>
                      {voiceoverLabel && (
                        <span style={{ color: "var(--teal)", fontWeight: 600 }}>
                          ✓ {voiceoverLabel}
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ padding: "0 4px", marginLeft: 4 }}
                            onClick={() => {
                              setVoiceoverBuffer(null);
                              setVoiceoverLabel("");
                            }}
                            title="清除旁白"
                          >
                            ✕
                          </button>
                        </span>
                      )}
                    </div>
                    <textarea
                      className="search-input"
                      rows={2}
                      style={{ resize: "vertical", padding: "7px 10px", fontSize: 12 }}
                      value={narrationText}
                      onChange={(e) => setNarrationText(e.target.value)}
                      placeholder="输入旁白口播台词..."
                    />
                    <div className="exp-pill-row">
                      <select
                        className="select-pill"
                        style={{ padding: "4px 8px", fontSize: 11.5 }}
                        value={ttsVoice}
                        onChange={(e) => setTtsVoice(e.target.value)}
                      >
                        {TTS_VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={ttsLoading || !narrationText.trim()}
                        onClick={() => void handleSynthesizeAiVoice()}
                      >
                        <Volume2 size={12} /> {ttsLoading ? "合成中..." : "AI 神经配音"}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${recordingMic ? "btn-pinned" : ""}`}
                        onClick={() => void handleToggleMicRecord()}
                      >
                        <Mic size={12} /> {recordingMic ? "停止录制" : "麦克风录旁白"}
                      </button>
                      <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                        <Upload size={11} /> 上传配音文件
                        <input
                          type="file"
                          accept="audio/*"
                          style={{ display: "none" }}
                          onChange={(e) => void handleUploadVoice(e.target.files?.[0])}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={handleBrowserSpeechPreview}
                        title="使用系统语音试听台词节奏（仅试听）"
                      >
                        试听台词
                      </button>
                    </div>
                  </div>

                  {/* 音量与智能人声闪避 */}
                  <div className="exp-vol-row">
                    <label className="exp-vol-item">
                      <span>BGM 音量 ({Math.round(bgmVolume * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(bgmVolume * 100)}
                        onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
                      />
                    </label>
                    <label className="exp-vol-item">
                      <span>旁白音量 ({Math.round(voiceoverVolume * 100)}%)</span>
                      <input
                        type="range"
                        min={20}
                        max={150}
                        value={Math.round(voiceoverVolume * 100)}
                        onChange={(e) => setVoiceoverVolume(Number(e.target.value) / 100)}
                      />
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
                      <input
                        type="checkbox"
                        checked={autoDucking}
                        onChange={(e) => setAutoDucking(e.target.checked)}
                      />
                      智能人声闪避 (Auto-Ducking)
                    </label>
                  </div>

                  {audioStatusMsg && (
                    <div style={{ fontSize: 11.5, color: "var(--accent)" }}>{audioStatusMsg}</div>
                  )}
                </>
              )}
            </section>
          )}

          {/* 6. 导出参数摘要 */}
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

          {/* 7. 实时进度与报错重试 */}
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

          {/* 8. 成品回放预览 + 下载 + 移动端原生分享 */}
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
            DAVYLAB 公共媒体导出引擎 · 内置无版权 BGM + 智能人声闪避混音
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
