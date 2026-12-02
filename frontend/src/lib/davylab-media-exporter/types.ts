export type ExportFormat = "mp4" | "webm" | "gif";
export type ResolutionPreset = "720p" | "1080p" | "2k" | "4k";
export type AspectRatioOption = "9:16" | "3:4" | "16:9" | "1:1" | "original";
export type QualityLevel = "standard" | "high" | "ultra";
export type PlaybackSpeed = 0.5 | 1 | 1.5 | 2;

export type BgmPresetId =
  | "none"
  | "tech_pulse"
  | "editorial_piano"
  | "star_groove"
  | "ambient_horizon"
  | "custom";

export interface AudioMixConfig {
  bgmPreset: BgmPresetId;
  customBgmBuffer?: AudioBuffer | null;
  bgmVolume: number; // 0..1
  voiceoverBuffer?: AudioBuffer | null;
  voiceoverVolume: number; // 0..1
  autoDucking: boolean;
}

export interface ExportConfig {
  format: ExportFormat;
  resolution: ResolutionPreset;
  aspectRatio: AspectRatioOption;
  fps: number;
  durationSec: number;
  playbackSpeed: PlaybackSpeed;
  quality: QualityLevel;
  includeAudio: boolean;
  audioMix?: AudioMixConfig;
  workName: string;
  originalDimensions: { width: number; height: number };
}

export type ExportStage =
  | "preparing"
  | "rendering"
  | "encoding"
  | "muxing"
  | "fallback"
  | "done";

export interface ExportProgress {
  stage: ExportStage;
  percent: number;
  currentFrame: number;
  totalFrames: number;
  message: string;
  engineUsed: string;
}

export interface ExportResult {
  blob: Blob;
  url: string;
  filename: string;
  format: ExportFormat;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  sizeBytes: number;
  engineUsed: string;
  codecSummary: string;
  hasRealAudio: boolean;
}

export interface BrowserCapabilities {
  webCodecs: boolean;
  mp4H264: boolean;
  aacAudio: boolean;
  webmVp9: boolean;
  mediaRecorderWebm: boolean;
  webShareFiles: boolean;
}

export type FrameRenderer = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number
) => void;
