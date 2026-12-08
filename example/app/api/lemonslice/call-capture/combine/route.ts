import { after, NextResponse, type NextRequest } from "next/server";
import { combineCapture } from "../../../../../lib/call-combine-server";
import {
  assertSessionRegistered,
  CALL_CAPTURE_SESSION_ID_RE,
  CaptureUploadRefused,
  findCapturePrefix,
} from "../../../../../lib/call-capture-server";

// POST { session_id }: the browser calls this once a capture's files are uploaded. Answers right away
// and makes combined.webm|mp4 (avatar + visitor) afterwards, so the visitor can close the page.
// Does nothing when there is no microphone audio or the file already exists.
//
// Logs one line per session: `call_capture_combined {...}`.

export const runtime = "nodejs";
export const maxDuration = 300;

/** Matches how long after its start a session may still upload (see `assertSessionRegistered`). */
const HOURS_BACK = 6;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
  if (!token) return NextResponse.json({ error: "PRIVATE_BLOB_READ_WRITE_TOKEN is not set" }, { status: 500 });
  const body = (await request.json().catch(() => null)) as { session_id?: unknown } | null;
  const sessionId = body?.session_id;
  if (typeof sessionId !== "string" || !CALL_CAPTURE_SESSION_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: "Invalid session_id" }, { status: 400 });
  }
  try {
    const prefix = await findCapturePrefix(token, sessionId, HOURS_BACK);
    if (!prefix) throw new CaptureUploadRefused("Session not found", 404);
    await assertSessionRegistered(token, prefix);
    after(async () => {
      const result = await combineCapture(token, prefix).catch((error: unknown) => ({
        error: error instanceof Error ? error.message : String(error),
      }));
      const log = "error" in result ? console.error : console.log;
      log(`call_capture_combined ${JSON.stringify({ session_id: sessionId, ...result })}`);
    });
    return NextResponse.json({ accepted: true }, { status: 202 });
  } catch (error) {
    const status = error instanceof CaptureUploadRefused ? error.status : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Combine failed" }, { status });
  }
}
