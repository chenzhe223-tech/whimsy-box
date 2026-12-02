import type { AudioMixConfig, BgmPresetId } from "./types";

export const BGM_PRESETS: Array<{ id: BgmPresetId; name: string; desc: string }> = [
  { id: "none", name: "无背景音乐", desc: "纯画面或仅保留旁白配音" },
  { id: "tech_pulse", name: "科技脉冲", desc: "极客合成器琶音 + 轻快脉冲，适配 AI/具身智能" },
  { id: "editorial_piano", name: "杂志钢琴", desc: "温暖电钢和弦分解，适配财经深度/纸艺路书地图" },
  { id: "star_groove", name: "星光律动", desc: "明亮轻快节奏律动，适配娱乐八卦明星动态" },
  { id: "ambient_horizon", name: "深空氛围", desc: "电影感空灵铺底，适配宏观趋势与夜曲极客风" },
  { id: "custom", name: "上传本地音乐", desc: "支持 MP3 / WAV / M4A，自动循环与淡入淡出" },
];

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuf = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/**
 * 程序化生成无版权高品质立体声 BGM（纯 OfflineAudioContext 合成，零外部依赖）
 */
function scheduleProceduralBgm(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  preset: Exclude<BgmPresetId, "none" | "custom">,
  durationSec: number
): void {
  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = "lowpass";
  masterFilter.frequency.value = preset === "ambient_horizon" ? 1600 : 4200;
  masterFilter.connect(dest);

  const playTone = (
    freq: number,
    start: number,
    len: number,
    type: OscillatorType,
    vol: number,
    detune = 0
  ) => {
    if (start >= durationSec) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (detune) osc.detune.setValueAtTime(detune, start);

    const end = Math.min(durationSec, start + len);
    const attack = Math.min(0.03, len * 0.25);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, Math.max(start + attack + 0.02, end));

    osc.connect(gain);
    gain.connect(masterFilter);
    osc.start(start);
    osc.stop(end + 0.02);
  };

  if (preset === "tech_pulse") {
    // 116 BPM 科技脉冲琶音 + Sub Bass
    const step = 60 / 116 / 2; // 8th note
    const notes = [261.63, 329.63, 392.0, 493.88, 523.25, 392.0, 329.63, 293.66];
    const bass = [130.81, 130.81, 110.0, 110.0, 87.31, 87.31, 98.0, 98.0];
    for (let i = 0; i * step < durationSec; i++) {
      const t = i * step;
      playTone(notes[i % notes.length], t, step * 0.85, "triangle", 0.16);
      if (i % 4 === 0) {
        playTone(bass[Math.floor(i / 4) % bass.length], t, step * 3.6, "sine", 0.24);
      }
      if (i % 2 === 1) {
        playTone(1760, t, 0.04, "sine", 0.035);
      }
    }
  } else if (preset === "editorial_piano") {
    // 温暖电钢和弦分解（Cmaj9 - Am9 - Fmaj9 - G6）
    const chords = [
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [220.0, 261.63, 329.63, 392.0, 493.88],
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66, 329.63, 392.0],
    ];
    const bar = 2.0;
    for (let b = 0; b * bar < durationSec; b++) {
      const chord = chords[b % chords.length];
      chord.forEach((f, idx) => {
        playTone(f, b * bar + idx * 0.14, bar * 0.92, "sine", 0.11);
        playTone(f * 2, b * bar + idx * 0.14, bar * 0.4, "triangle", 0.025);
      });
    }
  } else if (preset === "star_groove") {
    // 122 BPM 轻快律动（娱乐八卦明星动态）
    const beat = 60 / 122;
    const melody = [392.0, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 493.88];
    for (let i = 0; i * (beat / 2) < durationSec; i++) {
      const t = i * (beat / 2);
      if (i % 2 === 0) {
        playTone(130.81, t, 0.14, "sine", 0.26); // 轻快底鼓感
      }
      if (i % 4 === 2) {
        playTone(329.63, t, 0.22, "triangle", 0.12);
        playTone(493.88, t, 0.22, "triangle", 0.1);
      }
      playTone(melody[i % melody.length], t, beat * 0.42, "triangle", 0.11);
    }
  } else {
    // ambient_horizon: 电影感空灵铺底
    const pads = [
      [130.81, 196.0, 246.94, 329.63],
      [110.0, 164.81, 220.0, 293.66],
    ];
    const seg = 3.2;
    for (let s = 0; s * seg < durationSec; s++) {
      const chord = pads[s % pads.length];
      chord.forEach((f) => {
        playTone(f, s * seg, seg * 1.05, "sine", 0.12, -5);
        playTone(f, s * seg, seg * 1.05, "triangle", 0.06, 6);
      });
    }
  }
}

/**
 * 广播级离线混音器：融合 BGM 轨 + 旁白配音轨 + 智能人声闪避 (Auto-Ducking) + 淡入淡出
 */
export async function renderMixedAudioBuffer(
  durationSec: number,
  mix: AudioMixConfig,
  sampleRate = 48000
): Promise<{ buffer: AudioBuffer | null; hasRealAudio: boolean }> {
  const hasBgm =
    (mix.bgmPreset !== "none" && mix.bgmPreset !== "custom") ||
    (mix.bgmPreset === "custom" && Boolean(mix.customBgmBuffer));
  const hasVoice = Boolean(mix.voiceoverBuffer);

  if (!hasBgm && !hasVoice) {
    return { buffer: null, hasRealAudio: false };
  }

  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const masterGain = offline.createGain();
  // 片头 0.35s 淡入 + 片尾 0.9s 淡出，杜绝爆音截断
  const fadeIn = Math.min(0.35, durationSec * 0.15);
  const fadeOutStart = Math.max(fadeIn, durationSec - Math.min(0.9, durationSec * 0.22));
  masterGain.gain.setValueAtTime(0.0001, 0);
  masterGain.gain.linearRampToValueAtTime(1.0, fadeIn);
  masterGain.gain.setValueAtTime(1.0, fadeOutStart);
  masterGain.gain.linearRampToValueAtTime(0.0001, durationSec);
  masterGain.connect(offline.destination);

  // 1. BGM 轨（支持智能人声闪避）
  if (hasBgm) {
    const bgmGain = offline.createGain();
    const baseVol = Math.max(0.01, Math.min(1, mix.bgmVolume));
    bgmGain.gain.setValueAtTime(baseVol, 0);

    if (hasVoice && mix.autoDucking && mix.voiceoverBuffer) {
      const duckVol = Math.max(0.04, baseVol * 0.24);
      const voiceStart = 0.25;
      const voiceEnd = Math.min(durationSec, voiceStart + mix.voiceoverBuffer.duration);
      bgmGain.gain.setValueAtTime(baseVol, 0);
      bgmGain.gain.linearRampToValueAtTime(duckVol, Math.min(durationSec, voiceStart + 0.18));
      bgmGain.gain.setValueAtTime(duckVol, Math.max(voiceStart + 0.2, voiceEnd - 0.15));
      if (voiceEnd < durationSec - 0.2) {
        bgmGain.gain.linearRampToValueAtTime(baseVol, Math.min(durationSec, voiceEnd + 0.35));
      }
    }
    bgmGain.connect(masterGain);

    if (mix.bgmPreset === "custom" && mix.customBgmBuffer) {
      const src = offline.createBufferSource();
      src.buffer = mix.customBgmBuffer;
      src.loop = true;
      src.connect(bgmGain);
      src.start(0);
      src.stop(durationSec);
    } else if (mix.bgmPreset !== "none" && mix.bgmPreset !== "custom") {
      scheduleProceduralBgm(offline, bgmGain, mix.bgmPreset, durationSec);
    }
  }

  // 2. 旁白配音轨
  if (hasVoice && mix.voiceoverBuffer) {
    const voiceGain = offline.createGain();
    voiceGain.gain.setValueAtTime(Math.max(0.1, Math.min(1.5, mix.voiceoverVolume)), 0);
    voiceGain.connect(masterGain);

    const vSrc = offline.createBufferSource();
    vSrc.buffer = mix.voiceoverBuffer;
    vSrc.connect(voiceGain);
    vSrc.start(0.25);
    vSrc.stop(Math.min(durationSec, 0.25 + mix.voiceoverBuffer.duration));
  }

  const rendered = await offline.startRendering();
  return { buffer: rendered, hasRealAudio: true };
}

export function playAudioBufferPreview(buffer: AudioBuffer): () => void {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0);
  return () => {
    try {
      src.stop();
    } catch {
      // ignore
    }
    void ctx.close().catch(() => undefined);
  };
}
