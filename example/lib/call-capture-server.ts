import { BlobNotFoundError, head, put } from "@vercel/blob";

/**
 * Server side of call capture.
 */

export const CALL_CAPTURE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
/** Captures for a session started longer ago than this are refused. */
const MAX_SESSION_AGE_MS = 6 * 60 * 60 * 1000;

/** `YYYY-MM-DD` and `HH` (00–23) of a moment in Pacific time (PST/PDT). */
function pacificDateHour(at: Date): [string, string] {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return [`${parts.year}-${parts.month}-${parts.day}`, parts.hour!];
}

/** `call-captures/<YYYY-MM-DD>/<HH>/<session_id>/`, from the call's start time in Pacific time. */
export function capturePrefix(sessionId: string, startedAt: Date) {
  const [date, hour] = pacificDateHour(startedAt);
  return `call-captures/${date}/${hour}/${sessionId}/`;
}

/** Matches a capture file and splits out its folder, session id and file name. */
export const CAPTURE_PATH_RE =
  /^(call-captures\/\d{4}-\d{2}-\d{2}\/\d{2}\/([A-Za-z0-9_-]{1,128})\/)(session\.json|stats\.json|(?:recording|mic(?:-\d{1,2})?)\.(?:webm|mp4))$/;

/**
 * The folder start-call registered a session in. Checks the current hour and the ones before it,
 * newest first, since the folder is named for when the call started.
 */
export async function findCapturePrefix(token: string, sessionId: string, hoursBack: number): Promise<string | null> {
  const now = Date.now();
  for (let h = 0; h <= hoursBack; h++) {
    const prefix = capturePrefix(sessionId, new Date(now - h * 60 * 60 * 1000));
    try {
      await head(`${prefix}session.json`, { token });
      return prefix;
    } catch (error) {
      if (!(error instanceof BlobNotFoundError)) throw error;
    }
  }
  return null;
}

type RouteHandler = (request: Request) => Promise<Response>;

/** Wraps the start-call handler: after a room is created, records the session. GET passes through. */
export function withCallCaptureRegistration(handler: RouteHandler): RouteHandler {
  return async (request) => {
    const response = await handler(request);
    if (request.method !== "POST" || !response.ok) return response;
    const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN;
    if (!token) return response;
    try {
      const { session_id } = (await response.clone().json()) as { session_id?: unknown };
      if (typeof session_id === "string" && CALL_CAPTURE_SESSION_ID_RE.test(session_id)) {
        const body = await request
          .clone()
          .json()
          .catch(() => ({}));
        const startedAt = new Date();
        await put(
          `${capturePrefix(session_id, startedAt)}session.json`,
          JSON.stringify(
            {
              sessionId: session_id,
              startedAt: startedAt.toISOString(),
              model: (body as { model?: unknown }).model ?? null,
              agentName: process.env.LEMONSLICE_LIVEKIT_AGENT_NAME || null,
              ...visitorInfo(request),
            },
            null,
            2,
          ),
          { token, access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: false },
        );
      }
    } catch {
      // Never fail the call over capture bookkeeping. Without the marker, uploads are refused.
    }
    return response;
  };
}

/** Throws unless start-call registered a session in this folder recently. */
export async function assertSessionRegistered(token: string, prefix: string): Promise<void> {
  let uploadedAt: Date;
  try {
    ({ uploadedAt } = await head(`${prefix}session.json`, { token }));
  } catch (error) {
    if (error instanceof BlobNotFoundError) throw new CaptureUploadRefused("Session not found", 404);
    throw error;
  }
  if (Date.now() - uploadedAt.getTime() > MAX_SESSION_AGE_MS) {
    throw new CaptureUploadRefused("Session too old", 403);
  }
}

export class CaptureUploadRefused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type VisitorInfo = {
  ip: string | null;
  /** Every hop in x-forwarded-for, client first. */
  forwardedFor: string[];
  geo: Record<string, string | null>;
  userAgent: string | null;
  acceptLanguage: string | null;
};

export function visitorInfo(request: Request): VisitorInfo {
  const h = request.headers;
  const forwardedFor = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const decode = (v: string | null) => {
    if (v == null) return null;
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  return {
    ip: h.get("x-real-ip") ?? forwardedFor[0] ?? null,
    forwardedFor,
    geo: {
      country: h.get("x-vercel-ip-country"),
      region: h.get("x-vercel-ip-country-region"),
      city: decode(h.get("x-vercel-ip-city")),
      postalCode: h.get("x-vercel-ip-postal-code"),
      latitude: h.get("x-vercel-ip-latitude"),
      longitude: h.get("x-vercel-ip-longitude"),
      timezone: h.get("x-vercel-ip-timezone"),
      continent: h.get("x-vercel-ip-continent"),
      asn: h.get("x-vercel-ip-as-number"),
      vercelEdgeRegion: (h.get("x-vercel-id") ?? "").split("::")[0] || null,
    },
    userAgent: h.get("user-agent"),
    acceptLanguage: h.get("accept-language"),
  };
}
