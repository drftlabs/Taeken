"use client";
import { useState } from "react";
import { recordingExpired } from "@/lib/visitors";

/**
 * Clarity has no documented link to a single recording, so this opens your Clarity recordings page and copies the visitor id.
 * In Clarity: Filters > custom filter for the Custom user ID, paste the id (Clarity hashes it and matches).
 * Recordings are kept by Clarity for about 30 days, so after that we show "Recording expired".
 */
export default function WatchRecording({ vid, lastSeen, enabled, url }) {
  const [msg, setMsg] = useState("");
  if (!vid) return null;
  if (!enabled) return <span className="mut" style={{ fontSize: 12 }}>Clarity is off (add the Project ID in Settings)</span>;
  if (recordingExpired(lastSeen)) return <span className="mut" style={{ fontSize: 12 }}>Recording expired</span>;
  const go = async () => {
    try { await navigator.clipboard.writeText(vid); setMsg("Visitor ID copied. In Clarity, open Filters, add the Custom user ID filter and paste it."); } catch { setMsg("Visitor ID: " + vid); }
    window.open(url || "https://clarity.microsoft.com/", "_blank", "noopener");
  };
  return <span><button type="button" className="abtn sm ghost" onClick={go}>▶ Watch recording</button>{msg && <span className="mut" style={{ display: "block", fontSize: 11, marginTop: 4, maxWidth: 280, whiteSpace: "normal" }}>{msg}</span>}</span>;
}
