// Avoid editing

import { httpsImageUrl } from "./https-image-url";
import {
  isLive3,
  isLive3Language,
  LIVE_3_LANGUAGES,
  parseLanguageTag,
  parseVoicePipeline,
  REALTIME_1_MINI,
  voicePipelineProblem,
  type VoicePipeline,
} from "../core/voicePipelines";

export {
  DEFAULT_VOICE_PIPELINE,
  LIVE_3_LANGUAGES,
  SUBTITLE_LANGUAGES,
  VOICE_PIPELINE_MODELS,
  type VoicePipeline,
} from "../core/voicePipelines";

/**
 * Settings for the agent: the voice pipeline, the language it replies in, transcript
 * translation, and early-access overrides. Each field is optional. Omit one, or leave a string
 * empty, to keep its default.
 *
 * The voice fields (`voicePipeline`, `replyLanguage`, `subtitlesTranslateTo`) work on every
 * account. The rest are early access: only read for models LemonSlice has enabled on your
 * account, so ask us for the guide before setting them.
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
   * Session type, e.g. "anime". The backend can keep its own prompts per type and uses them for
   * the call. Omit for the default; a type the backend does not know also gets the default.
   */
  type?: string;
  /** Agent-specific action rules. */
  redirects?: Record<string, unknown>[];
  /**
   * Voice pipeline for the call: cascaded (STT, LLM, TTS) or realtime (speech to speech), with
   * each model one of `VOICE_PIPELINE_MODELS`. Omit for the default pipeline. A pick in the debug
   * menu (`allowVoicePipelinePick`) wins.
   */
  voicePipeline?: VoicePipeline;
  /**
   * The language the agent always replies in, a BCP 47 tag such as "ja" or "zh-Hans", whatever the
   * visitor speaks. "auto" or omitted: the agent replies in the visitor's language. Live 3 has no
   * auto: it needs one of `LIVE_3_LANGUAGES`. A pick in the debug menu (`allowVoicePipelinePick`)
   * wins.
   */
  replyLanguage?: string;
  /**
   * Translate the agent's transcript lines into this language, a BCP 47 tag such as "ja" or
   * "zh-Hans". Omit to leave them untranslated. A pick in the debug menu (`allowVoicePipelinePick`) wins.
   */
  subtitlesTranslateTo?: string;
  /** False leaves out LemonSlice's meta prompt (style, length, etc). Default true. */
  metaprompt?: boolean;
  /** False tells the agent not to say "um" and "uh". Cascaded pipelines only. Default true. */
  fillers?: boolean;
  /** The instruction the agent opens the call with. Default "Greet them briefly, in character." */
  greetingPrompt?: string;
  /** Any other override the backend reads. */
  [field: string]: unknown;
};

export type AvatarConfig = {
  /** System instructions for the avatar. Max 40000 characters. */
  prompt: string;
  /**
   * Fish Audio voice ID.
   * Omit to have LemonSlice pick a Fish voice that fits the image.
   */
  voiceId?: string;
  /** Public image URL. */
  agentImageUrl: string;
  /** Overrides the handler's `webhookUrl` for this visitor. */
  webhookUrl?: string;
  /** Settings for the agent: the voice pipeline, languages, and more. See `AgentOverrides`. */
  agentOverrides?: AgentOverrides;
};

const MAX_OVERRIDE_LENGTH = 40000;

// Named fields the backend reads as text, by the name they are sent under. Another kind of value
// would be ignored there without a word, so it is refused here.
const TEXT_OVERRIDES = new Set([
  "action_detector_prompt",
  "director_prompt",
  "action_description_suffix",
  "greeting_prompt",
  "lora",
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
   * `<LemonSliceCall>`) choose the pipeline and languages, in place of the room's `agentOverrides`. Off by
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
      aspect_ratio?: unknown;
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

    if (request.method === "GET") {
      if (configuredVoiceId) return Response.json({ voice_id: configuredVoiceId });
      const imageUrl =
        httpsImageUrl(new URL(request.url).searchParams.get("image_url")) ?? httpsImageUrl(agentImageUrl);
      return Response.json({ voice_id: imageUrl ? await matchedVoice(apiKey, matchUrl, imageUrl) : null });
    }

    const voiceId = requestedVoiceId ?? configuredVoiceId ?? undefined;
    const sessionWebhookUrl = config.webhookUrl ?? webhookUrl;
    const agentNameOverride = livekitAgentNameOverride?.trim();
    // The voice fields are checked here and the debug menu's pick replaces them; every other
    // field is forwarded as it is.
    const {
      voicePipeline: configuredPipeline,
      replyLanguage: configuredReplyLanguage,
      subtitlesTranslateTo: configuredSubtitles,
      ...otherOverrides
    } = config.agentOverrides ?? {};
    const overrides = agentOverridesBody(otherOverrides);
    if (overrides && "error" in overrides) {
      return Response.json({ error: overrides.error }, { status: 400 });
    }
    const pipeline = voicePipelineFor(
      allowVoicePipelinePick ? browser?.voice_pipeline : undefined,
      configuredPipeline,
    );
    if (pipeline && "error" in pipeline) {
      return Response.json({ error: pipeline.error }, { status: 400 });
    }
    const subtitles = languageFor(
      allowVoicePipelinePick ? browser?.subtitles_translate_to : undefined,
      configuredSubtitles,
      ["subtitles_translate_to", "agentOverrides.subtitlesTranslateTo", "off"],
    );
    if (subtitles && "error" in subtitles) {
      return Response.json({ error: subtitles.error }, { status: 400 });
    }
    const replyLanguage = languageFor(
      allowVoicePipelinePick ? browser?.reply_language : undefined,
      configuredReplyLanguage,
      ["reply_language", "agentOverrides.replyLanguage", "auto"],
    );
    if (replyLanguage && "error" in replyLanguage) {
      return Response.json({ error: replyLanguage.error }, { status: 400 });
    }
    if (isLive3(pipeline?.pipeline) && !isLive3Language(replyLanguage?.tag)) {
      const got = replyLanguage?.tag ? `"${replyLanguage.tag}" is not supported` : "must be set";
      return Response.json(
        { error: `agentOverrides.replyLanguage ${got} with Live 3. Choose one of: ${LIVE_3_LANGUAGES.join(", ")}` },
        { status: 400 },
      );
    }
    if (
      pipeline?.pipeline.type === "realtime" &&
      pipeline.pipeline.model === REALTIME_1_MINI &&
      (requestedModel === "roleplay" || requestedModel === "cwm-2")
    ) {
      return Response.json(
        { error: `${REALTIME_1_MINI} does not support Roleplay. Use Live 3 or a cascaded pipeline` },
        { status: 400 },
      );
    }
    // LemonSlice forwards only plain values in agent_overrides to the agent: the pipeline goes as
    // JSON, the languages as tags.
    const agentOverrides = {
      ...overrides?.agent_overrides,
      // The call UI sends the shape it draws, so it wins over the room's.
      ...(typeof browser?.aspect_ratio === "string" ? { aspect_ratio: browser.aspect_ratio } : {}),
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
    [configured, "agentOverrides.voicePipeline"],
  ] as const) {
    if (value == null) continue;
    const pipeline = parseVoicePipeline(value);
    if (!pipeline) return { error: `${name}: ${voicePipelineProblem(value)}` };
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
