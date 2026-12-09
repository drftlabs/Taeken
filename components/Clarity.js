"use client";
import { useEffect } from "react";
import { ids } from "@/lib/analytics";
import { BOT, clarityCalls } from "@/lib/visitors";

/**
 * The ONE place Clarity is loaded. Add a consent check here later (set window.__tkClarityConsent = false to block it).
 * Never loads for bots or for staff browsers (admin sets tk_staff). Recordings stay on Microsoft's servers: nothing is stored by us.
 */
export function loadClarity(projectId) {
  try {
    if (!/^[a-z0-9]{6,20}$/i.test(projectId || "")) return false;
    if (window.clarity && window.clarity.loaded) return true;
    if (BOT.test(navigator.userAgent) || navigator.webdriver) return false;
    if (localStorage.getItem("tk_staff")) return false;
    if (window.__tkClarityConsent === false) return false;                 // consent hook
    (function (c, l, a, r, i, t, y) { c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); }; t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i; y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y); })(window, document, "clarity", "script", projectId);
    window.clarity.loaded = true;
    return true;
  } catch { return false; }
}
// short tags only; see lib/visitors.js clarityCalls (no name, phone, email or address ever)
export function clarityTag(key, value) { try { if (window.clarity && value) window.clarity("set", key, String(value)); } catch {} }

export default function Clarity({ id }) {
  useEffect(() => {
    if (!id) return;
    const go = () => { if (loadClarity(id)) { try { for (const c of clarityCalls(ids().vid, "")) window.clarity(...c); } catch {} } };
    if ("requestIdleCallback" in window) { const h = window.requestIdleCallback(go, { timeout: 5000 }); return () => window.cancelIdleCallback && window.cancelIdleCallback(h); }
    const t = setTimeout(go, 3000); return () => clearTimeout(t);
  }, [id]);
  return null;
}
