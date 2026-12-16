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
  | { type: "realtime"; model: string }
  | { type: "cascaded"; stt: { model: string }; llm: { model: string }; tts: { model: string } };

export type VoicePipelineType = VoicePipeline["type"];

export type VoicePipelineModel = { id: string; label: string; description?: string };

export const VOICE_PIPELINE_TYPES: readonly { type: VoicePipelineType; label: string; description: string }[] = [
  { type: "cascaded", label: "Cascaded", description: "Speech to text, LLM, text to speech" },
  { type: "realtime", label: "Realtime", description: "Speech to speech" },
];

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
  realtime: [{ id: "fishaudio/live-3", label: "Fish Live 3" }],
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

/** A pipeline from untrusted input, or null when it is not one of the listed combinations. */
export function parseVoicePipeline(value: unknown): VoicePipeline | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.type === "realtime") {
    return listed("realtime", raw.model) ? { type: "realtime", model: raw.model } : null;
  }
  if (raw.type === "cascaded") {
    const stt = modelOf(raw.stt);
    const llm = modelOf(raw.llm);
    const tts = modelOf(raw.tts);
    if (!listed("stt", stt) || !listed("llm", llm) || !listed("tts", tts)) return null;
    return { type: "cascaded", stt: { model: stt }, llm: { model: llm }, tts: { model: tts } };
  }
  return null;
}
