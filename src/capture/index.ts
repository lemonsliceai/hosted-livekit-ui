// Call capture: recording + WebRTC stats for debugging call quality. Kept apart from the
// rest of the package so upstream merges stay clean; the only hooks are the `capture` prop on
// `LemonSliceCall` and the re-export in `src/index.ts`.

export { CallCaptureBridge, type CallCaptureOptions } from "./CallCaptureBridge";
export {
  CallCaptureSession,
  CALL_CAPTURE_VERSION,
  findStalls,
  isCallCaptureSupported,
  type CallCapture,
  type CallCaptureStats,
  type CaptureEvent,
  type CaptureFrames,
  type CaptureStall,
  type CaptureSummary,
} from "./callCapture";
export { type AvatarRecordingResult } from "./mediaRecorder";
export { type MicRecordingResult } from "./micRecorder";
export { type StatsSample, type IntervalStats } from "./rtcStats";
