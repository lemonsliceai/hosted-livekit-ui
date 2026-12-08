"use client";

import { useRoomContext } from "@livekit/components-react";
import { useEffect, useRef } from "react";
import type { Room } from "livekit-client";
import { CallCaptureSession, isCallCaptureSupported, type CallCapture } from "./callCapture";

export type CallCaptureOptions = {
  /** Called once per call with its LemonSlice session id, as soon as the room is connecting. */
  onSessionStart?: (sessionId: string) => void;
  /**
   * Gets the finished capture after hangup, to upload. The page must stay open until this
   * settles; a capture is lost if the tab closes first. Omit to capture nothing.
   */
  onCapture?: (capture: CallCapture) => void | Promise<void>;
  /** Record the avatar's audio and video. Default true; false keeps stats only. */
  record?: boolean;
  /**
   * Also record the visitor's microphone, as separate audio.
   */
  recordMic?: boolean;
};

/**
 * Live captures by session id. An unmount doesn't finish its capture straight away: React
 * StrictMode (Next dev) unmounts and remounts every effect once, and the remount picks the same
 * capture back up. Only an unmount that isn't followed by a remount finishes it.
 */
const live = new Map<string, { session: CallCaptureSession; room: Room; finishTimer: ReturnType<typeof setTimeout> | null }>();
const FINISH_DELAY_MS = 250;
const announced = new Set<string>();

/**
 * Captures one call connection. Mount under `LiveKitRoom` keyed by session id, only while
 * connected; unmounting finishes the capture and hands it to `onCapture`.
 */
export function CallCaptureBridge({ sessionId, options }: { sessionId: string; options: CallCaptureOptions }) {
  const room = useRoomContext();
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Once per session id: StrictMode's remount doesn't announce it twice.
  useEffect(() => {
    if (announced.has(sessionId)) return;
    announced.add(sessionId);
    optionsRef.current.onSessionStart?.(sessionId);
  }, [sessionId]);

  const capturing = Boolean(options.onCapture);
  useEffect(() => {
    if (!capturing || !isCallCaptureSupported()) return;
    let entry = live.get(sessionId);
    if (entry && entry.room === room) {
      if (entry.finishTimer) clearTimeout(entry.finishTimer);
      entry.finishTimer = null;
    } else {
      entry = {
        session: new CallCaptureSession(room, sessionId, {
          record: optionsRef.current.record,
          recordMic: optionsRef.current.recordMic,
        }),
        room,
        finishTimer: null,
      };
      live.set(sessionId, entry);
    }
    const current = entry;
    return () => {
      current.finishTimer = setTimeout(() => {
        if (live.get(sessionId) === current) live.delete(sessionId);
        void current.session
          .finish()
          .then((capture) => optionsRef.current.onCapture?.(capture))
          .catch((error: unknown) => console.warn("[lemonslice] call capture failed:", error));
      }, FINISH_DELAY_MS);
    };
  }, [room, sessionId, capturing]);

  return null;
}
