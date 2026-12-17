/**
 * Voice pipelines a call can run on, shared by the call setup and `createRoomHandler`.
 *
 * - realtime: one speech-to-speech model hears the visitor and speaks the reply.
 * - cascaded: speech to text, then an LLM, then text to speech.
 *
 * Model ids are provisional until the agent finalizes them. The handler only forwards ids
 * listed here, so add a model here before offering it.
 */

export type VoicePipeline =
  | ({ type: "realtime"; model: string } & Live3Settings & Realtime1MiniSettings)
  | { type: "cascaded"; stt: { model: string }; llm: { model: string }; tts: { model: string } & TtsSettings };

/**
 * Voice settings, all optional, with the names the agent takes. The agent checks them: one it does
 * not have for the model, or a bad value, ends the call with an `invalid_config` error. See "Voice
 * settings" in the README.
 */
export type TtsSettings = {
  /** 0.5 to 2. 1 is the voice's own pace. */
  speed?: number;
  /** Decibels, -20 to 20. 0 is the voice's own level. */
  volume?: number;
  /** Evens out loudness. S2.1 Pro only. Default true. */
  normalize_loudness?: boolean;
  /** 0 to 1. Higher is more varied, lower is steadier. Default 0.7. */
  temperature?: number;
  /** 0.1 to 1. Like temperature. Default 0.7. */
  top_p?: number;
  /** "normal" starts each reply about 0.3 s later. Default "balanced". */
  latency?: "low" | "balanced" | "normal";
  /** Reads out numbers, dates and abbreviations. Default true. */
  normalize?: boolean;
  /** Characters Fish collects before it speaks, 100 to 300. Default 100. */
  chunk_length?: number;
  /** 0 to 100. Default 50. */
  min_chunk_length?: number;
  /** Longest audio per piece of text, 256 to 4096. Default 1024. Too low cuts sentences short. */
  max_new_tokens?: number;
  /** Keeps the voice consistent from one piece to the next. Default true. */
  condition_on_previous_chunks?: boolean;
  /** 0 to 1. Default 1. */
  early_stop_threshold?: number;
};

export type Live3Settings = {
  /** "quiet" turns off the voice's own "mm"s and breaths between replies. Default "natural". */
  own_speech?: "natural" | "quiet";
  /** How readily the agent makes listening sounds, 1 to 10. On Realtime 1 Mini, 0 (off) to 10, default 0. */
  backchannel_strength?: number;
  /** Also answers speech Fish judges was not meant for the agent. Default false. */
  answer_asides?: boolean;
  /** Starts the reply as soon as the visitor pauses. Default true. */
  eager_turns?: boolean;
  /** Cleans the visitor's audio. Default true. */
  noise_cancellation?: boolean;
  /** Adds Fish's rules for writing spoken text to the prompt. Default true. */
  text_rules?: boolean;
};

export type Realtime1MiniSettings = {
  /** "low" waits longer before answering. The other three do the same thing. Default "auto". */
  eagerness?: "low" | "medium" | "high" | "auto";
  /** Thinks before it answers. Fish advises leaving it on. Default true. */
  thinking?: boolean;
  /** 0 (off, the default) to 10. */
  backchannel_strength?: number;
};

export type VoicePipelineType = VoicePipeline["type"];

export type VoicePipelineModel = { id: string; label: string; description?: string };

export const VOICE_PIPELINE_TYPES: readonly { type: VoicePipelineType; label: string; description: string }[] = [
  { type: "cascaded", label: "Cascaded", description: "Speech to text, LLM, text to speech" },
  { type: "realtime", label: "Realtime", description: "Speech to speech" },
];

/** Fish hears and speaks; the agent's LLM writes the replies. */
const LIVE_3 = "fishaudio/live-3";
/** Hears, thinks and speaks by itself. Not on Roleplay calls. */
export const REALTIME_1_MINI = "fishaudio/realtime-1-mini";

/**
 * The first entry of each list is the default. Cascaded models are LiveKit Inference models,
 * except the Qwen LLMs, which the agent calls through OpenRouter on its own OPENROUTER_API_KEY.
 * Both STT models detect the visitor's language and follow a switch mid-call.
 */
export const VOICE_PIPELINE_MODELS: {
  realtime: readonly VoicePipelineModel[];
  stt: readonly VoicePipelineModel[];
  llm: readonly VoicePipelineModel[];
  tts: readonly VoicePipelineModel[];
} = {
  realtime: [
    { id: LIVE_3, label: "Fish Live 3" },
    { id: REALTIME_1_MINI, label: "Fish Realtime 1 Mini", description: "Not on Roleplay" },
  ],
  stt: [
    {
      id: "assemblyai/assemblyai-stt-3-7-realtime-agent",
      label: "AssemblyAI STT 3.7 Realtime Agent",
      description: "Detects the language",
    },
    { id: "deepgram/flux-general-multi", label: "Deepgram Flux Multilingual", description: "Detects the language" },
  ],
  llm: [
    { id: "google/gemma-4-31b-it", label: "Gemma 4 31B" },
    { id: "qwen/qwen3.6-flash", label: "Qwen 3.6 Flash", description: "Through OpenRouter" },
    { id: "qwen/qwen3.8-flash", label: "Qwen 3.8 Flash", description: "Through OpenRouter" },
  ],
  tts: [
    { id: "fishaudio/drama-3", label: "Fish Drama 3" },
    { id: "fishaudio/s3-pro", label: "Fish S3 Pro" },
    { id: "fishaudio/s2.1-pro", label: "Fish S2.1 Pro" },
  ],
};

/** Subtitle target languages offered in the debug menu. Any BCP 47 tag is accepted. */
export const SUBTITLE_LANGUAGES: readonly { tag: string; label: string }[] = [
  { tag: "ja", label: "Japanese" },
  { tag: "en", label: "English" },
  { tag: "zh-Hans", label: "Simplified Chinese" },
  { tag: "zh-Hant", label: "Traditional Chinese" },
  { tag: "ko", label: "Korean" },
  { tag: "es", label: "Spanish" },
  { tag: "pt", label: "Portuguese" },
  { tag: "id", label: "Indonesian" },
  { tag: "vi", label: "Vietnamese" },
  { tag: "th", label: "Thai" },
  { tag: "ru", label: "Russian" },
  { tag: "my", label: "Burmese" },
  { tag: "fil", label: "Filipino" },
];

const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

/** A BCP 47 language tag, or null. */
export function parseLanguageTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tag = value.trim();
  return tag.length <= 35 && LANGUAGE_TAG.test(tag) ? tag : null;
}

/**
 * The languages Live 3 can reply in. It speaks one language per call and has no auto: text it
 * cannot say in that language comes out silent.
 */
export const LIVE_3_LANGUAGES: readonly string[] = ["en", "zh", "ja", "es", "pt", "fr", "de", "ko"];

/** Whether Live 3 can reply in this language ("zh-Hans" counts as "zh"). */
export function isLive3Language(tag: string | null | undefined): boolean {
  return LIVE_3_LANGUAGES.includes(tag?.split("-")[0].toLowerCase() ?? "");
}

export const isLive3 = (pipeline: VoicePipeline | undefined) =>
  pipeline?.type === "realtime" && pipeline.model === LIVE_3;

/** The default pipeline: what a call runs on when no pipeline is sent. */
export const DEFAULT_VOICE_PIPELINE: VoicePipeline = defaultPipeline("cascaded");

export function defaultPipeline(type: VoicePipelineType): VoicePipeline {
  const first = (stage: keyof typeof VOICE_PIPELINE_MODELS) => VOICE_PIPELINE_MODELS[stage][0].id;
  if (type === "realtime") return { type, model: first("realtime") };
  return { type, stt: { model: first("stt") }, llm: { model: first("llm") }, tts: { model: first("tts") } };
}

const listed = (stage: keyof typeof VOICE_PIPELINE_MODELS, id: unknown): id is string =>
  typeof id === "string" && VOICE_PIPELINE_MODELS[stage].some((model) => model.id === id);

const modelOf = (stage: unknown): unknown =>
  stage && typeof stage === "object" ? (stage as { model?: unknown }).model : undefined;

/** What is wrong with a pipeline `parseVoicePipeline` refused, naming the bad value and the choices. */
export function voicePipelineProblem(value: unknown): string {
  if (!value || typeof value !== "object") {
    return 'must be an object, e.g. { type: "cascaded", stt: { model }, llm: { model }, tts: { model } }';
  }
  const raw = value as Record<string, unknown>;
  const check = (stage: keyof typeof VOICE_PIPELINE_MODELS, field: string, id: unknown) => {
    if (listed(stage, id)) return null;
    const choices = VOICE_PIPELINE_MODELS[stage].map((model) => `"${model.id}"`).join(", ");
    const got = id === undefined ? "is missing" : `${JSON.stringify(id)} is not supported`;
    return `${field} ${got}. Choose one of: ${choices}`;
  };
  if (raw.type === "realtime") return check("realtime", "model", raw.model) ?? "is not supported";
  if (raw.type === "cascaded") {
    return (
      check("stt", "stt.model", modelOf(raw.stt)) ??
      check("llm", "llm.model", modelOf(raw.llm)) ??
      check("tts", "tts.model", modelOf(raw.tts)) ??
      "is not supported"
    );
  }
  return `type must be "cascaded" or "realtime", not ${JSON.stringify(raw.type)}`;
}

/**
 * A pipeline from untrusted input, or null when it is not one of the listed combinations. Voice
 * settings pass through: the agent checks them.
 */
export function parseVoicePipeline(value: unknown): VoicePipeline | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.type === "realtime") {
    return listed("realtime", raw.model) ? { ...raw, type: "realtime", model: raw.model } : null;
  }
  if (raw.type === "cascaded") {
    const stt = modelOf(raw.stt);
    const llm = modelOf(raw.llm);
    const tts = modelOf(raw.tts);
    if (!listed("stt", stt) || !listed("llm", llm) || !listed("tts", tts)) return null;
    return { type: "cascaded", stt: { model: stt }, llm: { model: llm }, tts: { ...(raw.tts as TtsSettings), model: tts } };
  }
  return null;
}
