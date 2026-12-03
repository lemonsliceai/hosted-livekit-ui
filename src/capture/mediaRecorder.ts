/**
 * Records the avatar's remote video and audio tracks exactly as this browser received them.
 * Both tracks go straight into one `MediaRecorder`, so they share WebRTC's own (lip-synced)
 * timestamps; no canvas or Web Audio in between, which run on their own clocks and drift.
 * Freezes, dropped frames and audio concealment from the visitor's network end up in the file.
 *
 * Same approach as web-app's `lib/hero-call-recording.ts`.
 */

/** Target short side. Best effort: falls back to the stream's own size if the browser can't scale. */
const SHORT_SIDE_PX = 360;
const VIDEO_BITS_PER_SECOND = 600_000;
const AUDIO_BITS_PER_SECOND = 64_000;

/** WebM first: Chrome/Firefox's WebM muxer is the mature path. MP4 is for Safari. */
const MIME_CANDIDATES = [
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

export function pickRecordingMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export type AvatarRecordingResult = {
  blob: Blob;
  /** Container type without codec params, e.g. `video/webm`. */
  contentType: string;
  extension: "mp4" | "webm";
  /** `performance.now()` when recording started; frame 0 of the file. */
  startedAt: number;
  durationMs: number;
  width: number | null;
  height: number | null;
};

/** Clone and ask the browser to scale the clone down. Scaling keeps frame timestamps. */
async function scaledVideoClone(track: MediaStreamTrack): Promise<MediaStreamTrack> {
  const clone = track.clone();
  const s = track.getSettings();
  const w = s.width ?? 0;
  const h = s.height ?? 0;
  const short = Math.min(w, h);
  if (short > SHORT_SIDE_PX) {
    const scale = SHORT_SIDE_PX / short;
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    try {
      await clone.applyConstraints({
        width: even(w * scale),
        height: even(h * scale),
        resizeMode: "crop-and-scale",
      } as MediaTrackConstraints);
    } catch {
      /* not supported for remote tracks in this browser: keep native size */
    }
  }
  return clone;
}

export class AvatarMediaRecorder {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private stopPromise: Promise<AvatarRecordingResult | null> | null = null;
  readonly startedAt: number;

  static async start(tracks: {
    video: MediaStreamTrack;
    audio: MediaStreamTrack;
  }): Promise<AvatarMediaRecorder> {
    const mimeType = pickRecordingMimeType();
    if (!mimeType) throw new Error("No supported MediaRecorder type");
    const video = await scaledVideoClone(tracks.video);
    // Clones so stopping the recorder never touches playback.
    const audio = tracks.audio.clone();
    return new AvatarMediaRecorder(mimeType, video, audio);
  }

  private constructor(
    private readonly mimeType: string,
    private readonly videoClone: MediaStreamTrack,
    private readonly audioClone: MediaStreamTrack,
  ) {
    this.recorder = new MediaRecorder(new MediaStream([videoClone, audioClone]), {
      mimeType,
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    this.startedAt = performance.now();
    // Timeslice so the encoder hands data over as it goes instead of one huge flush at stop.
    this.recorder.start(1000);
  }

  stop(): Promise<AvatarRecordingResult | null> {
    if (this.stopPromise) return this.stopPromise;
    const s = this.videoClone.getSettings();
    const width = s.width ?? null;
    const height = s.height ?? null;
    this.stopPromise = new Promise((resolve) => {
      const durationMs = performance.now() - this.startedAt;
      const finish = () => {
        this.videoClone.stop();
        this.audioClone.stop();
        if (this.chunks.length === 0) {
          resolve(null);
          return;
        }
        const contentType = this.mimeType.split(";")[0]!.trim();
        resolve({
          blob: new Blob(this.chunks, { type: contentType }),
          contentType,
          extension: contentType === "video/mp4" ? "mp4" : "webm",
          startedAt: this.startedAt,
          durationMs,
          width,
          height,
        });
      };
      if (this.recorder.state === "inactive") {
        finish();
        return;
      }
      this.recorder.addEventListener("stop", finish, { once: true });
      try {
        this.recorder.stop();
      } catch {
        finish();
      }
    });
    return this.stopPromise;
  }
}
