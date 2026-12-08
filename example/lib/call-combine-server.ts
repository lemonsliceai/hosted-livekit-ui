import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { get, list, put } from "@vercel/blob";
import ffmpegPath from "ffmpeg-static";

/**
 * Makes one video with both voices from a finished capture: recording.* (avatar) plus mic.*
 * (visitor), saved next to them as combined.*. The originals are only read. The picture is copied
 * untouched, so freezes and stutters stay exactly as recorded.
 */

const RECORDING_RE = /^recording\.(webm|mp4)$/;
const MIC_RE = /^mic(?:-(\d{1,2}))?\.(webm|mp4)$/;

/** Returns the combined file's pathname, or why there is nothing to combine. */
export async function combineCapture(
  token: string,
  prefix: string,
): Promise<{ pathname: string } | { skipped: string }> {
  const { blobs } = await list({ token, prefix });
  const names = blobs.map((b) => b.pathname.slice(prefix.length));
  const recording = names.find((n) => RECORDING_RE.test(n));
  const micFiles = names.filter((n) => MIC_RE.test(n));
  if (names.some((n) => n.startsWith("combined."))) return { skipped: "already combined" };
  if (!recording || !names.includes("stats.json")) return { skipped: "no recording or stats" };
  if (!micFiles.length) return { skipped: "no microphone audio" };

  const dir = await mkdtemp(join(tmpdir(), "combine-"));
  try {
    for (const name of ["stats.json", recording, ...micFiles]) {
      const file = await get(`${prefix}${name}`, { access: "private", token });
      if (!file?.stream) throw new Error(`Could not read ${name}`);
      await pipeline(Readable.fromWeb(file.stream as NodeReadableStream), createWriteStream(join(dir, name)));
    }

    const stats = JSON.parse(await readFile(join(dir, "stats.json"), "utf8")) as {
      recording?: { offsetMs: number } | null;
      mic?: { offsetMs: number }[];
    };
    const recordingOffsetMs = stats.recording?.offsetMs;
    if (recordingOffsetMs == null) return { skipped: "no recording times in stats" };
    // mic, mic-2, mic-3... are in stats.mic order.
    const mics = micFiles.flatMap((name) => {
      const offsetMs = stats.mic?.[Number(MIC_RE.exec(name)![1] ?? 1) - 1]?.offsetMs;
      return offsetMs == null ? [] : [{ name, startMs: offsetMs - recordingOffsetMs }];
    });
    if (!mics.length) return { skipped: "no microphone times in stats" };

    const ext = extname(recording);
    const out = join(dir, `combined${ext}`);
    if (!ffmpegPath) throw new Error("ffmpeg-static has no ffmpeg for this platform");
    await run(ffmpegPath, [
      ...["-v", "error", "-nostdin", "-y", "-i", join(dir, recording)],
      ...mics.flatMap((m) => ["-i", join(dir, m.name)]),
      ...["-filter_complex", filterGraph(mics.map((m) => m.startMs))],
      ...["-map", "0:v", "-map", "[out]", "-c:v", "copy"],
      ...["-c:a", ext === ".mp4" ? "aac" : "libopus", "-b:a", "128k", out],
    ]);

    const pathname = `${prefix}combined${ext}`;
    await put(pathname, createReadStream(out), {
      token,
      access: "private",
      contentType: ext === ".mp4" ? "video/mp4" : "video/webm",
      addRandomSuffix: false,
      allowOverwrite: false,
      multipart: true,
    });
    return { pathname };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Mixes the avatar (input 0) with microphone files that start `startsMs` after it (or before: < 0). */
function filterGraph(startsMs: number[]): string {
  // `async=1` fills gaps in a file's timestamps with silence, so the sound never slides out of place.
  const even = "aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const mics = startsMs.map((ms, i) => {
    // The microphone usually starts before the avatar appears: drop that part. Otherwise wait.
    const shift =
      ms < 0 ? `atrim=start=${(-ms / 1000).toFixed(4)},asetpts=PTS-STARTPTS` : `adelay=${Math.round(ms)}:all=1`;
    return `[${i + 1}:a]${even},${shift}[m${i}]`;
  });
  const labels = startsMs.map((_, i) => `[m${i}]`).join("");
  const mix = `amix=inputs=${startsMs.length + 1}:duration=first:normalize=0,alimiter=limit=0.95:level=0`;
  return [`[0:a]${even}[a]`, ...mics, `[a]${labels}${mix}[out]`].join(";");
}

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr}`))));
  });
}
