// Avoid editing

import { httpsImageUrl } from "./https-image-url";
import { parseLanguageTag, parseVoicePipeline, type VoicePipeline } from "../core/voicePipelines";

export {
  DEFAULT_VOICE_PIPELINE,
  SUBTITLE_LANGUAGES,
  VOICE_PIPELINE_MODELS,
  type VoicePipeline,
} from "../core/voicePipelines";

/**
 * Early-access overrides. Only read for models LemonSlice has enabled on your account; ask us
 * for the guide before setting these. Each field is optional. Omit one, or leave a string
 * empty, to keep its default.
 *
 * Every field is forwarded to LemonSlice, the named ones below and any other: the name goes
 * from camelCase to snake_case (`directorPrompt` is sent as `director_prompt`), a string, number
 * or boolean goes as it is, and a list or object goes as JSON. Each value is capped at 40,000
 * characters. The backend ignores a field it does not read, so check the spelling of one that
 * seems to have no effect.
 */
export type AgentOverrides = {
  actionDetectorPrompt?: string;
  directorPrompt?: string;
  actionDescriptionSuffix?: string;
  lora?: string;
  loraScale?: number;
  /**
   * Voice engine as "provider/model", e.g. "elevenlabs/eleven_v4_turbo". Omit for Fish. Any model.
   * The room's `voiceId` is then one of that provider's voice ids.
   */
  ttsModel?: string;
  /**
   * Session type, e.g. "anime". The backend can keep its own prompts per type and uses them for
   * the call. Omit for the default; a type the backend does not know also gets the default.
   */
  type?: string;
  /** Agent-specific action rules. */
  redirects?: Record<string, unknown>[];
  /** Any other override the backend reads. */
  [field: string]: unknown;
};

export type AvatarConfig = {
  /** System instructions for the avatar. Max 40000 characters. */
  prompt: string;
  /**
   * Voice ID: Fish Audio by default, or the provider named by `agentOverrides.ttsModel`.
   * Omit to have LemonSlice pick a Fish voice that fits the image.
   */
  voiceId?: string;
  /** Public image URL. */
  agentImageUrl: string;
  /** Overrides the handler's `webhookUrl` for this visitor. */
  webhookUrl?: string;
  /** Early access only. See `AgentOverrides`. */
  agentOverrides?: AgentOverrides;
  /**
   * Voice pipeline for the call: cascaded (STT, LLM, TTS) or realtime (speech to speech), with
   * each model one of `VOICE_PIPELINE_MODELS`. Omit for the default pipeline.
   */
  voicePipeline?: VoicePipeline;
  /**
   * Translate her transcript lines into `translateTo`, a BCP 47 tag such as "ja" or "zh-Hans".
   * Omit to leave them untranslated. A pick in the debug menu (`allowVoicePipelinePick`) wins.
   */
  subtitles?: { translateTo?: string };
  /**
   * The language she always replies in, a BCP 47 tag such as "ja" or "zh-Hans", whatever the
   * visitor speaks. "auto" or omitted: she replies in the visitor's language. A pick in the debug menu (`allowVoicePipelinePick`) wins.
   */
  replyLanguage?: string;
};

const MAX_OVERRIDE_LENGTH = 40000;

// Named fields the backend reads as text, by the name they are sent under. Another kind of value
// would be ignored there without a word, so it is refused here.
const TEXT_OVERRIDES = new Set([
  "action_detector_prompt",
  "director_prompt",
  "action_description_suffix",
  "lora",
  "tts_model",
  "type",
]);

function agentOverridesBody(
  overrides: AgentOverrides | undefined,
): { agent_overrides: Record<string, string | number | boolean> } | { error: string } | undefined {
  if (!overrides) return undefined;
  const body: Record<string, string | number | boolean> = {};
  for (const [field, value] of Object.entries(overrides)) {
    if (value == null) continue;
    const wire = field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    if (TEXT_OVERRIDES.has(wire) && typeof value !== "string") {
      return { error: `agentOverrides.${field} must be a string` };
    }
    if (wire === "redirects" && !Array.isArray(value)) {
      return { error: "agentOverrides.redirects must be a list" };
    }
    let sent: string | number | boolean;
    if (typeof value === "string") {
      if (!value.trim()) continue;
      sent = value;
    } else if (typeof value === "number" || typeof value === "boolean") {
      sent = value;
    } else if (typeof value === "object") {
      if (Array.isArray(value) && value.length === 0) continue;
      let json: string | undefined;
      try {
        json = JSON.stringify(value); // LemonSlice forwards scalars only
      } catch {
        json = undefined;
      }
      // Also undefined, without a throw, when the value's toJSON returns nothing.
      if (typeof json !== "string") return { error: `agentOverrides.${field} cannot be written as JSON` };
      sent = json;
    } else {
      return { error: `agentOverrides.${field} must be a string, a number, a boolean, a list or an object` };
    }
    if (typeof sent === "string" && sent.length > MAX_OVERRIDE_LENGTH) {
      return { error: `agentOverrides.${field} must be at most ${MAX_OVERRIDE_LENGTH} characters` };
    }
    body[wire] = sent;
  }
  if (typeof body.tts_model === "string" && !/^[^/\s]+\/[^/\s]+$/.test(body.tts_model)) {
    return { error: 'agentOverrides.ttsModel must be "provider/model", e.g. "elevenlabs/eleven_v4_turbo"' };
  }
  return Object.keys(body).length > 0 ? { agent_overrides: body } : undefined;
}

export type CreateRoomHandlerOptions = {
  /** Your LemonSlice API key. */
  apiKey: string;
  /** LemonSlice rooms endpoint. */
  lemonSliceUrl: string;
  /**
   * Optional URL on your server that LemonSlice POSTs session events to
   */
  webhookUrl?: string;
  /**
   * Avatar config, or a function of the request if it varies per visitor.
   */
  room: AvatarConfig | ((request: Request) => AvatarConfig | Promise<AvatarConfig>);
  /**
   * Optional auth gate run before the room is created.
   */
  authorize?: (request: Request) => Promise<Response | void> | Response | void;
  /**
   * LiveKit agent name sent as `livekit_agent_name_override`.
   * Set from `LEMONSLICE_LIVEKIT_AGENT_NAME`. Omitted when empty.
   */
  livekitAgentNameOverride?: string;
  /** Defaults to `/hosted-voice-match` next to `/rooms` in `lemonSliceUrl`. */
  voiceMatchUrl?: string;
  /**
   * Debug. Lets the call setup's voice pipeline picker (`voicePipelinePicker` on
   * `<LemonSliceCall>`) choose the pipeline, in place of the room's `voicePipeline`. Off by
   * default: without it, a pipeline sent from the browser is ignored.
   */
  allowVoicePipelinePick?: boolean;
};

/**
 * Builds a Next.js App Router route handler. POST creates a LemonSlice room; GET returns the
 * voice the call will use, for the call setup.
 *
 * ```ts
 * // app/api/lemonslice/start-call/route.ts
 * const handler = createRoomHandler({
 *   apiKey: process.env.LEMONSLICE_API_KEY!,
 *   lemonSliceUrl: process.env.LEMONSLICE_API_URL!,
 *   livekitAgentNameOverride: process.env.LEMONSLICE_LIVEKIT_AGENT_NAME,
 *   room: { prompt: "...", voiceId: "...", agentImageUrl: "https://..." },
 * });
 * export { handler as GET, handler as POST };
 * ```
 */
export function createRoomHandler({
  apiKey,
  lemonSliceUrl,
  webhookUrl,
  room,
  authorize,
  livekitAgentNameOverride,
  voiceMatchUrl,
  allowVoicePipelinePick = false,
}: CreateRoomHandlerOptions) {
  const matchUrl = voiceMatchUrl || lemonSliceUrl.replace(/\/rooms\/?$/, "/hosted-voice-match");
  return async function handleCreateRoom(request: Request): Promise<Response> {
    const browser = (await request
      .clone()
      .json()
      .catch(() => ({}))) as {
      supports_vp9?: unknown;
      voice_id?: unknown;
      model?: unknown;
      agent_image_url?: unknown;
      voice_pipeline?: unknown;
      subtitles_translate_to?: unknown;
      reply_language?: unknown;
    };
    const supportsVp9 = browser?.supports_vp9 === true;
    const requestedVoiceId =
      typeof browser?.voice_id === "string" && browser.voice_id.trim()
        ? browser.voice_id.trim()
        : null;
    const requestedModel =
      typeof browser?.model === "string" && browser.model.trim() ? browser.model.trim() : null;
    const requestedImageUrl = httpsImageUrl(browser?.agent_image_url);

    if (authorize) {
      const rejection = await authorize(request);
      if (rejection) return rejection;
    }

    if (!apiKey) {
      return Response.json({ error: "LEMONSLICE_API_KEY is not set" }, { status: 500 });
    }

    const config = typeof room === "function" ? await room(request) : room;
    const { prompt, agentImageUrl } = config;
    const configuredVoiceId =
      typeof config.voiceId === "string" && config.voiceId.trim() ? config.voiceId.trim() : null;

    // With a ttsModel the room's voiceId is that provider's; the picker only offers Fish voices, so the
    // pick is ignored, and Suggested names no matched Fish voice either: the call would not use it.
    // Either spelling: a field already in snake_case is forwarded as it is.
    const ttsModel = config.agentOverrides?.ttsModel ?? config.agentOverrides?.tts_model;
    const providerVoice = typeof ttsModel === "string" && Boolean(ttsModel.trim());

    if (request.method === "GET") {
      if (configuredVoiceId || providerVoice) return Response.json({ voice_id: configuredVoiceId });
      const imageUrl =
        httpsImageUrl(new URL(request.url).searchParams.get("image_url")) ?? httpsImageUrl(agentImageUrl);
      return Response.json({ voice_id: imageUrl ? await matchedVoice(apiKey, matchUrl, imageUrl) : null });
    }

    const voiceId = (providerVoice ? undefined : requestedVoiceId) ?? configuredVoiceId ?? undefined;
    const sessionWebhookUrl = config.webhookUrl ?? webhookUrl;
    const agentNameOverride = livekitAgentNameOverride?.trim();
    const overrides = agentOverridesBody(config.agentOverrides);
    if (overrides && "error" in overrides) {
      return Response.json({ error: overrides.error }, { status: 400 });
    }
    const pipeline = voicePipelineFor(
      allowVoicePipelinePick ? browser?.voice_pipeline : undefined,
      config.voicePipeline,
    );
    if (pipeline && "error" in pipeline) {
      return Response.json({ error: pipeline.error }, { status: 400 });
    }
    const subtitles = languageFor(
      allowVoicePipelinePick ? browser?.subtitles_translate_to : undefined,
      config.subtitles?.translateTo,
      ["subtitles_translate_to", "room subtitles.translateTo", "off"],
    );
    if (subtitles && "error" in subtitles) {
      return Response.json({ error: subtitles.error }, { status: 400 });
    }
    const replyLanguage = languageFor(
      allowVoicePipelinePick ? browser?.reply_language : undefined,
      config.replyLanguage,
      ["reply_language", "room replyLanguage", "auto"],
    );
    if (replyLanguage && "error" in replyLanguage) {
      return Response.json({ error: replyLanguage.error }, { status: 400 });
    }
    // LemonSlice forwards only plain values in agent_overrides to the agent, so the new fields
    // ride there: the pipeline as JSON, the languages as tags.
    const agentOverrides = {
      ...overrides?.agent_overrides,
      ...(pipeline ? { voice_pipeline: JSON.stringify(pipeline.pipeline) } : {}),
      ...(subtitles?.tag ? { subtitles_translate_to: subtitles.tag } : {}),
      ...(replyLanguage?.tag ? { reply_language: replyLanguage.tag } : {}),
    };

    let upstream: Response;
    try {
      upstream = await fetch(lemonSliceUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
        body: JSON.stringify({
          transport_type: "livekit",
          prompt,
          voice_id: voiceId,
          agent_image_url: requestedImageUrl ?? agentImageUrl,
          supports_vp9: supportsVp9,
          ...(requestedModel ? { model: requestedModel } : {}),
          ...(sessionWebhookUrl ? { webhook_url: sessionWebhookUrl } : {}),
          ...(agentNameOverride ? { livekit_agent_name_override: agentNameOverride } : {}),
          ...(Object.keys(agentOverrides).length > 0 ? { agent_overrides: agentOverrides } : {}),
        }),
      });
    } catch (error) {
      console.error("[lemonslice] LemonSlice API unreachable:", error);
      return Response.json({ error: "LemonSlice API unreachable" }, { status: 502 });
    }

    const payload = await upstream.json().catch(() => ({ error: "Invalid upstream response" }));
    if (!upstream.ok) {
      return Response.json(payload, { status: upstream.status });
    }

    const { room_url, token, session_id } = payload as Record<string, unknown>;
    return Response.json({ room_url, token, session_id }, { status: upstream.status });
  };
}

/** The browser's pick when it may choose, else the room's. Undefined for the default pipeline. */
function voicePipelineFor(
  picked: unknown,
  configured: VoicePipeline | undefined,
): { pipeline: VoicePipeline } | { error: string } | undefined {
  for (const [value, name] of [
    [picked, "voice_pipeline"],
    [configured, "room voicePipeline"],
  ] as const) {
    if (value == null) continue;
    const pipeline = parseVoicePipeline(value);
    if (!pipeline) return { error: `${name} is not a supported voice pipeline` };
    return { pipeline };
  }
  return undefined;
}

/** A language: the browser's pick when it may choose, else the room's. `none` ("off" or "auto") means no tag. */
function languageFor(
  picked: unknown,
  configured: string | undefined,
  [pickedName, configuredName, none]: [string, string, string],
): { tag: string | null } | { error: string } | undefined {
  if (picked === none) return { tag: null };
  for (const [value, name] of [
    [picked, pickedName],
    [configured, configuredName],
  ] as const) {
    if (value == null || value === "" || value === none) continue;
    const tag = parseLanguageTag(value);
    if (!tag) return { error: `${name} must be a BCP 47 language tag, e.g. "ja" or "zh-Hans"` };
    return { tag };
  }
  return undefined;
}

async function matchedVoice(apiKey: string, url: string, imageUrl: string): Promise<string | null> {
  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
      body: JSON.stringify({ image_url: imageUrl }),
      signal: AbortSignal.timeout(60_000),
    });
    const payload = (await upstream.json().catch(() => null)) as { voice_id?: unknown } | null;
    return upstream.ok && typeof payload?.voice_id === "string" && payload.voice_id ? payload.voice_id : null;
  } catch (error) {
    console.error("[lemonslice] voice match unreachable:", error);
    return null;
  }
}

export { createAvatarVariantHandler, type CreateAvatarVariantHandlerOptions } from "./avatar-variant";
