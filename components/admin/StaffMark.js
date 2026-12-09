"use client";
import { useEffect } from "react";
// Marks this browser as staff so the public-site tracking and Clarity skip it (staff clicks are not visitors).
export default function StaffMark() { useEffect(() => { try { localStorage.setItem("tk_staff", "1"); } catch {} }, []); return null; }
