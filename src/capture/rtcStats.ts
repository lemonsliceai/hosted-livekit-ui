/**
 * Picks the WebRTC stats that explain what the visitor saw and heard out of an `RTCStatsReport`.
 * Values are the browser's cumulative counters, unchanged; `deriveInterval` turns two samples
 * into per-second rates. Fields a browser doesn't report are left out.
 */

type Stat = Record<string, unknown>;
type Num = number | undefined;

const VIDEO_IN_FIELDS = [
  "packetsReceived",
  "packetsLost",
  "bytesReceived",
  "headerBytesReceived",
  "jitter",
  "framesReceived",
  "framesDecoded",
  "framesDropped",
  "framesRendered",
  "keyFramesDecoded",
  "framesAssembledFromMultiplePackets",
  "qpSum",
  "framesPerSecond",
  "frameWidth",
  "frameHeight",
  "freezeCount",
  "totalFreezesDuration",
  "pauseCount",
  "totalPausesDuration",
  "totalDecodeTime",
  "totalProcessingDelay",
  "totalAssemblyTime",
  "totalInterFrameDelay",
  "totalSquaredInterFrameDelay",
  "jitterBufferDelay",
  "jitterBufferTargetDelay",
  "jitterBufferMinimumDelay",
  "jitterBufferEmittedCount",
  "nackCount",
  "pliCount",
  "firCount",
  "retransmittedPacketsReceived",
  "estimatedPlayoutTimestamp",
  "lastPacketReceivedTimestamp",
] as const;

const AUDIO_IN_FIELDS = [
  "packetsReceived",
  "packetsLost",
  "packetsDiscarded",
  "bytesReceived",
  "jitter",
  "audioLevel",
  "totalAudioEnergy",
  "totalSamplesDuration",
  "totalSamplesReceived",
  "concealedSamples",
  "silentConcealedSamples",
  "concealmentEvents",
  "insertedSamplesForDeceleration",
  "removedSamplesForAcceleration",
  "jitterBufferDelay",
  "jitterBufferTargetDelay",
  "jitterBufferMinimumDelay",
  "jitterBufferEmittedCount",
  "fecPacketsReceived",
  "fecPacketsDiscarded",
  "nackCount",
  "estimatedPlayoutTimestamp",
  "lastPacketReceivedTimestamp",
  "totalPlayoutDelay",
  "totalSamplesCount",
] as const;

const CANDIDATE_PAIR_FIELDS = [
  "state",
  "currentRoundTripTime",
  "totalRoundTripTime",
  "responsesReceived",
  "availableIncomingBitrate",
  "availableOutgoingBitrate",
  "bytesReceived",
  "bytesSent",
  "consentRequestsSent",
  "requestsSent",
] as const;

const CANDIDATE_FIELDS = [
  "candidateType",
  "protocol",
  "relayProtocol",
  "networkType",
  "address",
  "port",
  "url",
] as const;

export type VideoInbound = Partial<Record<(typeof VIDEO_IN_FIELDS)[number], number>> & {
  codec?: string;
  decoderImplementation?: string;
  powerEfficientDecoder?: boolean;
};
export type AudioInbound = Partial<Record<(typeof AUDIO_IN_FIELDS)[number], number>> & {
  codec?: string;
};
export type Transport = Partial<Record<(typeof CANDIDATE_PAIR_FIELDS)[number], number | string>> & {
  local?: Partial<Record<(typeof CANDIDATE_FIELDS)[number], string | number>>;
  remote?: Partial<Record<(typeof CANDIDATE_FIELDS)[number], string | number>>;
};
export type MicOutbound = {
  packetsSent?: number;
  bytesSent?: number;
  retransmittedPacketsSent?: number;
  /** From the SFU's receiver report. */
  roundTripTime?: number;
  fractionLost?: number;
  packetsLost?: number;
  jitter?: number;
};

function pick<K extends string>(s: Stat, fields: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const f of fields) {
    const v = s[f];
    if (typeof v === "number" && Number.isFinite(v)) out[f] = v;
  }
  return out;
}

function pickAny<K extends string>(
  s: Stat | undefined,
  fields: readonly K[],
): Partial<Record<K, string | number>> | undefined {
  if (!s) return undefined;
  const out: Partial<Record<K, string | number>> = {};
  for (const f of fields) {
    const v = s[f];
    if (typeof v === "number" || typeof v === "string") out[f] = v;
  }
  return out;
}

function values(report: RTCStatsReport): Stat[] {
  const out: Stat[] = [];
  report.forEach((s) => out.push(s as Stat));
  return out;
}

function codecOf(report: RTCStatsReport, s: Stat): string | undefined {
  const codec = typeof s.codecId === "string" ? (report.get(s.codecId) as Stat | undefined) : undefined;
  return typeof codec?.mimeType === "string" ? codec.mimeType : undefined;
}

export function readInbound(report: RTCStatsReport, kind: "video"): VideoInbound | undefined;
export function readInbound(report: RTCStatsReport, kind: "audio"): AudioInbound | undefined;
export function readInbound(report: RTCStatsReport, kind: "video" | "audio") {
  const s = values(report).find((v) => v.type === "inbound-rtp" && v.kind === kind);
  if (!s) return undefined;
  if (kind === "video") {
    const out: VideoInbound = pick(s, VIDEO_IN_FIELDS);
    out.codec = codecOf(report, s);
    if (typeof s.decoderImplementation === "string") out.decoderImplementation = s.decoderImplementation;
    if (typeof s.powerEfficientDecoder === "boolean") out.powerEfficientDecoder = s.powerEfficientDecoder;
    return out;
  }
  const out: AudioInbound = pick(s, AUDIO_IN_FIELDS);
  out.codec = codecOf(report, s);
  return out;
}

/** The selected ICE candidate pair and both ends of it. */
export function readTransport(report: RTCStatsReport): Transport | undefined {
  const all = values(report);
  const transport = all.find((v) => v.type === "transport");
  let pair: Stat | undefined =
    typeof transport?.selectedCandidatePairId === "string"
      ? (report.get(transport.selectedCandidatePairId) as Stat | undefined)
      : undefined;
  // Firefox has no transport stat; it flags the pair instead.
  pair ??= all.find((v) => v.type === "candidate-pair" && (v.selected === true || v.nominated === true));
  if (!pair) return undefined;
  const out: Transport = pickAny(pair, CANDIDATE_PAIR_FIELDS) ?? {};
  const local = typeof pair.localCandidateId === "string" ? (report.get(pair.localCandidateId) as Stat) : undefined;
  const remote = typeof pair.remoteCandidateId === "string" ? (report.get(pair.remoteCandidateId) as Stat) : undefined;
  out.local = pickAny(local, CANDIDATE_FIELDS);
  out.remote = pickAny(remote, CANDIDATE_FIELDS);
  return out;
}

export function readMicOutbound(report: RTCStatsReport): MicOutbound | undefined {
  const all = values(report);
  const out = all.find((v) => v.type === "outbound-rtp" && v.kind === "audio");
  if (!out) return undefined;
  const rr = all.find((v) => v.type === "remote-inbound-rtp" && v.kind === "audio");
  return {
    ...pick(out, ["packetsSent", "bytesSent", "retransmittedPacketsSent"] as const),
    ...(rr ? pick(rr, ["roundTripTime", "fractionLost", "packetsLost", "jitter"] as const) : {}),
  };
}

export type StatsSample = {
  /** ms since capture start. */
  t: number;
  video?: VideoInbound;
  audio?: AudioInbound;
  /** Selected candidate pair of the subscriber connection (avatar → visitor). */
  net?: Transport;
  mic?: MicOutbound;
  /** Per-interval values computed against the previous sample. */
  d?: IntervalStats;
};

export type IntervalStats = {
  intervalMs: number;
  /** Frames decoded per second over the interval. */
  fps?: number;
  videoKbps?: number;
  audioKbps?: number;
  videoLossPct?: number;
  audioLossPct?: number;
  videoPacketsLost?: number;
  audioPacketsLost?: number;
  /** Audio packets that arrived too late to play. */
  audioPacketsDiscarded?: number;
  /** Interarrival jitter at the end of the interval, ms. */
  videoJitterMs?: number;
  audioJitterMs?: number;
  framesReceived?: number;
  framesDecoded?: number;
  framesDropped?: number;
  /** Mean decode time per frame, ms. */
  decodeMs?: number;
  /** Mean quantizer of decoded frames (higher = blockier). */
  avgQp?: number;
  /** Receive bandwidth the browser estimates is available, kbps. */
  availableIncomingKbps?: number;
  freezes?: number;
  freezeMs?: number;
  /** Audio that was synthesized to cover missing packets ("audio jumps"/robotic audio). */
  concealedMs?: number;
  concealmentEvents?: number;
  /** Audio stretched/shrunk to re-time playout. */
  acceleratedMs?: number;
  deceleratedMs?: number;
  /** Mean jitter-buffer delay of the frames/samples emitted in this interval. */
  videoJitterBufferMs?: number;
  audioJitterBufferMs?: number;
  /** Mean time between rendered frames, and its standard deviation (cadence smoothness). */
  interFrameMs?: number;
  interFrameStdMs?: number;
  /**
   * How far video lags audio, from the sender-NTP time of what each is playing right now
   * (`estimatedPlayoutTimestamp`, Chrome). Positive: the picture is behind the sound.
   */
  avOffsetMs?: number;
  rttMs?: number;
  nacks?: number;
  plis?: number;
  keyFrames?: number;
};

const diff = (a: Num, b: Num) => (a != null && b != null ? a - b : undefined);
const round = (n: number | undefined, digits = 1) =>
  n == null || !Number.isFinite(n) ? undefined : Math.round(n * 10 ** digits) / 10 ** digits;

export function deriveInterval(cur: StatsSample, prev: StatsSample | undefined): IntervalStats | undefined {
  if (!prev) return undefined;
  const ms = cur.t - prev.t;
  if (ms <= 0) return undefined;
  const sec = ms / 1000;
  const v = cur.video ?? {};
  const pv = prev.video ?? {};
  const a = cur.audio ?? {};
  const pa = prev.audio ?? {};
  const out: IntervalStats = { intervalMs: Math.round(ms) };

  const decoded = diff(v.framesDecoded, pv.framesDecoded);
  if (decoded != null) out.fps = round(decoded / sec);
  const vBytes = diff(v.bytesReceived, pv.bytesReceived);
  if (vBytes != null) out.videoKbps = round((vBytes * 8) / 1000 / sec);
  const aBytes = diff(a.bytesReceived, pa.bytesReceived);
  if (aBytes != null) out.audioKbps = round((aBytes * 8) / 1000 / sec);

  const lossPct = (lost: Num, recv: Num) =>
    lost != null && recv != null && lost + recv > 0 ? round((100 * lost) / (lost + recv), 2) : undefined;
  out.videoLossPct = lossPct(diff(v.packetsLost, pv.packetsLost), diff(v.packetsReceived, pv.packetsReceived));
  out.audioLossPct = lossPct(diff(a.packetsLost, pa.packetsLost), diff(a.packetsReceived, pa.packetsReceived));

  out.videoPacketsLost = diff(v.packetsLost, pv.packetsLost);
  out.audioPacketsLost = diff(a.packetsLost, pa.packetsLost);
  out.audioPacketsDiscarded = diff(a.packetsDiscarded, pa.packetsDiscarded);
  if (v.jitter != null) out.videoJitterMs = round(v.jitter * 1000);
  if (a.jitter != null) out.audioJitterMs = round(a.jitter * 1000);
  out.framesReceived = diff(v.framesReceived, pv.framesReceived);
  out.framesDecoded = decoded;
  out.framesDropped = diff(v.framesDropped, pv.framesDropped);
  const decodeS = diff(v.totalDecodeTime, pv.totalDecodeTime);
  if (decodeS != null && decoded) out.decodeMs = round((decodeS / decoded) * 1000, 2);
  const qp = diff(v.qpSum, pv.qpSum);
  if (qp != null && decoded) out.avgQp = round(qp / decoded);
  const avail = cur.net?.availableIncomingBitrate;
  if (typeof avail === "number") out.availableIncomingKbps = Math.round(avail / 1000);
  out.freezes = diff(v.freezeCount, pv.freezeCount);
  const freezeS = diff(v.totalFreezesDuration, pv.totalFreezesDuration);
  if (freezeS != null) out.freezeMs = Math.round(freezeS * 1000);

  const rate = a.totalSamplesReceived && a.totalSamplesDuration ? a.totalSamplesReceived / a.totalSamplesDuration : 48000;
  const samplesToMs = (n: Num) => (n != null ? Math.round((n / rate) * 1000) : undefined);
  out.concealedMs = samplesToMs(diff(a.concealedSamples, pa.concealedSamples));
  out.concealmentEvents = diff(a.concealmentEvents, pa.concealmentEvents);
  out.acceleratedMs = samplesToMs(diff(a.removedSamplesForAcceleration, pa.removedSamplesForAcceleration));
  out.deceleratedMs = samplesToMs(diff(a.insertedSamplesForDeceleration, pa.insertedSamplesForDeceleration));

  const jb = (s: { jitterBufferDelay?: number; jitterBufferEmittedCount?: number }, p: typeof s) => {
    const d = diff(s.jitterBufferDelay, p.jitterBufferDelay);
    const n = diff(s.jitterBufferEmittedCount, p.jitterBufferEmittedCount);
    return d != null && n ? round((d / n) * 1000) : undefined;
  };
  out.videoJitterBufferMs = jb(v, pv);
  out.audioJitterBufferMs = jb(a, pa);

  const n = diff(v.framesDecoded, pv.framesDecoded);
  const sum = diff(v.totalInterFrameDelay, pv.totalInterFrameDelay);
  const sq = diff(v.totalSquaredInterFrameDelay, pv.totalSquaredInterFrameDelay);
  if (n && sum != null) {
    const mean = sum / n;
    out.interFrameMs = round(mean * 1000);
    if (sq != null) out.interFrameStdMs = round(Math.sqrt(Math.max(0, sq / n - mean * mean)) * 1000);
  }

  if (v.estimatedPlayoutTimestamp && a.estimatedPlayoutTimestamp) {
    out.avOffsetMs = Math.round(a.estimatedPlayoutTimestamp - v.estimatedPlayoutTimestamp);
  }
  const rtt = cur.net?.currentRoundTripTime;
  if (typeof rtt === "number") out.rttMs = Math.round(rtt * 1000);
  out.nacks = diff(v.nackCount, pv.nackCount);
  out.plis = diff(v.pliCount, pv.pliCount);
  out.keyFrames = diff(v.keyFramesDecoded, pv.keyFramesDecoded);

  for (const k of Object.keys(out) as (keyof IntervalStats)[]) if (out[k] == null) delete out[k];
  return out;
}
