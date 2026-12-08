"use client";

/**
 * Call-quality capture for the demo page: after hangup, uploads the avatar recording, the
 * visitor's microphone and the WebRTC stats, then has the server combine both voices into one video
 */

import type { CallCapture, CallCaptureOptions } from "@lemonslice/hosted-call";

export const CALL_CAPTURE_UPLOAD_URL = "/api/lemonslice/call-capture";
export const CALL_CAPTURE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * The session's folder, `call-captures/<YYYY-MM-DD>/<HH>/<session_id>/` (call start, Pacific time). The
 * server names it when start-call registers the session; asked for as the call connects.
 */
const prefixes = new Map<string, Promise<string | null>>();

function lookUpPrefix(sessionId: string) {
  if (!prefixes.has(sessionId)) {
    prefixes.set(
      sessionId,
      fetch(`${CALL_CAPTURE_UPLOAD_URL}?session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ prefix?: string }>) : {}))
        .then((d: { prefix?: string }) => d.prefix ?? null)
        .catch(() => null),
    );
  }
  return prefixes.get(sessionId)!;
}

/** Same layout from the browser's own clock, in case the lookup failed. */
function localPrefix(sessionId: string, startedAtEpochMs: number) {
  const [date, hour] = pacificDateHour(new Date(startedAtEpochMs));
  return `call-captures/${date}/${hour}/${sessionId}/`;
}

/** `YYYY-MM-DD` and `HH` (00–23) of a moment in Pacific time (PST/PDT). */
function pacificDateHour(at: Date): [string, string] {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return [`${parts.year}-${parts.month}-${parts.day}`, parts.hour!];
}


/** Stats first: small, and the most useful part if the recording upload fails. */
export async function uploadCallCapture(capture: CallCapture): Promise<void> {
  const { sessionId, stats, recording, mic } = capture;
  if (!CALL_CAPTURE_SESSION_ID_RE.test(sessionId)) return;
  const { upload } = await import("@vercel/blob/client");
  const s = stats.summary;
  const prefix = (await lookUpPrefix(sessionId)) ?? localPrefix(sessionId, stats.clock.startedAtEpochMs);
  prefixes.delete(sessionId);

  let statsUploaded = false;
  try {
    const json = new Blob([JSON.stringify(stats)], { type: "application/json" });
    await upload(`${prefix}stats.json`, json, {
      access: "private",
      contentType: "application/json",
      handleUploadUrl: CALL_CAPTURE_UPLOAD_URL,
      clientPayload: JSON.stringify({ summary: s, recording: stats.recording, mic: stats.mic }),
    });
    statsUploaded = true;
  } catch (error) {
    console.warn("[lemonslice] call stats upload failed", error);
  }

  // Before the avatar recording: much smaller. mic.webm, then mic-2.webm... if the microphone changed.
  let micsUploaded = 0;
  for (const [i, m] of mic.entries()) {
    try {
      await upload(`${prefix}mic${i ? `-${i + 1}` : ""}.${m.extension}`, m.blob, {
        access: "private",
        contentType: m.contentType,
        handleUploadUrl: CALL_CAPTURE_UPLOAD_URL,
        multipart: m.blob.size > 8 * 1024 * 1024,
      });
      micsUploaded += 1;
    } catch (error) {
      console.warn("[lemonslice] microphone upload failed", error);
    }
  }

  if (!recording) return;
  try {
    await upload(`${prefix}recording.${recording.extension}`, recording.blob, {
      access: "private",
      contentType: recording.contentType,
      handleUploadUrl: CALL_CAPTURE_UPLOAD_URL,
      multipart: recording.blob.size > 8 * 1024 * 1024,
    });
  } catch (error) {
    console.warn("[lemonslice] call recording upload failed", error);
    return;
  }

  // Needs all three: the stats say how the files line up.
  if (!statsUploaded || !micsUploaded) return;
  try {
    const r = await fetch(`${CALL_CAPTURE_UPLOAD_URL}/combine`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
      keepalive: true,
    });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  } catch (error) {
    console.warn("[lemonslice] combining the recording failed", error);
  }
}

export function callCaptureOptions(onSessionStart?: (sessionId: string) => void): CallCaptureOptions {
  return {
    onSessionStart: (sessionId) => {
      console.info(`LemonSlice session_id: ${sessionId}`);
      void lookUpPrefix(sessionId);
      onSessionStart?.(sessionId);
    },
    onCapture: uploadCallCapture,
    recordMic: true,
  };
}
