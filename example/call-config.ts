import type { LemonSliceAspectRatio } from "@lemonslice/hosted-call";
import type { AgentOverrides } from "@lemonslice/hosted-call/server";

// Update this file to customize the session (including agent image, dialogue prompt, etc)

// Public PNG/JPG of the character, used as the reference image for the video.
export const AGENT_IMAGE_URL =
  "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/image-GWtrBABzAKQUQW1END8bNe8ohJwkvQ.png";


// Shape of the avatar video: "2x3", or "9x16" to fill more of a phone screen.
export const ASPECT_RATIO: LemonSliceAspectRatio = "2x3";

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
  // How the agent listens and speaks: "cascaded" or "realtime". Voice settings go next to the
  // voice's model; the values shown are the defaults. See "Voice settings" in the README for all of
  // them. A bad value ends the call with an `invalid_config` error, which the app does not show.
  voicePipeline: {
    type: "cascaded", // speech to text, then LLM, then text to speech
    stt: { model: "assemblyai/assemblyai-stt-3-7-realtime-agent" }, // or "deepgram/flux-general-multi"
    llm: { model: "google/gemma-4-31b-it" }, // or "qwen/qwen3.6-flash", "qwen/qwen3.8-flash"
    tts: {
      model: "fishaudio/drama-3", // or "fishaudio/s3-pro", "fishaudio/s2.1-pro"
      speed: 1, // 0.5 to 2
      volume: 0, // -20 to 20, in decibels
      temperature: 0.7, // 0 to 1. Higher is more varied, lower is steadier
    },
  },
  // Or realtime (speech to speech), with Live 3. Needs a replyLanguage below:
  // voicePipeline: {
  //   type: "realtime",
  //   model: "fishaudio/live-3",
  //   own_speech: "natural", // "quiet" turns off the agent's own "mm"s and breaths between replies
  //   answer_asides: false, // true also answers speech that was not meant for the agent
  // },
  // Or realtime with Realtime 1 Mini. English. Roleplay calls are refused (400), so take
  // "roleplay" out of `models` in app/page.tsx:
  // voicePipeline: {
  //   type: "realtime",
  //   model: "fishaudio/realtime-1-mini",
  //   eagerness: "auto", // "low" waits longer before answering
  //   backchannel_strength: 0, // 0 (off) to 10: listening sounds while the visitor talks
  // },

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

  // false leaves out our meta_prompt (style, length, etc), so only your CHARACTER_PROMPT sets them.
  // Then tell the agent that its text is read aloud, or it may write things like *smiles*.
  metaprompt: true,
  // false tells the agent not to say "um" and "uh". Cascaded only.
  fillers: true,
  // How the agent opens the call. Empty uses "Greet them briefly, in character."
  // Send a different one per call for more variety, e.g. "Open mid-thought, about your day."
  greetingPrompt: "",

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
