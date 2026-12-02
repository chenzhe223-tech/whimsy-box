import { canEncodeAudio, canEncodeVideo } from "mediabunny";
import type {
  AspectRatioOption,
  BrowserCapabilities,
  ExportConfig,
  ExportFormat,
  QualityLevel,
  ResolutionPreset,
} from "./types";

const SHORT_EDGE_MAP: Record<ResolutionPreset, number> = {
  "720p": 720,
  "1080p": 1080,
  "2k": 1440,
  "4k": 2160,
};

function makeEven(n: number): number {
  const rounded = Math.max(16, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * 按目标画质与画幅计算精确偶数像素分辨率（符合 H.264 YUV420P 规范，严禁拉伸变形）
 */
export function resolveDimensions(
  resolution: ResolutionPreset,
  aspectRatio: AspectRatioOption,
  originalDimensions: { width: number; height: number },
  format: ExportFormat = "mp4"
): { width: number; height: number } {
  const shortEdge = SHORT_EDGE_MAP[resolution] || 1080;
  let ratioW = 9;
  let ratioH = 16;

  if (aspectRatio === "9:16") {
    ratioW = 9;
    ratioH = 16;
  } else if (aspectRatio === "3:4") {
    ratioW = 3;
    ratioH = 4;
  } else if (aspectRatio === "16:9") {
    ratioW = 16;
    ratioH = 9;
  } else if (aspectRatio === "1:1") {
    ratioW = 1;
    ratioH = 1;
  } else {
    ratioW = Math.max(1, originalDimensions.width);
    ratioH = Math.max(1, originalDimensions.height);
  }

  let width: number;
  let height: number;
  if (ratioW <= ratioH) {
    width = shortEdge;
    height = (shortEdge * ratioH) / ratioW;
  } else {
    height = shortEdge;
    width = (shortEdge * ratioW) / ratioH;
  }

  // GIF 体积优化：保持精确比例，防止 4K GIF 导致浏览器内存溢出，但仍按分辨率分级
  if (format === "gif") {
    const maxGifEdge =
      resolution === "4k" ? 960 : resolution === "2k" ? 800 : resolution === "1080p" ? 640 : 480;
    const longest = Math.max(width, height);
    if (longest > maxGifEdge) {
      const scale = maxGifEdge / longest;
      width *= scale;
      height *= scale;
    }
  }

  return { width: makeEven(width), height: makeEven(height) };
}

export function computeBitrate(
  width: number,
  height: number,
  fps: number,
  quality: QualityLevel
): number {
  const pixels = width * height;
  const baseBpp = quality === "ultra" ? 0.22 : quality === "high" ? 0.14 : 0.085;
  const raw = pixels * Math.min(fps, 60) * baseBpp;
  return Math.round(Math.max(1_800_000, Math.min(48_000_000, raw)));
}

export function estimateFileSizeMB(config: ExportConfig): number {
  const { width, height } = resolveDimensions(
    config.resolution,
    config.aspectRatio,
    config.originalDimensions,
    config.format
  );
  if (config.format === "gif") {
    const frames = Math.max(1, Math.round(config.durationSec * config.fps));
    const factor = config.quality === "ultra" ? 0.34 : config.quality === "high" ? 0.24 : 0.16;
    const bytes = width * height * factor * frames * 0.42;
    return Math.max(0.2, Number((bytes / (1024 * 1024)).toFixed(2)));
  }
  const bitrate = computeBitrate(width, height, config.fps, config.quality);
  const audioBits = config.format === "mp4" && config.includeAudio ? 128_000 : 0;
  const totalBytes = ((bitrate + audioBits) / 8) * config.durationSec;
  return Math.max(0.1, Number((totalBytes / (1024 * 1024)).toFixed(2)));
}

export function buildExportFilename(
  workName: string,
  resolution: ResolutionPreset,
  format: ExportFormat
): string {
  const safeName =
    workName
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 28) || "MERIDIAN_动态海报";
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}`;
  return `DAVYLAB_${safeName}_${resolution.toUpperCase()}_${dateStr}.${format}`;
}

export async function detectBrowserCapabilities(
  testWidth = 1080,
  testHeight = 1920
): Promise<BrowserCapabilities> {
  const webCodecs = typeof VideoEncoder !== "undefined";
  let mp4H264 = false;
  let aacAudio = false;
  let webmVp9 = false;

  if (webCodecs) {
    try {
      mp4H264 = await canEncodeVideo("avc", {
        width: testWidth,
        height: testHeight,
        bitrate: 6_000_000,
      });
    } catch {
      mp4H264 = false;
    }
    try {
      aacAudio = await canEncodeAudio("aac");
    } catch {
      aacAudio = false;
    }
    try {
      webmVp9 = await canEncodeVideo("vp9", {
        width: testWidth,
        height: testHeight,
        bitrate: 6_000_000,
      });
    } catch {
      webmVp9 = false;
    }
  }

  const mediaRecorderWebm =
    typeof MediaRecorder !== "undefined" &&
    (MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ||
      MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ||
      MediaRecorder.isTypeSupported("video/webm"));

  const webShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function";

  return {
    webCodecs,
    mp4H264,
    aacAudio,
    webmVp9,
    mediaRecorderWebm,
    webShareFiles,
  };
}
