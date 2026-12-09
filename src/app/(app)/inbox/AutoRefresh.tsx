"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Re-fetch server data every few seconds so new WhatsApp messages appear without reload; scroll thread to bottom. */
export function AutoRefresh({ seconds = 5, onOpen }: { seconds?: number; onOpen?: () => Promise<void> }) {
  const router = useRouter();
  const opened = useRef(false);
  useEffect(() => {
    if (onOpen && !opened.current) { opened.current = true; onOpen(); }
    const el = document.getElementById("thread-end");
    el?.scrollIntoView({ block: "end" });
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds, onOpen]);
  return null;
}
