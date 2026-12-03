"use client";

import { useState } from "react";

/**
 * The current (or last) call's LemonSlice session id
 */
export function SessionIdBadge({ sessionId }: { sessionId: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!sessionId) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sessionId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the id is still selectable */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy session ID"
      style={{
        position: "fixed",
        left: 12,
        bottom: 12,
        zIndex: 2147483647,
        padding: "4px 8px",
        borderRadius: 6,
        border: "1px solid rgba(255,255,255,0.12)",
        background: "rgba(0,0,0,0.45)",
        color: "rgba(255,255,255,0.6)",
        font: "11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace",
        cursor: "pointer",
        userSelect: "text",
      }}
    >
      {copied ? "Copied" : `Session ${sessionId}`}
    </button>
  );
}
