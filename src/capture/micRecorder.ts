/**
 * Records the visitor's microphone as it is sent to the call
 */

const AUDIO_BITS_PER_SECOND = 64_000;
const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

export type MicRecordingResult = {
  blob: Blob;
  contentType: string;
  extension: "mp4" | "webm";
  startedAt: number;
  durationMs: number;
};

export function pickMicMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export class MicRecorder {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private readonly ended: Promise<number>;
  readonly startedAt: number;

  constructor(
    readonly track: MediaStreamTrack,
    private readonly mimeType: string,
  ) {
    this.recorder = new MediaRecorder(new MediaStream([track]), {
      mimeType,
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    // Also fires by itself when the track ends (hangup, or the browser swapping the microphone).
    this.ended = new Promise((resolve) => {
      this.recorder.addEventListener("stop", () => resolve(performance.now()), { once: true });
    });
    this.startedAt = performance.now();
    this.recorder.start(1000);
  }

  async stop(): Promise<MicRecordingResult | null> {
    if (this.recorder.state !== "inactive") this.recorder.stop();
    const endedAt = await this.ended;
    if (this.chunks.length === 0) return null;
    const contentType = this.mimeType.split(";")[0]!.trim();
    return {
      blob: new Blob(this.chunks, { type: contentType }),
      contentType,
      extension: contentType === "audio/mp4" ? "mp4" : "webm",
      startedAt: this.startedAt,
      durationMs: endedAt - this.startedAt,
    };
  }
}
