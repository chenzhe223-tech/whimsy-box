import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import { renderMixedAudioBuffer } from "./audioMixer";
import {
  buildExportFilename,
  computeBitrate,
  resolveDimensions,
} from "./capabilities";
import type {
  ExportConfig,
  ExportProgress,
  ExportResult,
  FrameRenderer,
} from "./types";

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("已取消视频导出", "AbortError");
  }
}

/**
 * 计算某一帧的动画进度（前 76% 按倍速演绎动画，末尾稳态定格展示，便于社交平台阅读）
 */
function computeAnimationProgress(
  frameIdx: number,
  totalFrames: number,
  playbackSpeed: number
): number {
  const norm = totalFrames <= 1 ? 1 : frameIdx / (totalFrames - 1);
  const activeSpan = Math.min(0.92, 0.76 / Math.max(0.5, playbackSpeed));
  return Math.min(1, norm / activeSpan);
}

/**
 * 为 MP4 生成静音 AAC 音轨，确保微信/朋友圈/视频号/抖音与 iOS/Android 相册 100% 兼容
 */
function createSilentAudioBuffer(durationSec: number, sampleRate = 48000): AudioBuffer | null {
  if (typeof OfflineAudioContext === "undefined" && typeof AudioContext === "undefined") {
    return null;
  }
  const length = Math.max(1, Math.ceil(durationSec * sampleRate));
  if (typeof OfflineAudioContext !== "undefined") {
    const ctx = new OfflineAudioContext(2, length, sampleRate);
    return ctx.createBuffer(2, length, sampleRate);
  }
  const ctx = new AudioContext({ sampleRate });
  const buf = ctx.createBuffer(2, length, sampleRate);
  void ctx.close().catch(() => undefined);
  return buf;
}

/**
 * 按目标分辨率进行矢量原生重渲染（严禁低清放大）
 */
function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * 主引擎 1：WebCodecs + Mediabunny 浏览器端逐帧编码封装（MP4 H.264 Fast-Start / WebM VP9）
 */
async function exportWithMediabunny(
  config: ExportConfig,
  width: number,
  height: number,
  renderFrame: FrameRenderer,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const isMp4 = config.format === "mp4";
  const bitrate = computeBitrate(width, height, config.fps, config.quality);
  const videoCodec = isMp4 ? "avc" : "vp9";
  const engineName = isMp4 ? "WebCodecs + Mediabunny (MP4 H.264)" : "WebCodecs + Mediabunny (WebM VP9)";

  const supported = await canEncodeVideo(videoCodec, { width, height, bitrate });
  if (!supported) {
    throw new Error(
      `当前浏览器 WebCodecs 暂不支持 ${width}×${height} ${videoCodec.toUpperCase()} 编码`
    );
  }

  const canvas = createOffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("无法创建离屏 Canvas 2D 上下文");

  const target = new BufferTarget();
  const output = new Output({
    format: isMp4
      ? new Mp4OutputFormat({ fastStart: "in-memory" })
      : new WebMOutputFormat(),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: videoCodec,
    bitrate,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: config.fps });

  let audioSource: AudioBufferSource | null = null;
  let hasAudioTrack = false;
  let hasRealAudio = false;
  let preparedAudioBuffer: AudioBuffer | null = null;

  if (config.includeAudio) {
    if (config.audioMix) {
      const mixed = await renderMixedAudioBuffer(config.durationSec, config.audioMix);
      preparedAudioBuffer = mixed.buffer;
      hasRealAudio = mixed.hasRealAudio;
    }
    const targetAudioCodec = isMp4 ? "aac" : "opus";
    if (isMp4 || hasRealAudio) {
      try {
        const canAudio = await canEncodeAudio(targetAudioCodec);
        if (canAudio) {
          audioSource = new AudioBufferSource({ codec: targetAudioCodec, bitrate: 128_000 });
          output.addAudioTrack(audioSource);
          hasAudioTrack = true;
        }
      } catch {
        audioSource = null;
      }
    }
  }

  await output.start();

  const totalFrames = Math.max(1, Math.round(config.durationSec * config.fps));
  const frameDuration = 1 / config.fps;

  for (let i = 0; i < totalFrames; i++) {
    checkAborted(signal);
    const animP = computeAnimationProgress(i, totalFrames, config.playbackSpeed);
    renderFrame(ctx, width, height, animP);
    await videoSource.add(i * frameDuration, frameDuration, {
      keyFrame: i % (config.fps * 2) === 0,
    });

    if (i % Math.max(1, Math.floor(config.fps / 4)) === 0 || i === totalFrames - 1) {
      onProgress({
        stage: "encoding",
        percent: Math.min(92, Math.round(((i + 1) / totalFrames) * 90)),
        currentFrame: i + 1,
        totalFrames,
        message: `正在按 ${width}×${height} @ ${config.fps}fps 逐帧编码 (${i + 1}/${totalFrames})...`,
        engineUsed: engineName,
      });
      // 让出事件循环以保持页面流畅响应与取消按钮可点
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  videoSource.close();

  if (audioSource && hasAudioTrack) {
    const finalBuf = preparedAudioBuffer || createSilentAudioBuffer(config.durationSec);
    if (finalBuf) {
      await audioSource.add(finalBuf);
    }
    audioSource.close();
  }

  onProgress({
    stage: "muxing",
    percent: 95,
    currentFrame: totalFrames,
    totalFrames,
    message: isMp4 ? "正在执行 MP4 Fast-Start 封装..." : "正在封装 WebM 容器...",
    engineUsed: engineName,
  });

  await output.finalize();
  checkAborted(signal);

  const buffer = target.buffer;
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("编码输出缓冲区为空");
  }

  const mime = isMp4 ? "video/mp4" : "video/webm";
  const blob = new Blob([buffer], { type: mime });
  const filename = buildExportFilename(config.workName, config.resolution, config.format);

  return {
    blob,
    url: URL.createObjectURL(blob),
    filename,
    format: config.format,
    width,
    height,
    fps: config.fps,
    durationSec: config.durationSec,
    sizeBytes: blob.size,
    engineUsed: engineName,
    codecSummary: isMp4
      ? `H.264 (AVC) · YUV420P · Fast-Start${hasAudioTrack ? (hasRealAudio ? " · AAC(含配乐/旁白)" : " · AAC") : ""}`
      : `VP9 · WebM${hasAudioTrack && hasRealAudio ? " · Opus(含配乐/旁白)" : ""}`,
    hasRealAudio,
  };
}

/**
 * 兼容引擎 2：MediaRecorder WebM（浏览器不支持 WebCodecs VP9 时的稳健回退）
 */
async function exportWebmWithMediaRecorder(
  config: ExportConfig,
  width: number,
  height: number,
  renderFrame: FrameRenderer,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const canvas = createOffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("无法创建离屏 Canvas");

  const stream = canvas.captureStream(config.fps);
  const mimeCandidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
  const bitrate = computeBitrate(width, height, config.fps, config.quality);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = (e) => reject(e);
  });

  recorder.start();
  const totalFrames = Math.max(1, Math.round(config.durationSec * config.fps));
  const durationMs = config.durationSec * 1000;
  const startTs = performance.now();

  await new Promise<void>((resolve, reject) => {
    const step = (now: number) => {
      if (signal?.aborted) {
        recorder.stop();
        reject(new DOMException("已取消视频导出", "AbortError"));
        return;
      }
      const elapsed = now - startTs;
      const norm = Math.min(1, elapsed / durationMs);
      const frameIdx = Math.min(totalFrames - 1, Math.floor(norm * totalFrames));
      const animP = computeAnimationProgress(frameIdx, totalFrames, config.playbackSpeed);
      renderFrame(ctx, width, height, animP);
      onProgress({
        stage: "encoding",
        percent: Math.min(95, Math.round(norm * 94)),
        currentFrame: frameIdx + 1,
        totalFrames,
        message: `MediaRecorder 实时录制 WebM (${Math.round(norm * 100)}%)...`,
        engineUsed: "MediaRecorder WebM",
      });
      if (elapsed < durationMs) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  const blob = await donePromise;
  const filename = buildExportFilename(config.workName, config.resolution, "webm");

  return {
    blob,
    url: URL.createObjectURL(blob),
    filename,
    format: "webm",
    width,
    height,
    fps: config.fps,
    durationSec: config.durationSec,
    sizeBytes: blob.size,
    engineUsed: "MediaRecorder WebM",
    codecSummary: mimeType,
    hasRealAudio: false,
  };
}

/**
 * 兼容引擎 3：按需懒加载 FFmpeg.wasm 将 WebM 转码为真实 H.264 YUV420P Fast-Start MP4
 */
async function transcodeWebmToMp4ViaFfmpeg(
  webmBlob: Blob,
  config: ExportConfig,
  width: number,
  height: number,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  checkAborted(signal);
  onProgress({
    stage: "fallback",
    percent: 65,
    currentFrame: 0,
    totalFrames: 1,
    message: "当前设备不支持 WebCodecs H.264，正在按需加载 FFmpeg.wasm 兼容引擎...",
    engineUsed: "FFmpeg.wasm (H.264 Fallback)",
  });

  const [{ FFmpeg }, { fetchFile }] = await Promise.all([
    import("@ffmpeg/ffmpeg"),
    import("@ffmpeg/util"),
  ]);

  const ffmpeg = new FFmpeg();
  ffmpeg.on("progress", ({ progress }) => {
    onProgress({
      stage: "muxing",
      percent: Math.min(98, 70 + Math.round(progress * 28)),
      currentFrame: 1,
      totalFrames: 1,
      message: `FFmpeg.wasm 正在封装 H.264 YUV420P Fast-Start MP4 (${Math.round(progress * 100)}%)...`,
      engineUsed: "FFmpeg.wasm (H.264 Fallback)",
    });
  });

  await ffmpeg.load();
  checkAborted(signal);

  await ffmpeg.writeFile("input.webm", await fetchFile(webmBlob));
  const crf = config.quality === "ultra" ? "18" : config.quality === "high" ? "21" : "25";
  await ffmpeg.exec([
    "-i",
    "input.webm",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    crf,
    "-r",
    String(config.fps),
    "-movflags",
    "+faststart",
    "output.mp4",
  ]);
  checkAborted(signal);

  const data = (await ffmpeg.readFile("output.mp4")) as Uint8Array;
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const blob = new Blob([copy.buffer], { type: "video/mp4" });
  const filename = buildExportFilename(config.workName, config.resolution, "mp4");

  return {
    blob,
    url: URL.createObjectURL(blob),
    filename,
    format: "mp4",
    width,
    height,
    fps: config.fps,
    durationSec: config.durationSec,
    sizeBytes: blob.size,
    engineUsed: "FFmpeg.wasm (H.264 Fallback)",
    codecSummary: "H.264 (libx264) · YUV420P · Fast-Start",
    hasRealAudio: false,
  };
}

/**
 * 主引擎 4：Web Worker + gifenc 调色板优化循环 GIF 编码
 */
async function exportGifWithWorker(
  config: ExportConfig,
  width: number,
  height: number,
  renderFrame: FrameRenderer,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const canvas = createOffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("无法创建 GIF 离屏 Canvas");

  const worker = new Worker(new URL("./gifEncoder.worker.ts", import.meta.url), {
    type: "module",
  });

  const totalFrames = Math.max(2, Math.round(config.durationSec * config.fps));
  const delayMs = Math.max(20, Math.round(1000 / config.fps));
  const maxColors = config.quality === "ultra" ? 256 : config.quality === "high" ? 192 : 128;

  const waitForMsg = (expectedType: string): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const onMsg = (ev: MessageEvent<Record<string, unknown>>) => {
        if (ev.data.type === "error") {
          worker.removeEventListener("message", onMsg);
          reject(new Error(String(ev.data.message || "GIF Worker 编码失败")));
          return;
        }
        if (ev.data.type === expectedType) {
          worker.removeEventListener("message", onMsg);
          resolve(ev.data);
        }
      };
      worker.addEventListener("message", onMsg);
    });

  try {
    const readyPromise = waitForMsg("ready");
    worker.postMessage({ type: "init", width, height, delayMs, maxColors });
    await readyPromise;

    for (let i = 0; i < totalFrames; i++) {
      checkAborted(signal);
      const animP = computeAnimationProgress(i, totalFrames, config.playbackSpeed);
      renderFrame(ctx, width, height, animP);
      const imgData = ctx.getImageData(0, 0, width, height);
      const frameDone = waitForMsg("frame_done");
      worker.postMessage({ type: "frame", rgbaBuffer: imgData.data.buffer }, [imgData.data.buffer]);
      await frameDone;

      onProgress({
        stage: "encoding",
        percent: Math.min(94, Math.round(((i + 1) / totalFrames) * 92)),
        currentFrame: i + 1,
        totalFrames,
        message: `Web Worker 正在量化调色板并编码 GIF (${i + 1}/${totalFrames})...`,
        engineUsed: "Web Worker + gifenc",
      });
    }

    const donePromise = waitForMsg("done");
    worker.postMessage({ type: "finish" });
    const doneData = await donePromise;
    const gifBuffer = doneData.gifBuffer as ArrayBuffer;
    const blob = new Blob([gifBuffer], { type: "image/gif" });
    const filename = buildExportFilename(config.workName, config.resolution, "gif");

    return {
      blob,
      url: URL.createObjectURL(blob),
      filename,
      format: "gif",
      width,
      height,
      fps: config.fps,
      durationSec: config.durationSec,
      sizeBytes: blob.size,
      engineUsed: "Web Worker + gifenc",
      codecSummary: `GIF89a · ${maxColors}色优化调色板 · 无限循环`,
      hasRealAudio: false,
    };
  } finally {
    worker.terminate();
  }
}

export class DavyLabMediaExporter {
  static async export(
    config: ExportConfig,
    renderFrame: FrameRenderer,
    onProgress: (p: ExportProgress) => void,
    signal?: AbortSignal
  ): Promise<ExportResult> {
    const { width, height } = resolveDimensions(
      config.resolution,
      config.aspectRatio,
      config.originalDimensions,
      config.format
    );

    onProgress({
      stage: "preparing",
      percent: 2,
      currentFrame: 0,
      totalFrames: Math.round(config.durationSec * config.fps),
      message: `正在初始化 ${width}×${height} ${config.format.toUpperCase()} 高清渲染画布...`,
      engineUsed: "DAVYLAB Media Exporter",
    });

    let result: ExportResult;
    if (config.format === "gif") {
      result = await exportGifWithWorker(config, width, height, renderFrame, onProgress, signal);
    } else if (config.format === "mp4") {
      try {
        result = await exportWithMediabunny(config, width, height, renderFrame, onProgress, signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        // 严禁静默降低画质：保持用户目标分辨率，自动回退至 FFmpeg.wasm 完成真实 H.264 封装
        const tempWebm = await exportWebmWithMediaRecorder(
          { ...config, format: "webm" },
          width,
          height,
          renderFrame,
          (p) => onProgress({ ...p, percent: Math.round(p.percent * 0.6) }),
          signal
        );
        URL.revokeObjectURL(tempWebm.url);
        result = await transcodeWebmToMp4ViaFfmpeg(
          tempWebm.blob,
          config,
          width,
          height,
          onProgress,
          signal
        );
      }
    } else {
      try {
        result = await exportWithMediabunny(config, width, height, renderFrame, onProgress, signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        result = await exportWebmWithMediaRecorder(config, width, height, renderFrame, onProgress, signal);
      }
    }

    onProgress({
      stage: "done",
      percent: 100,
      currentFrame: Math.round(config.durationSec * config.fps),
      totalFrames: Math.round(config.durationSec * config.fps),
      message: `导出完成：${result.filename}`,
      engineUsed: result.engineUsed,
    });
    return result;
  }

  static download(result: ExportResult): void {
    const a = document.createElement("a");
    a.href = result.url;
    a.download = result.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  static async shareNativeOrDownload(result: ExportResult): Promise<"shared" | "downloaded"> {
    try {
      const file = new File([result.blob], result.filename, { type: result.blob.type });
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: result.filename,
          text: "由 DAVYLAB · MERIDIAN 子午线情报雷达生成",
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "shared";
      }
    }
    this.download(result);
    return "downloaded";
  }
}
