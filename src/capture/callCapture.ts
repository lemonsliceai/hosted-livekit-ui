/**
 * Captures one call as the visitor experienced it, for debugging stutters, freezes, audio jumps and A/V drift
 */

import {
  RoomEvent,
  Track,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  type TrackPublication,
} from "livekit-client";
import { AvatarMediaRecorder, pickRecordingMimeType, type AvatarRecordingResult } from "./mediaRecorder";
import { MicRecorder, pickMicMimeType, type MicRecordingResult } from "./micRecorder";
import {
  deriveInterval,
  readInbound,
  readMicOutbound,
  readTransport,
  type StatsSample,
} from "./rtcStats";

export const CALL_CAPTURE_VERSION = 1;

const STATS_INTERVAL_MS = 1000;
const ATTACH_POLL_MS = 200;
/** ~66 minutes at 30 fps. Later frames are counted but not stored. */
const MAX_FRAMES = 120_000;
const MAX_EVENTS = 5_000;
const FINAL_STATS_TIMEOUT_MS = 1500;
/** Files per call: one, plus one each time the browser swaps the microphone track. */
const MAX_MIC_RECORDINGS = 20;

export type CaptureEvent = { t: number; type: string } & Record<string, unknown>;

export type CaptureFrames = {
  /** Presentation time, ms since capture start. */
  t: number[];
  /** Media time of the frame, seconds (RTP-derived). */
  mediaTime: number[];
  /** Browser's running count of presented frames; a jump > 1 means frames were never shown. */
  presented: number[];
  /** When the frame's last packet arrived, ms since capture start (Chrome, WebRTC only). */
  received?: number[];
  /** RTP timestamp, 90 kHz (Chrome, WebRTC only). */
  rtp?: number[];
  /** Frames presented but not stored after `MAX_FRAMES`. */
  truncated: number;
};

export type CaptureStall = {
  /** Start of the gap: the last frame before it, ms since capture start. */
  t: number;
  gapMs: number;
  /** Frames the browser counted as presented across the gap minus one (frames never shown). */
  skippedFrames: number;
  /** Media time advanced across the gap, ms. Far more than `gapMs`: playback jumped ahead. */
  mediaAdvanceMs: number;
};

export type CallCaptureStats = {
  version: number;
  sessionId: string;
  roomName: string | null;
  agentIdentity: string | null;
  clock: {
    /** Epoch ms of capture start (t = 0). */
    startedAtEpochMs: number;
    endedAtEpochMs: number;
  };
  recording: {
    /** Capture time of the recording's first frame. */
    offsetMs: number;
    durationMs: number;
    contentType: string;
    bytes: number;
    width: number | null;
    height: number | null;
  } | null;
  /** The visitor's microphone, in order. */
  mic: {
    /** Capture time of the file's start. */
    offsetMs: number;
    durationMs: number;
    contentType: string;
    bytes: number;
  }[];
  client: Record<string, unknown>;
  server: Record<string, unknown> | null;
  summary: CaptureSummary;
  stalls: CaptureStall[];
  samples: StatsSample[];
  frames: CaptureFrames;
  events: CaptureEvent[];
};

export type CaptureSummary = {
  durationMs: number;
  framesPresented: number;
  presentedFps: number | null;
  /** On-screen gaps between presented frames (see `stalls`). */
  stallCount: number;
  stallTotalMs: number;
  maxStallMs: number;
  /** Browser-detected freezes (WebRTC `freezeCount`). */
  freezeCount: number | null;
  freezeTotalMs: number | null;
  framesDropped: number | null;
  videoPacketLossPct: number | null;
  audioPacketLossPct: number | null;
  audioConcealedMs: number | null;
  audioConcealmentEvents: number | null;
  avOffsetMedianMs: number | null;
  avOffsetMaxAbsMs: number | null;
  rttMedianMs: number | null;
  rttMaxMs: number | null;
  reconnects: number;
  candidateType: string | null;
  protocol: string | null;
  relayProtocol: string | null;
  /** Visitor's address on the selected ICE pair: their public IP when srflx/prflx, else a host/mDNS name. */
  iceLocalAddress: string | null;
  /** The LiveKit media server (or TURN relay) the media came from. */
  iceRemoteAddress: string | null;
  codec: string | null;
  decoder: string | null;
  maxResolution: string | null;
};

export type CallCapture = {
  sessionId: string;
  stats: CallCaptureStats;
  /** Null when the browser can't record or no media arrived. */
  recording: AvatarRecordingResult | null;
  /** The visitor's microphone */
  mic: MicRecordingResult[];
};

type VideoFrameMeta = {
  presentationTime: number;
  expectedDisplayTime: number;
  mediaTime: number;
  presentedFrames: number;
  receiveTime?: number;
  rtpTimestamp?: number;
};
type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: VideoFrameMeta) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export function isCallCaptureSupported(): boolean {
  return typeof window !== "undefined" && typeof RTCPeerConnection !== "undefined";
}

export class CallCaptureSession {
  private readonly t0 = performance.now();
  private readonly samples: StatsSample[] = [];
  private readonly events: CaptureEvent[] = [];
  private readonly frames: CaptureFrames = { t: [], mediaTime: [], presented: [], truncated: 0 };
  private readonly cleanups: (() => void)[] = [];
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private attachTimer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private stopped = false;
  private recorder: Promise<AvatarMediaRecorder | null> | null = null;
  private readonly mics: MicRecorder[] = [];
  private micFailed = false;
  private videoEl: RvfcVideo | null = null;
  private detachVideoEl: (() => void) | null = null;
  private agentSpeaking = false;
  private reconnects = 0;
  private finishPromise: Promise<CallCapture> | null = null;

  constructor(
    private readonly room: Room,
    private readonly sessionId: string,
    private readonly options: { record?: boolean; recordMic?: boolean } = {},
  ) {
    this.event("capture_start", { recordingSupported: pickRecordingMimeType() != null });
    this.listen();
    this.statsTimer = setInterval(() => {
      this.attachMic();
      void this.sample();
    }, STATS_INTERVAL_MS);
    this.attachTimer = setInterval(() => this.attach(), ATTACH_POLL_MS);
    this.attach();
    this.attachMic();
  }

  private now(): number {
    return Math.round((performance.now() - this.t0) * 10) / 10;
  }

  private rel(ts: number): number {
    return Math.round((ts - this.t0) * 10) / 10;
  }

  private event(type: string, data: Record<string, unknown> = {}) {
    if (this.events.length >= MAX_EVENTS) return;
    this.events.push({ t: this.now(), type, ...data });
  }

  private isAgent(p: Participant | undefined): boolean {
    return Boolean(p && p.identity !== this.room.localParticipant.identity);
  }

  private agentTracks(): { video?: RemoteTrack; audio?: RemoteTrack; agent?: RemoteParticipant } {
    for (const p of this.room.remoteParticipants.values()) {
      let video: RemoteTrack | undefined;
      let audio: RemoteTrack | undefined;
      for (const pub of p.trackPublications.values()) {
        const track = pub.track;
        if (!track) continue;
        if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera) video ??= track;
        else if (pub.kind === Track.Kind.Audio) audio ??= track;
      }
      if (video || audio) return { video, audio, agent: p };
    }
    return {};
  }

  private listen() {
    const room = this.room;
    const on = <E extends RoomEvent>(e: E, fn: (...args: any[]) => void) => {
      room.on(e, fn as never);
      this.cleanups.push(() => room.off(e, fn as never));
    };
    const pubInfo = (pub: TrackPublication | undefined, p?: Participant) => ({
      kind: pub?.kind,
      source: pub?.source,
      who: p ? (this.isAgent(p) ? "agent" : "local") : undefined,
    });

    on(RoomEvent.Reconnecting, () => {
      this.reconnects += 1;
      this.event("reconnecting");
    });
    on(RoomEvent.Reconnected, () => this.event("reconnected"));
    on(RoomEvent.SignalReconnecting, () => this.event("signal_reconnecting"));
    on(RoomEvent.Disconnected, (reason?: unknown) => this.event("disconnected", { reason }));
    on(RoomEvent.ConnectionStateChanged, (state: string) => this.event("connection_state", { state }));
    on(RoomEvent.ConnectionQualityChanged, (quality: string, p: Participant) =>
      this.event("connection_quality", { quality, who: this.isAgent(p) ? "agent" : "local" }),
    );
    on(RoomEvent.TrackSubscribed, (_t: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
      this.event("track_subscribed", pubInfo(pub, p));
      this.attach();
    });
    on(RoomEvent.TrackUnsubscribed, (_t: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) =>
      this.event("track_unsubscribed", pubInfo(pub, p)),
    );
    on(RoomEvent.TrackSubscriptionFailed, (sid: string) => this.event("track_subscription_failed", { sid }));
    on(RoomEvent.LocalTrackPublished, () => this.attachMic());
    on(RoomEvent.TrackMuted, (pub: TrackPublication, p: Participant) => this.event("track_muted", pubInfo(pub, p)));
    on(RoomEvent.TrackUnmuted, (pub: TrackPublication, p: Participant) =>
      this.event("track_unmuted", pubInfo(pub, p)),
    );
    on(RoomEvent.TrackStreamStateChanged, (pub: RemoteTrackPublication, state: string, p: RemoteParticipant) =>
      this.event("track_stream_state", { ...pubInfo(pub, p), state }),
    );
    on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      const speaking = speakers.some((s) => this.isAgent(s));
      if (speaking !== this.agentSpeaking) {
        this.agentSpeaking = speaking;
        this.event(speaking ? "agent_speaking_start" : "agent_speaking_end");
      }
      this.event("active_speakers", { local: speakers.some((s) => !this.isAgent(s)), agent: speaking });
    });
    on(RoomEvent.MediaDevicesError, (e: Error) => this.event("media_devices_error", { message: e?.message }));

    const onVisibility = () => this.event("visibility", { state: document.visibilityState });
    const onOnline = () => this.event("online");
    const onOffline = () => this.event("offline");
    const onPageHide = () => this.event("pagehide");
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("pagehide", onPageHide);
    this.cleanups.push(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("pagehide", onPageHide);
    });

    const conn = networkConnection();
    if (conn?.addEventListener) {
      const onConn = () => this.event("network_change", networkInfo() ?? {});
      conn.addEventListener("change", onConn);
      this.cleanups.push(() => conn.removeEventListener?.("change", onConn));
    }
  }

  /** Starts the recorder and frame timing once the avatar's tracks and video element exist. */
  private attach() {
    if (this.stopped) return;
    const { video, audio } = this.agentTracks();
    const el = (video?.attachedElements.find((e) => e instanceof HTMLVideoElement) ?? null) as RvfcVideo | null;
    if (el && el !== this.videoEl) this.watchVideoElement(el);

    if (this.options.record !== false && !this.recorder && video && audio && el) {
      const v = video.mediaStreamTrack;
      const a = audio.mediaStreamTrack;
      const hasFrame = el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && el.videoWidth > 0;
      if (hasFrame && v.readyState === "live" && a.readyState === "live" && pickRecordingMimeType()) {
        this.recorder = AvatarMediaRecorder.start({ video: v, audio: a }).then(
          (r) => {
            this.event("recording_start", { audioPath: r.audioPath });
            return r;
          },
          (e: unknown) => {
            this.event("recording_error", { message: e instanceof Error ? e.message : String(e) });
            return null;
          },
        );
      }
    }
    const done = (this.recorder || this.options.record === false || !pickRecordingMimeType()) && this.videoEl;
    if (done && this.attachTimer) {
      clearInterval(this.attachTimer);
      this.attachTimer = null;
    }
  }

  /** Records the microphone track, and the new one whenever LiveKit or the browser replaces it. */
  private attachMic() {
    if (this.stopped || !this.options.recordMic || this.micFailed || this.mics.length >= MAX_MIC_RECORDINGS) return;
    const track = this.room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
    if (!track || track.readyState !== "live" || this.mics[this.mics.length - 1]?.track === track) return;
    const mimeType = pickMicMimeType();
    try {
      if (!mimeType) throw new Error("No supported MediaRecorder audio type");
      this.mics.push(new MicRecorder(track, mimeType));
      this.event("mic_recording_start", { index: this.mics.length });
    } catch (e) {
      this.micFailed = true;
      this.event("mic_recording_error", { message: e instanceof Error ? e.message : String(e) });
    }
  }

  private watchVideoElement(el: RvfcVideo) {
    this.detachVideoEl?.();
    this.videoEl = el;
    this.event("video_element", { width: el.videoWidth, height: el.videoHeight });

    let handle: number | null = null;
    let active = true;
    const onFrame = (_now: number, meta: VideoFrameMeta) => {
      if (!active) return;
      this.recordFrame(meta);
      handle = el.requestVideoFrameCallback!(onFrame);
    };
    if (typeof el.requestVideoFrameCallback === "function") {
      handle = el.requestVideoFrameCallback(onFrame);
    } else {
      this.event("frame_timing_unsupported");
    }

    const mediaEvents = ["waiting", "stalled", "pause", "play", "playing", "resize", "ended", "emptied"] as const;
    const onMedia = (e: Event) =>
      this.event(`video_${e.type}`, e.type === "resize" ? { width: el.videoWidth, height: el.videoHeight } : {});
    for (const m of mediaEvents) el.addEventListener(m, onMedia);

    this.detachVideoEl = () => {
      active = false;
      if (handle != null) el.cancelVideoFrameCallback?.(handle);
      for (const m of mediaEvents) el.removeEventListener(m, onMedia);
    };
  }

  private recordFrame(meta: VideoFrameMeta) {
    const f = this.frames;
    if (f.t.length >= MAX_FRAMES) {
      f.truncated += 1;
      return;
    }
    f.t.push(this.rel(meta.presentationTime));
    f.mediaTime.push(Math.round(meta.mediaTime * 1000) / 1000);
    f.presented.push(meta.presentedFrames);
    if (meta.receiveTime != null) (f.received ??= []).push(this.rel(meta.receiveTime));
    if (meta.rtpTimestamp != null) (f.rtp ??= []).push(meta.rtpTimestamp);
  }

  private async sample(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const { video, audio } = this.agentTracks();
      const mic = this.room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
      const [vr, ar, mr] = await Promise.all([
        video?.getRTCStatsReport().catch(() => undefined),
        audio?.getRTCStatsReport().catch(() => undefined),
        mic?.getRTCStatsReport().catch(() => undefined),
      ]);
      if (!vr && !ar && !mr) return;
      const s: StatsSample = { t: this.now() };
      if (vr) s.video = readInbound(vr, "video");
      if (ar) s.audio = readInbound(ar, "audio");
      const netReport = vr ?? ar;
      if (netReport) s.net = readTransport(netReport);
      if (mr) s.mic = readMicOutbound(mr);
      s.d = deriveInterval(s, this.samples[this.samples.length - 1]);
      this.samples.push(s);
    } finally {
      this.polling = false;
    }
  }

  /** Stops everything and returns the capture. Safe to call more than once. */
  finish(): Promise<CallCapture> {
    this.finishPromise ??= this.doFinish();
    return this.finishPromise;
  }

  private async doFinish(): Promise<CallCapture> {
    this.event("capture_end");
    this.stopped = true;
    if (this.attachTimer) clearInterval(this.attachTimer);
    if (this.statsTimer) clearInterval(this.statsTimer);
    // One last sample while the peer connection may still be up.
    await Promise.race([this.waitAndSample(), sleep(FINAL_STATS_TIMEOUT_MS)]);
    this.detachVideoEl?.();
    for (const c of this.cleanups.splice(0)) c();

    const recorder = await this.recorder;
    const recording = recorder ? await recorder.stop() : null;
    const mic = (await Promise.all(this.mics.map((m) => m.stop().catch(() => null)))).filter((m) => m != null);
    const endedAt = performance.now();
    const stalls = findStalls(this.frames);
    const { agent } = this.agentTracks();

    const stats: CallCaptureStats = {
      version: CALL_CAPTURE_VERSION,
      sessionId: this.sessionId,
      roomName: this.room.name || null,
      agentIdentity: agent?.identity ?? null,
      clock: {
        startedAtEpochMs: Math.round(performance.timeOrigin + this.t0),
        endedAtEpochMs: Math.round(performance.timeOrigin + endedAt),
      },
      recording: recording
        ? {
            offsetMs: this.rel(recording.startedAt),
            durationMs: Math.round(recording.durationMs),
            contentType: recording.contentType,
            bytes: recording.blob.size,
            width: recording.width,
            height: recording.height,
          }
        : null,
      mic: mic.map((m) => ({
        offsetMs: this.rel(m.startedAt),
        durationMs: Math.round(m.durationMs),
        contentType: m.contentType,
        bytes: m.blob.size,
      })),
      client: clientInfo(),
      server: this.room.serverInfo ? { ...this.room.serverInfo } : null,
      summary: summarize(this.samples, this.frames, stalls, endedAt - this.t0, this.reconnects),
      stalls,
      samples: this.samples,
      frames: this.frames,
      events: this.events,
    };
    return { sessionId: this.sessionId, stats, recording, mic };
  }

  private async waitAndSample() {
    while (this.polling) await sleep(50);
    await this.sample();
  }
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/**
 * Gaps between presented frames well beyond the stream's normal cadence. The threshold scales
 * with the median frame interval so a 15 fps and a 30 fps stream are judged alike.
 */
export function findStalls(frames: CaptureFrames): CaptureStall[] {
  const { t, presented, mediaTime } = frames;
  if (t.length < 10) return [];
  const gaps: number[] = [];
  for (let i = 1; i < t.length; i++) gaps.push(t[i]! - t[i - 1]!);
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  const threshold = Math.max(150, median * 3.5);
  const out: CaptureStall[] = [];
  for (let i = 1; i < t.length; i++) {
    const gap = t[i]! - t[i - 1]!;
    if (gap < threshold) continue;
    out.push({
      t: t[i - 1]!,
      gapMs: Math.round(gap),
      skippedFrames: Math.max(0, presented[i]! - presented[i - 1]! - 1),
      mediaAdvanceMs: Math.round((mediaTime[i]! - mediaTime[i - 1]!) * 1000),
    });
  }
  return out;
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

function summarize(
  samples: StatsSample[],
  frames: CaptureFrames,
  stalls: CaptureStall[],
  durationMs: number,
  reconnects: number,
): CaptureSummary {
  const lastVideo = [...samples].reverse().find((s) => s.video)?.video;
  const lastAudio = [...samples].reverse().find((s) => s.audio)?.audio;
  const lastNet = [...samples].reverse().find((s) => s.net)?.net;
  const loss = (lost?: number, recv?: number) =>
    lost != null && recv != null && lost + recv > 0 ? Math.round((10000 * lost) / (lost + recv)) / 100 : null;
  const av = samples.map((s) => s.d?.avOffsetMs).filter((x): x is number => x != null);
  const rtt = samples.map((s) => s.d?.rttMs).filter((x): x is number => x != null);
  const rate =
    lastAudio?.totalSamplesReceived && lastAudio.totalSamplesDuration
      ? lastAudio.totalSamplesReceived / lastAudio.totalSamplesDuration
      : 48000;
  let maxW = 0;
  let maxH = 0;
  for (const s of samples) {
    const w = s.video?.frameWidth ?? 0;
    const h = s.video?.frameHeight ?? 0;
    if (w * h > maxW * maxH) [maxW, maxH] = [w, h];
  }
  const n = frames.t.length;
  const span = n > 1 ? frames.t[n - 1]! - frames.t[0]! : 0;

  return {
    durationMs: Math.round(durationMs),
    framesPresented: n + frames.truncated,
    presentedFps: span > 0 ? Math.round(((n - 1) / span) * 10000) / 10 : null,
    stallCount: stalls.length,
    stallTotalMs: stalls.reduce((a, s) => a + s.gapMs, 0),
    maxStallMs: stalls.reduce((a, s) => Math.max(a, s.gapMs), 0),
    freezeCount: lastVideo?.freezeCount ?? null,
    freezeTotalMs: lastVideo?.totalFreezesDuration != null ? Math.round(lastVideo.totalFreezesDuration * 1000) : null,
    framesDropped: lastVideo?.framesDropped ?? null,
    videoPacketLossPct: loss(lastVideo?.packetsLost, lastVideo?.packetsReceived),
    audioPacketLossPct: loss(lastAudio?.packetsLost, lastAudio?.packetsReceived),
    audioConcealedMs: lastAudio?.concealedSamples != null ? Math.round((lastAudio.concealedSamples / rate) * 1000) : null,
    audioConcealmentEvents: lastAudio?.concealmentEvents ?? null,
    avOffsetMedianMs: median(av),
    avOffsetMaxAbsMs: av.length ? Math.max(...av.map(Math.abs)) : null,
    rttMedianMs: median(rtt),
    rttMaxMs: rtt.length ? Math.max(...rtt) : null,
    reconnects,
    candidateType: (lastNet?.local?.candidateType as string | undefined) ?? null,
    protocol: (lastNet?.local?.protocol as string | undefined) ?? null,
    relayProtocol: (lastNet?.local?.relayProtocol as string | undefined) ?? null,
    iceLocalAddress: (lastNet?.local?.address as string | undefined) ?? null,
    iceRemoteAddress: (lastNet?.remote?.address as string | undefined) ?? null,
    codec: lastVideo?.codec ?? null,
    decoder: lastVideo?.decoderImplementation ?? null,
    maxResolution: maxW ? `${maxW}x${maxH}` : null,
  };
}

type NetworkInformationLike = EventTarget & {
  effectiveType?: string;
  type?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
};

function networkConnection(): NetworkInformationLike | undefined {
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
}

function networkInfo(): Record<string, unknown> | undefined {
  const c = networkConnection();
  if (!c) return undefined;
  return { effectiveType: c.effectiveType, type: c.type, downlinkMbps: c.downlink, rttMs: c.rtt, saveData: c.saveData };
}

function clientInfo(): Record<string, unknown> {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: unknown };
  return {
    userAgent: nav.userAgent,
    userAgentData: nav.userAgentData,
    platform: nav.platform,
    language: nav.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemoryGb: nav.deviceMemory,
    screen: { width: screen.width, height: screen.height, dpr: window.devicePixelRatio },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    network: networkInfo(),
    page: location.origin + location.pathname,
  };
}
