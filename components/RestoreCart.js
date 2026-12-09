"use client";
import { useEffect } from "react";

// Puts the saved bag back in this browser, then opens checkout with the reminder code.
export default function RestoreCart({ cart, code }) {
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem("tk_cart", JSON.stringify(cart)); } catch {} location.replace("/checkout?code=" + encodeURIComponent(code)); }, 400); return () => clearTimeout(t); }, []); // wait: the cart provider writes its own copy right after load // eslint-disable-line
  return <div className="page"><div className="wrap" style={{ maxWidth: 700 }}><p className="lead">Getting your bag ready…</p></div></div>;
}
