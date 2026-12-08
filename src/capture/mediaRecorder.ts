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
const AUDIO_BITS_PER_SECOND = 128_000;

/** How long to wait for WebKit to start the recording's AudioContext. */
const AUDIO_CONTEXT_TIMEOUT_MS = 1_000;

/** WebM first, in every browser that can record it. MP4 is for older Safari, which can't. */
const MIME_CANDIDATES = [
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

/** Apple's engine: Safari, and the other iPhone/iPad browsers built on it. */
function isWebKit(): boolean {
  return typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc.";
}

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

type RecordedAudio = {
  track: MediaStreamTrack;
  /** `direct`: the received track itself. `webaudio`: passed through Web Audio first. */
  path: "direct" | "webaudio";
  release: () => void;
};

function directAudio(track: MediaStreamTrack): RecordedAudio {
  // Clones so stopping the recorder never touches playback.
  const clone = track.clone();
  return { track: clone, path: "direct", release: () => clone.stop() };
}

/**
 * WebKit's MediaRecorder garbles a stereo WebRTC track: 10 ms of sound, 10 ms of silence, over and
 * over.
 */
async function webKitAudio(track: MediaStreamTrack): Promise<RecordedAudio> {
  let ctx: AudioContext | null = null;
  const clone = track.clone();
  try {
    const c = new AudioContext({ sampleRate: 48_000 });
    ctx = c;
    if (c.state !== "running") {
      await Promise.race([c.resume(), new Promise((r) => setTimeout(r, AUDIO_CONTEXT_TIMEOUT_MS))]);
    }
    if ((c.state as AudioContextState) !== "running") throw new Error("AudioContext did not start");
    const source = c.createMediaStreamSource(new MediaStream([clone]));
    const out = c.createMediaStreamDestination();
    source.connect(out);
    // iOS interrupts the context when the page goes to the background or a phone call comes in.
    const resume = () => {
      if (document.visibilityState === "visible" && c.state !== "running" && c.state !== "closed") {
        c.resume().catch(() => {});
      }
    };
    c.addEventListener("statechange", resume);
    document.addEventListener("visibilitychange", resume);
    return {
      track: out.stream.getAudioTracks()[0]!,
      path: "webaudio",
      release: () => {
        c.removeEventListener("statechange", resume);
        document.removeEventListener("visibilitychange", resume);
        source.disconnect();
        clone.stop();
        c.close().catch(() => {});
      },
    };
  } catch {
    clone.stop();
    ctx?.close().catch(() => {});
    return directAudio(track);
  }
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
    const audio = isWebKit() ? await webKitAudio(tracks.audio) : directAudio(tracks.audio);
    return new AvatarMediaRecorder(mimeType, video, audio);
  }

  private constructor(
    private readonly mimeType: string,
    private readonly videoClone: MediaStreamTrack,
    private readonly audio: RecordedAudio,
  ) {
    this.recorder = new MediaRecorder(new MediaStream([videoClone, audio.track]), {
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

  get audioPath(): RecordedAudio["path"] {
    return this.audio.path;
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
        this.audio.release();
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
