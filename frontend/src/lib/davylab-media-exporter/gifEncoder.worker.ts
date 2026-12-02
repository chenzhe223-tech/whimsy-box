import { GIFEncoder, applyPalette, quantize, type GifEncoderInstance } from "gifenc";

interface InitMsg {
  type: "init";
  width: number;
  height: number;
  delayMs: number;
  maxColors: number;
}

interface FrameMsg {
  type: "frame";
  rgbaBuffer: ArrayBuffer;
}

interface FinishMsg {
  type: "finish";
}

type WorkerInMsg = InitMsg | FrameMsg | FinishMsg;

let encoder: GifEncoderInstance | null = null;
let width = 0;
let height = 0;
let delayMs = 80;
let maxColors = 128;
let frameIndex = 0;

self.onmessage = (event: MessageEvent<WorkerInMsg>) => {
  const msg = event.data;
  try {
    if (msg.type === "init") {
      encoder = GIFEncoder();
      width = msg.width;
      height = msg.height;
      delayMs = msg.delayMs;
      maxColors = msg.maxColors;
      frameIndex = 0;
      self.postMessage({ type: "ready" });
      return;
    }

    if (msg.type === "frame" && encoder) {
      const rgba = new Uint8ClampedArray(msg.rgbaBuffer);
      const palette = quantize(rgba, maxColors, { format: "rgb565" });
      const index = applyPalette(rgba, palette, "rgb565");
      encoder.writeFrame(index, width, height, {
        palette,
        delay: delayMs,
        repeat: 0, // 无限循环播放
        first: frameIndex === 0,
      });
      frameIndex += 1;
      self.postMessage({ type: "frame_done", frameIndex });
      return;
    }

    if (msg.type === "finish" && encoder) {
      encoder.finish();
      const bytes = encoder.bytes();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      self.postMessage({ type: "done", gifBuffer: copy.buffer }, [copy.buffer] as unknown as StructuredSerializeOptions);
      encoder = null;
    }
  } catch (err) {
    self.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
