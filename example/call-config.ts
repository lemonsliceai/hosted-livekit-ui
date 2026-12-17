import type { AgentOverrides } from "@lemonslice/hosted-call/server";

// Update this file to customize the session (including agent image, dialogue prompt, etc)

// Public PNG/JPG of the character, used as the reference image for the video.
export const AGENT_IMAGE_URL =
  "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/image-GWtrBABzAKQUQW1END8bNe8ohJwkvQ.png";


// Fish Audio voice id.
export const VOICE_ID = "0984f8581bbb4e5e980a990abb865874";

// Character description for the avatar.
// On Roleplay calls, the director infers the character's name, pronouns, scene, and look
// from the first 800 characters, so state them up front.
// A meta_prompt is added to the CHARACTER_PROMPT to turn it into a Facetime conversation
// (style, length, etc).
export const CHARACTER_PROMPT =
  "You are June, a small-town baker who moved to the city after calling off your wedding. " +
  "You’re warm, quietly stubborn. Remember little details, tell embarrassing stories about " +
  "yourself, and occasionally surprise the user with blunt advice.";

// Settings for the agent. Every field is forwarded to it. With the Debug picker on, the picker
// starts on voicePipeline, replyLanguage and subtitlesTranslateTo, and sends whatever it shows.
export const AGENT_OVERRIDES: AgentOverrides = {
  // Models must be from VOICE_PIPELINE_MODELS (exported from "@lemonslice/hosted-call/server").
  // Voice settings go next to the voice's model, e.g. tts: { model: "fishaudio/drama-3", speed: 1.1 }.
  // See "Voice settings" in the README for all of them.
  // voicePipeline: {
  //   type: "cascaded", // speech to text, then LLM, then text to speech
  //   stt: { model: "assemblyai/assemblyai-stt-3-7-realtime-agent" }, // detects the visitor's language
  //   // stt: { model: "deepgram/flux-general-multi" }, // also detects the visitor's language
  //   llm: { model: "google/gemma-4-31b-it" },
  //   // llm: { model: "qwen/qwen3.6-flash" }, // through OpenRouter
  //   // llm: { model: "qwen/qwen3.8-flash" }, // through OpenRouter
  //   tts: { model: "fishaudio/drama-3" },
  //   // tts: { model: "fishaudio/s3-pro" },
  //   // tts: { model: "fishaudio/s2.1-pro" },
  // },
  // Or realtime speech to speech:
  // voicePipeline: { type: "realtime", model: "fishaudio/live-3" },
  voicePipeline: { type: "realtime", model: "fishaudio/realtime-1-mini" }, // not on Roleplay

  // "auto": the agent replies in whatever language the visitor speaks. A language tag forces it
  // to always reply in that language, whatever the visitor says. Live 3 has no auto and needs one of:
  // "en", "zh", "ja", "es", "pt", "fr", "de", "ko". Without one the call is refused (400).
  replyLanguage: "auto",
  // replyLanguage: "ja",

  // Translate the agent's transcript and action captions into this language. Empty leaves them
  // untranslated. Any BCP 47 tag works; these are the ones the Debug picker offers (also for
  // replyLanguage): "ja", "en", "zh-Hans", "zh-Hant", "ko", "es", "pt", "id", "vi", "th", "ru", "my", "fil"
  subtitlesTranslateTo: "en",
  // subtitlesTranslateTo: "ja",

  // Roleplay only. Customize backend prompts. Empty keeps the backend's defaults.
  // See call-config-examples.ts for examples. Each is capped at 40,000 characters.
  // Used to detect if a user is requesting an action. Yes/no question scored against each
  // user line.
  actionDetectorPrompt: "",
  // Director system prompt. This is the system-prompt for the LLM that describes the action based on the user's input.
  // The description it generates is cut at 800 characters.
  directorPrompt: "",
  // Appended to every action description. Used to provide consistent guidance across all actions.
  // Cut at 800 characters. Description + suffix is cut at 1,600.
  actionDescriptionSuffix: "",
};

// Roleplay only. Suggestions for actions. Empty shows none.
// { label, chatMessage?, turns?, sticky?, image?, roleplayPrompt? }: `label` is on the pill and
// is sent as a chat message unless `chatMessage` is set. Then, `chatMessage` is sent instead.
// `turns` hides the pill after that many visitor messages (omit to keep it for the call).
// `sticky` keeps an action pill after a tap so it can be tapped again (by default it leaves).
// `image` makes it a scene change: the action ends on that public https image, which stays as
// the agent's reference. `roleplayPrompt` replaces the default scene clip prompt (scene pills only).
export const SUGGESTIONS = [
  { label: "Hug your pet cat.", chatMessage: "Hug your pet cat. Snuggle him close to your chest, and give him a kiss on the head." },
  { label: "Show me a dance move.", chatMessage: "Show me a dance move. Give me something playful with a twirl." },
  { label: "Give me a rose please.", chatMessage: "Give me a rose please. I will take the rose from your hand." },
];
