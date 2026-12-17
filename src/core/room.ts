// Avoid editing

import { supportsVP9 } from "livekit-client";
import type { VoicePipeline } from "./voicePipelines";

export type RoomConnection = {
  /** LiveKit token. */
  token: string;
  /** LiveKit server URL. */
  serverUrl: string;
  /** LemonSlice session ID. */
  sessionId: string | null;
};

export type StartCallOptions = {
  /** Fish Audio voice ID selected by the visitor. Omit it to use the suggested voice. */
  voiceId?: string;
  /** LemonSlice avatar model for this call. */
  model?: "cwm-1-lite" | "cwm-1" | "roleplay" | "none";
  /** Shape of the avatar video. */
  aspectRatio?: "2x3" | "9x16";
  /** Edited image to use instead of the server's configured image. */
  agentImageUrl?: string;
  /** Voice pipeline picked in the call setup. Omit for the room's pipeline. */
  voicePipeline?: VoicePipeline;
  /** Subtitle language picked in the call setup (BCP 47), or "off". Omit for the room's. */
  subtitlesTranslateTo?: string;
  /** Reply language picked in the call setup (BCP 47), or "auto". Omit for the room's. */
  replyLanguage?: string;
};

export type RoomRequest = {
  /** Route on customer's backend that wraps `createRoomHandler`. */
  startCallUrl: string;
};

/**
 * Send an API request to customer's backend for user auth,
 * DB queries, and sending the LemonSlice request.
 */
export async function createRoom(
  {
    startCallUrl,
    voiceId,
    model,
    aspectRatio,
    agentImageUrl,
    voicePipeline,
    subtitlesTranslateTo,
    replyLanguage,
  }: RoomRequest & StartCallOptions,
  signal?: AbortSignal,
): Promise<RoomConnection> {
  const response = await fetch(startCallUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      supports_vp9: supportsVP9(),
      ...(voiceId ? { voice_id: voiceId } : {}),
      ...(model ? { model } : {}),
      ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
      ...(agentImageUrl ? { agent_image_url: agentImageUrl } : {}),
      ...(voicePipeline ? { voice_pipeline: voicePipeline } : {}),
      ...(subtitlesTranslateTo ? { subtitles_translate_to: subtitlesTranslateTo } : {}),
      ...(replyLanguage ? { reply_language: replyLanguage } : {}),
    }),
    signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Room request failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }

  const data = (await response.json()) as {
    token?: string;
    room_url?: string;
    session_id?: string;
  };
  if (!data.token || !data.room_url) {
    throw new Error("Room response is missing token or room_url");
  }
  return { token: data.token, serverUrl: data.room_url, sessionId: data.session_id ?? null };
}
