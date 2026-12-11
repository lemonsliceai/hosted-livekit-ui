import { createRoomHandler } from "@lemonslice/hosted-call/server";
import {
  AGENT_IMAGE_URL,
  AGENT_OVERRIDES,
  CHARACTER_PROMPT,
  REPLY_LANGUAGE,
  TRANSLATE_TO,
  VOICE_ID,
  VOICE_PIPELINE,
} from "../../../../call-config";

// Demo stand-in for your backend.
//
// The session config is the constants in ../../../../call-config.ts.
// Use `authorize` to check your own user session before letting a visitor start a call.
const handler = createRoomHandler({
  apiKey: process.env.LEMONSLICE_API_KEY ?? "",
  lemonSliceUrl: process.env.LEMONSLICE_API_URL ?? "https://lemonslice.com/api/liveai/rooms",
  room: {
    prompt: CHARACTER_PROMPT,
    voiceId: VOICE_ID,
    agentImageUrl: AGENT_IMAGE_URL,
    agentOverrides: AGENT_OVERRIDES,
    voicePipeline: VOICE_PIPELINE,
    subtitles: { translateTo: TRANSLATE_TO },
    replyLanguage: REPLY_LANGUAGE,
  },
  webhookUrl: process.env.WEBHOOK_URL,
  livekitAgentNameOverride: process.env.LEMONSLICE_LIVEKIT_AGENT_NAME,
  // Debug: accept the call setup's voice pipeline pick. Same switch as the picker on the page.
  allowVoicePipelinePick: process.env.NEXT_PUBLIC_VOICE_PIPELINE_PICKER === "1",

  // Per-visitor config instead of constants:
  //
  // room: async (request) => {
  //   const user = await getUser(request);
  //   return { prompt: promptFor(user), voiceId: user.voiceId, agentImageUrl: user.imageUrl };
  // },
});

export { handler as GET, handler as POST };
