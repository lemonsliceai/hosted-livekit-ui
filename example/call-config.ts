import type { AgentOverrides } from "@lemonslice/hosted-call/server";

// Update this file to customize the session (including agent image, dialogue prompt, etc)

// Public PNG/JPG of the character, used as the reference image for the video.
export const AGENT_IMAGE_URL =
  "https://6ammc3n5zzf5ljnz.public.blob.vercel-storage.com/inf2-image-uploads/avatar-variant-DePAH3MwTMj1K6nLRp5vH5MmYSUU5i.jpg";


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

// Roleplay only. Customize backend prompts. Empty keeps the backend's defaults.
// See call-config-examples.ts for examples.
// Each is capped at 40,000 characters.
export const AGENT_OVERRIDES: AgentOverrides = {
  // LemonSlice avatar model for every call. The illustrated character uses the cartoon model.
  avatarModel: "cartoon",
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
// her reference. `roleplayPrompt` replaces the default scene clip prompt (scene pills only).
export const SUGGESTIONS = [
  { label: "Hug your pet cat.", chatMessage: "Hug your pet cat. Snuggle him close to your chest, and give him a kiss on the head." },
  { label: "Show me a dance move.", chatMessage: "Show me a dance move. Give me something playful with a twirl." },
  { label: "Give me a rose please.", chatMessage: "Give me a rose please. I will take the rose from your hand." },
];
