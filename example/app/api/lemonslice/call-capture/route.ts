import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse, type NextRequest } from "next/server";
import {
  assertSessionRegistered,
  CALL_CAPTURE_SESSION_ID_RE,
  CAPTURE_PATH_RE,
  CaptureUploadRefused,
  findCapturePrefix,
  visitorInfo,
} from "../../../../lib/call-capture-server";

// Issues Vercel Blob client-upload tokens for call captures (see lib/call-capture.ts), under
// call-captures/<YYYY-MM-DD>/<HH>/<session_id>/ (call start, Pacific time):
//   session.json        written by start-call: caller IP and location
//   stats.json          WebRTC stats, frame timing, events
//   recording.webm|mp4  the avatar as the visitor received it
//   mic.webm|mp4        the visitor's microphone (mic-2, mic-3... if it changed mid-call)
//   combined.webm|mp4   both voices in one video, made by ./combine after the uploads
//
// GET ?session_id= returns that folder, so the browser uploads next to session.json.
//
// Only for a session start-call registered (session.json exists). Each file can be written
// once (no overwrite), so a session's capture can't be replaced later.
//
// Logs one line per session (`call_capture {...}`), when its stats upload is accepted.

export const runtime = "nodejs";

const MAX_STATS_BYTES = 50 * 1024 * 1024;
const MAX_RECORDING_BYTES = 300 * 1024 * 1024;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  if (!token) return NextResponse.json({ error: "PRIVATE_BLOB_READ_WRITE_TOKEN is not set" }, { status: 500 });
  if (!CALL_CAPTURE_SESSION_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: "Invalid session_id" }, { status: 400 });
  }
  // Asked as the call connects, seconds after start-call wrote it: this hour or the last.
  const prefix = await findCapturePrefix(token, sessionId, 1);
  if (!prefix) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  return NextResponse.json({ prefix });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error("PRIVATE_BLOB_READ_WRITE_TOKEN is not set");

    const jsonResponse = await handleUpload({
      token,
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const m = CAPTURE_PATH_RE.exec(pathname);
        // session.json is only written by start-call.
        if (!m || m[3] === "session.json") throw new CaptureUploadRefused("Invalid capture path", 400);
        const [, prefix, sessionId] = m as unknown as [string, string, string, string];
        const isStats = m[3] === "stats.json";
        const isMic = m[3]!.startsWith("mic");
        await assertSessionRegistered(token, prefix);
        if (isStats) logSession(token, sessionId, prefix, request, clientPayload);
        return {
          allowedContentTypes: isStats
            ? ["application/json"]
            : isMic
              ? ["audio/webm", "audio/mp4"]
              : ["video/webm", "video/mp4"],
          maximumSizeInBytes: isStats ? MAX_STATS_BYTES : MAX_RECORDING_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (error) {
    const status = error instanceof CaptureUploadRefused ? error.status : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed" }, { status });
  }
}

/** The session's one log line: where its files are, who it was, and how the call went. */
function logSession(
  token: string,
  sessionId: string,
  prefix: string,
  request: NextRequest,
  clientPayload: string | null,
) {
  let payload: {
    summary?: unknown;
    recording?: { contentType?: string } | null;
    mic?: { contentType?: string }[];
  } = {};
  try {
    payload = JSON.parse(clientPayload ?? "{}");
  } catch {
    /* ignore */
  }
  const visitor = visitorInfo(request);
  const dir = blobUrl(token, prefix);
  const ext = payload.recording?.contentType === "video/mp4" ? "mp4" : "webm";
  console.log(
    `call_capture ${JSON.stringify({
      session_id: sessionId,
      ip: visitor.ip,
      location: [visitor.geo.city, visitor.geo.region, visitor.geo.country].filter(Boolean).join(", ") || null,
      session: `${dir}session.json`,
      stats: `${dir}stats.json`,
      recording: payload.recording ? `${dir}recording.${ext}` : null,
      mic: (payload.mic ?? []).map(
        (m, i) => `${dir}mic${i ? `-${i + 1}` : ""}.${m.contentType === "audio/mp4" ? "mp4" : "webm"}`,
      ),
      summary: payload.summary ?? null,
    })}`,
  );
}

/**
 * URL of a pathname in this store (private: opening it needs the token or a signed link). Tokens look like `vercel_blob_rw_<storeId>_<secret>`;
 * the host is the store id, lowercased.
 */
function blobUrl(token: string, pathname: string): string {
  const storeId = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token)?.[1];
  return storeId ? `https://${storeId.toLowerCase()}.private.blob.vercel-storage.com/${pathname}` : pathname;
}
