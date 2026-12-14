import type { TopicBrief } from "../types/api";
import type { ViralGoalId } from "./viralEngine";

export const DEFAULT_FRAMEONE_URL = "http://127.0.0.1:8787";
const FRAMEONE_URL_STORAGE_KEY = "meridian_frameone_url_v1";

export interface FrameOneVisualStyle {
  id: string;
  name: string;
  tag: string;
  desc: string;
  kicker_prefix?: string;
  flow_style_suffix: string;
  palette?: {
    bg?: number[];
    surface?: number[];
    border?: number[];
    text?: number[];
    muted?: number[];
    accent?: number[];
  };
}

export interface FrameOneCharacter {
  id: string;
  name: string;
  source: "archive" | "registry" | "preset" | "custom";
  visual_anchor: string;
  gender?: string;
  age?: number | string;
  height_cm?: number | string;
  body_type?: string;
  face_shape?: string;
  hair?: string;
  outfit?: string;
  voice?: string;
  avatar_url?: string;
  locked?: boolean;
  notes?: string;
}

export interface FrameOneConnectionState {
  connected: boolean;
  baseUrl: string;
  styles: FrameOneVisualStyle[];
  characters: FrameOneCharacter[];
  error?: string;
  checkedAt?: string;
}

export interface FrameOneBridgeShotInput {
  shot_id?: string;
  duration_sec: number;
  beat: string;
  camera_en: string;
  visual_en: string;
  narration: string;
  dialogue?: Array<{ speaker: string; text: string; tone?: string }>;
  on_screen_text?: string;
}

export interface FrameOneImportPayload {
  title: string;
  series: string;
  visual_style: string;
  duration_tier: string;
  audio_mode: "flow_native" | "gemini_tts";
  dialogue_mode: boolean;
  cinema_flow_enabled: boolean;
  character_anchor: string;
  character_ids: string[];
  cast_profiles: Array<Record<string, unknown>>;
  viral_priority: ViralGoalId[];
  confirmed_facts: string[];
  core_essence: string;
  viral_angle: string;
  source_label: string;
  shots: FrameOneBridgeShotInput[];
}

export interface FrameOneImportResult {
  ok: boolean;
  task_id?: string;
  file_path?: string;
  open_url?: string;
  message?: string;
  error?: string;
}

/** 离线兜底视觉皮肤（与 FrameOne style_presets.py 保持 1:1 ID 与风格后缀对齐） */
export const FALLBACK_FRAMEONE_STYLES: FrameOneVisualStyle[] = [
  {
    id: "human_cinema",
    name: "电影人物口播风 (A24 / 35mm)",
    tag: "人物故事 / 对镜讲述",
    desc: "35mm 胶片质感 + 暖金影调，人物自然对镜讲述",
    kicker_prefix: "PORTRAIT ARCHIVE",
    flow_style_suffix:
      "A24 biographical film cinematography, shot on 35mm Kodak Portra 400 film, shallow depth of field, warm cinematic key light, natural facial expressions and subtle hand gestures",
  },
  {
    id: "meridian_pulse",
    name: "子午线热点快报风 (MERIDIAN)",
    tag: "热点快反 / 演播室",
    desc: "暗夜红黑情报演播室 + 现代新闻纪录片节奏",
    kicker_prefix: "MERIDIAN RADAR PULSE",
    flow_style_suffix:
      "high-impact modern news documentary cinematography, sleek dark studio lighting, crisp telephoto lens, energetic presenter storytelling",
  },
  {
    id: "knowa_science",
    name: "科学杂志风 (KNOWA)",
    tag: "硬核科普 / 纪录片",
    desc: "深海蓝科学质感 + Nature 纪录片级镜头语言",
    kicker_prefix: "KNOWA SCIENCE BRIEF",
    flow_style_suffix:
      "high-end scientific documentary cinematography, crisp macro and medium portrait lenses, deep navy ambient studio lighting, clean editorial realism",
  },
  {
    id: "ue5_cyber_3d",
    name: "UE5 未来科幻 3D 风",
    tag: "AI / 具身智能 / 未来",
    desc: "Unreal Engine 5 科幻质感 + 冰蓝科技光效",
    kicker_prefix: "FUTURE LAB · UE5 3D",
    flow_style_suffix:
      "Unreal Engine 5 photorealistic 3D render, Octane lighting, sleek titanium and glass laboratory, cyan rim light, futuristic sci-fi documentary cinematography",
  },
  {
    id: "pixar_3d",
    name: "3D 动画电影风 (Pixar / Blender)",
    tag: "3D 人物 / 奇观讲述",
    desc: "电影级 3D 渲染角色对镜讲述 + 暖琥珀光影",
    kicker_prefix: "DAVYLAB 3D CINEMA",
    flow_style_suffix:
      "Pixar and Blender Cycles 3D animated feature film style, expressive 3D character acting, subsurface scattering, volumetric cinema lighting, rich tactile materials",
  },
  {
    id: "ink_guofeng",
    name: "新中式东方美学风",
    tag: "人文 / 历史 / 漫读",
    desc: "宣纸温润质感 + 东方书房意境慢镜",
    kicker_prefix: "东方纪事 · 漫读",
    flow_style_suffix:
      "modern Chinese ink-wash cinematic aesthetic, refined silk and wood study room, soft diffused golden hour light, poetic slow camera motion",
  },
  {
    id: "ink_donghua",
    name: "东方水墨国漫风",
    tag: "国漫 / 武侠 / 玄幻",
    desc: "泼墨云海 + 鎏金点缀，高燃国漫电影感",
    kicker_prefix: "东方国漫 · 水墨",
    flow_style_suffix:
      "high-budget Eastern Chinese ink-wash donghua animation film, dramatic swirling black ink clouds and gold leaf accents, flowing teal and white robes, cinematic 2D/3D hybrid guoman framing",
  },
  {
    id: "urban_anime",
    name: "都市轻动画风",
    tag: "都市生活 / 治愈",
    desc: "清爽日系都市赛璐璐 + 落日金光",
    kicker_prefix: "CITY POP · ANIME",
    flow_style_suffix:
      "modern urban light anime 2D animation, clean cel-shaded linework, sunlit city balcony and skyline at golden hour, fresh pastel city-pop palette, cozy slice-of-life cinematography",
  },
  {
    id: "chibi_comic",
    name: "Q版漫画风 (Chibi)",
    tag: "萌系 / 轻松吐槽",
    desc: "大头萌系 Q 版角色 + 轻快漫画线条",
    kicker_prefix: "CHIBI COMIC · Q",
    flow_style_suffix:
      "cute Q-version chibi 2D comic animation, adorable big-headed expressive character, bold clean ink outlines, vibrant flat cel shading, playful floating comic sparkles",
  },
  {
    id: "romantic_aesthetic",
    name: "唯美爱情风",
    tag: "情感 / 治愈 / 浪漫",
    desc: "粉紫霞光 + 柔焦光晕，唯美电影氛围",
    kicker_prefix: "ROMANCE · AESTHETIC",
    flow_style_suffix:
      "dreamy romantic aesthetic anime cinema, glowing pink-violet sunset clouds, drifting cherry blossom petals, sparkling water reflections, soft lens flare",
  },
  {
    id: "lego_brick",
    name: "乐高积木定格风 (LEGO)",
    tag: "定格动画 / 创意",
    desc: "微缩塑料积木世界 + 浅景深定格动画",
    kicker_prefix: "BRICK STUDIO · LEGO",
    flow_style_suffix:
      "LEGO brick stop-motion cinema cinematography, glossy ABS interlocking plastic bricks and cute minifigures, macro shallow depth of field, warm studio key light",
  },
  {
    id: "minecraft_voxel",
    name: "我的世界方块风 (Minecraft)",
    tag: "沙盒 / 趣味科普",
    desc: "体素方块世界 + 阳光光追质感",
    kicker_prefix: "VOXEL WORLD · MC",
    flow_style_suffix:
      "Minecraft voxel block 3D sandbox cinematography, cubic terrain and charming blocky characters, ray-traced warm shader lighting, playful vibrant colors",
  },
];

/** 内置固定角色定妆卡（未启动本机 FrameOne 时也可保持单视频内全镜同一人物） */
export const BUILTIN_CHARACTER_PRESETS: FrameOneCharacter[] = [
  {
    id: "preset_davy_host",
    name: "Davy（理性深度主理人）",
    source: "preset",
    gender: "男",
    age: 32,
    hair: "neat short black side-parted hair",
    face_shape: "clean jawline, thin round metallic glasses, calm sharp eyes",
    outfit: "tailored dark navy Mandarin-collar blazer over crisp white crewneck tee",
    voice: "Charon",
    visual_anchor:
      "32-year-old East Asian man, neat short black side-parted hair, thin round metallic glasses, warm light-medium skin tone, tailored dark navy Mandarin-collar blazer over crisp white crewneck tee, composed authoritative expression",
    notes: "适合财经/AI/深度拆解口播与访谈主讲",
  },
  {
    id: "preset_mimi_cohost",
    name: "Mimi（锐评搭档 / 提问者）",
    source: "preset",
    gender: "女",
    age: 27,
    hair: "sleek shoulder-length dark chestnut bob hair",
    face_shape: "bright expressive eyes, friendly oval face, natural editorial makeup",
    outfit: "ivory knit cardigan over warm beige silk blouse with minimal silver necklace",
    voice: "Aoede",
    visual_anchor:
      "27-year-old East Asian woman, sleek shoulder-length dark chestnut bob hair, bright expressive eyes, natural editorial makeup, ivory knit cardigan over warm beige silk blouse with minimal silver necklace, curious lively presence",
    notes: "适合双人对话搭档或生活/职场情绪共鸣口播",
  },
  {
    id: "preset_urban_observer",
    name: "K（都市极简观察者）",
    source: "preset",
    gender: "男",
    age: 30,
    hair: "textured short dark hair",
    face_shape: "focused introspective gaze, clean-shaven",
    outfit: "minimalist charcoal wool trench coat over black turtleneck, holding slim slate tablet",
    voice: "Charon",
    visual_anchor:
      "30-year-old East Asian urban observer, textured short dark hair, clean-shaven, minimalist charcoal wool trench coat over black turtleneck, carrying a slim slate tablet",
    notes: "适合电影感纪录片旁白与趋势纵深叙事",
  },
  {
    id: "preset_tech_creator",
    name: "Lin（先锋科技女主播）",
    source: "preset",
    gender: "女",
    age: 28,
    hair: "high sleek black ponytail with light curtain bangs",
    face_shape: "sharp confident eyes, subtle rose lip tint",
    outfit: "structured pearl-gray techwear blazer over midnight-blue mock neck",
    voice: "Kore",
    visual_anchor:
      "28-year-old East Asian woman tech presenter, high sleek black ponytail with light curtain bangs, sharp confident eyes, structured pearl-gray blazer over midnight-blue mock neck",
    notes: "适合 AI 新品速览、硬核科普与高收藏教程",
  },
];

export function getFrameOneBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(FRAMEONE_URL_STORAGE_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return saved.trim().replace(/\/+$/, "");
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_FRAMEONE_URL;
}

export function setFrameOneBaseUrl(url: string): string {
  const cleaned = (url || DEFAULT_FRAMEONE_URL).trim().replace(/\/+$/, "");
  const finalUrl = /^https?:\/\//i.test(cleaned) ? cleaned : DEFAULT_FRAMEONE_URL;
  try {
    window.localStorage.setItem(FRAMEONE_URL_STORAGE_KEY, finalUrl);
  } catch {
    // ignore
  }
  return finalUrl;
}

function toAbsoluteFrameOneUrl(baseUrl: string, maybeRel?: string): string {
  const raw = (maybeRel || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw) || raw.startsWith("data:")) return raw;
  return `${baseUrl}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

function normalizeCharacterFromArchive(
  raw: Record<string, unknown>,
  baseUrl: string
): FrameOneCharacter {
  const outfits = Array.isArray(raw.outfits) ? raw.outfits : [];
  const firstOutfit =
    outfits.length > 0 && typeof outfits[0] === "object" && outfits[0] !== null
      ? String((outfits[0] as Record<string, unknown>).description || "")
      : String(raw.outfit || "");
  const parts = [
    raw.gender ? String(raw.gender) : "",
    raw.age ? `age ${raw.age}` : "",
    raw.height_cm ? `${raw.height_cm}cm` : "",
    raw.body_type ? `build: ${raw.body_type}` : "",
    raw.face_shape ? `face: ${raw.face_shape}` : "",
    raw.hair ? `hair: ${raw.hair}` : "",
    firstOutfit ? `fixed wardrobe: ${firstOutfit}` : "",
    raw.visual_anchor ? String(raw.visual_anchor) : "",
    raw.bible_prompt ? String(raw.bible_prompt) : "",
  ].filter(Boolean);

  return {
    id: String(raw.id || `arch_${Math.random().toString(36).slice(2, 8)}`),
    name: String(raw.name || "未命名档案角色"),
    source: "archive",
    gender: raw.gender ? String(raw.gender) : undefined,
    age: raw.age as number | string | undefined,
    height_cm: raw.height_cm as number | string | undefined,
    body_type: raw.body_type ? String(raw.body_type) : undefined,
    face_shape: raw.face_shape ? String(raw.face_shape) : undefined,
    hair: raw.hair ? String(raw.hair) : undefined,
    outfit: firstOutfit || undefined,
    voice: raw.voice ? String(raw.voice) : undefined,
    avatar_url: toAbsoluteFrameOneUrl(baseUrl, String(raw.avatar_url || "")),
    locked: Boolean(raw.locked),
    visual_anchor: parts.join(", ") || String(raw.name || "consistent character"),
    notes: raw.notes ? String(raw.notes) : undefined,
  };
}

function normalizeCharacterFromRegistry(
  raw: Record<string, unknown>,
  baseUrl: string
): FrameOneCharacter {
  return {
    id: String(raw.id || `reg_${Math.random().toString(36).slice(2, 8)}`),
    name: String(raw.name || "未命名定妆角色"),
    source: "registry",
    visual_anchor: String(raw.safe_anchor || raw.raw_anchor || raw.name || ""),
    voice: raw.voice ? String(raw.voice) : undefined,
    avatar_url: toAbsoluteFrameOneUrl(baseUrl, String(raw.ref_image || "")),
    notes: raw.notes ? String(raw.notes) : undefined,
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 2600): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "GET",
      mode: "cors",
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/** 探测本机 FrameOne（一镜）服务，在线时实时拉取 21 套画风与你的角色定妆库 */
export async function probeFrameOne(
  overrideUrl?: string
): Promise<FrameOneConnectionState> {
  const baseUrl = (overrideUrl || getFrameOneBaseUrl()).trim().replace(/\/+$/, "");
  const checkedAt = new Date().toLocaleTimeString("zh-CN", { hour12: false });

  try {
    const health = await fetchJsonWithTimeout<{ ok?: boolean; service?: string }>(
      `${baseUrl}/healthz`,
      2200
    );
    if (!health || !health.ok) {
      throw new Error("健康检查未返回 ok");
    }

    const [presetsRes, charsRes] = await Promise.all([
      fetchJsonWithTimeout<{ ok?: boolean; visual_styles?: FrameOneVisualStyle[] }>(
        `${baseUrl}/api/presets`,
        3000
      ).catch(() => ({ visual_styles: [] })),
      fetchJsonWithTimeout<{
        ok?: boolean;
        items?: Array<Record<string, unknown>>;
        archive_items?: Array<Record<string, unknown>>;
      }>(`${baseUrl}/api/characters`, 3000).catch(() => ({
        items: [],
        archive_items: [],
      })),
    ]);

    const liveStyles =
      Array.isArray(presetsRes.visual_styles) && presetsRes.visual_styles.length > 0
        ? presetsRes.visual_styles
        : FALLBACK_FRAMEONE_STYLES;

    const mergedChars: FrameOneCharacter[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    for (const raw of charsRes.archive_items || []) {
      const c = normalizeCharacterFromArchive(raw, baseUrl);
      if (!seenIds.has(c.id)) {
        seenIds.add(c.id);
        seenNames.add(c.name.trim());
        mergedChars.push(c);
      }
    }
    for (const raw of charsRes.items || []) {
      const c = normalizeCharacterFromRegistry(raw, baseUrl);
      if (!seenIds.has(c.id) && !seenNames.has(c.name.trim())) {
        seenIds.add(c.id);
        seenNames.add(c.name.trim());
        mergedChars.push(c);
      }
    }
    for (const preset of BUILTIN_CHARACTER_PRESETS) {
      if (!seenIds.has(preset.id)) {
        mergedChars.push(preset);
      }
    }

    return {
      connected: true,
      baseUrl,
      styles: liveStyles,
      characters: mergedChars,
      checkedAt,
    };
  } catch (err) {
    return {
      connected: false,
      baseUrl,
      styles: FALLBACK_FRAMEONE_STYLES,
      characters: BUILTIN_CHARACTER_PRESETS,
      error: err instanceof Error ? err.message : String(err),
      checkedAt,
    };
  }
}

export function mapDurationToFrameOneTier(
  durationSec: "auto" | number,
  shotsTotalSec?: number
): string {
  const effectiveSec =
    typeof shotsTotalSec === "number" && shotsTotalSec > 0
      ? shotsTotalSec
      : typeof durationSec === "number"
      ? durationSec
      : 45;
  if (effectiveSec <= 30) return "24s";
  if (effectiveSec <= 50) return "45s";
  return "60s";
}

export function buildFrameOneImportPayload(params: {
  brief: TopicBrief;
  visualStyleId: string;
  durationSec: "auto" | number;
  dialogueMode: boolean;
  selectedCharacters: FrameOneCharacter[];
  customCharacterAnchor: string;
  viralPriority: ViralGoalId[];
  shots: FrameOneBridgeShotInput[];
}): FrameOneImportPayload {
  const {
    brief,
    visualStyleId,
    durationSec,
    dialogueMode,
    selectedCharacters,
    customCharacterAnchor,
    viralPriority,
    shots,
  } = params;

  const r = brief.result;
  const characterIds = selectedCharacters
    .filter((c) => c.source === "archive" || c.source === "registry")
    .map((c) => c.id);

  const castProfiles = selectedCharacters.map((c) => ({
    id: c.id,
    name: c.name,
    gender: c.gender || "",
    age: c.age || "",
    hair: c.hair || "",
    face_shape: c.face_shape || "",
    outfit: c.outfit || "",
    voice: c.voice || "",
    visual_anchor: c.visual_anchor,
    avatar_url: c.avatar_url || "",
  }));

  const shotsTotalSec = shots.reduce((acc, s) => acc + (Number(s.duration_sec) || 6), 0);
  const angle0 = r.deep_logic.contrarian_angles?.[0];

  return {
    title: brief.topic_title,
    series:
      visualStyleId === "knowa_science"
        ? "science"
        : visualStyleId === "ue5_cyber_3d"
        ? "scifi_3d"
        : visualStyleId === "human_cinema"
        ? "character"
        : "trending",
    visual_style: visualStyleId || "human_cinema",
    duration_tier: mapDurationToFrameOneTier(durationSec, shotsTotalSec),
    audio_mode: "flow_native",
    dialogue_mode: dialogueMode,
    cinema_flow_enabled: true,
    character_anchor: customCharacterAnchor.trim(),
    character_ids: characterIds,
    cast_profiles: castProfiles,
    viral_priority: viralPriority,
    confirmed_facts: (r.fact_check.confirmed_facts || []).slice(0, 5),
    core_essence: r.deep_logic.core_essence || "",
    viral_angle: angle0 ? `${angle0.angle_title}：${angle0.thesis}` : "",
    source_label: "MERIDIAN 爆款制造台",
    shots,
  };
}

export async function pushBriefToFrameOne(
  payload: FrameOneImportPayload,
  overrideUrl?: string
): Promise<FrameOneImportResult> {
  const baseUrl = (overrideUrl || getFrameOneBaseUrl()).trim().replace(/\/+$/, "");
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const resp = await fetch(`${baseUrl}/api/bridge/import-meridian`, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const data = (await resp.json()) as FrameOneImportResult;
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        error: data?.error || `FrameOne 返回 HTTP ${resp.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `无法连接本机 FrameOne（${baseUrl}）：${err.message}`
          : String(err),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildStandaloneFrameOneDraftJson(
  payload: FrameOneImportPayload,
  style: FrameOneVisualStyle | undefined,
  castLockPrompt: string
): string {
  const taskId = `MRD_${new Date()
    .toISOString()
    .replace(/[-:T]/g, "")
    .slice(0, 14)}`;
  const doc = {
    task_id: taskId,
    title: payload.title,
    series: payload.series,
    visual_style: payload.visual_style,
    audio_mode: payload.audio_mode,
    dialogue_mode: payload.dialogue_mode,
    duration_tier: payload.duration_tier,
    character_anchor: payload.character_anchor || castLockPrompt,
    cast_lock_prompt: castLockPrompt,
    cast_bible: payload.cast_profiles,
    viral_priority: payload.viral_priority,
    imported_from: "meridian_offline_export",
    burn_subtitles: true,
    shots: payload.shots.map((s, idx) => ({
      shot_id: s.shot_id || `S${idx + 1}`,
      type: "flow_ai",
      duration_sec: s.duration_sec,
      beat_role: s.beat,
      narration: s.narration,
      dialogue: s.dialogue || [],
      prompt: `New standalone clip (Shot S${idx + 1}): ${s.camera_en}. ${s.visual_en} ${castLockPrompt} ${
        style?.flow_style_suffix || ""
      }`.trim(),
      hud_overlay: {
        enabled: idx === 0 || Boolean(s.on_screen_text),
        kicker: style?.kicker_prefix || "MERIDIAN RADAR PULSE",
        title: (s.on_screen_text || payload.title).slice(0, 18),
        source: payload.source_label,
        start_sec: 0.8,
        end_sec: Math.min(5.0, Math.max(3.0, s.duration_sec - 1.2)),
      },
    })),
  };
  return JSON.stringify(doc, null, 2);
}
