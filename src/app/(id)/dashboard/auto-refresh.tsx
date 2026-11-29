"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const EVERY_MS = 60_000;

/** Re-renders the server page every minute while the tab is visible, keeping filters and scroll. Also a manual button. */
export function AutoRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [at, setAt] = useState<string | null>(null);

  useEffect(() => {
    const stamp = () => setAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }));
    stamp();
    const iv = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      start(() => router.refresh());
      stamp();
    }, EVERY_MS);
    return () => clearInterval(iv);
  }, [router]);

  return (
    <button
      type="button"
      onClick={() => { start(() => router.refresh()); setAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })); }}
      className="ops-btn inline-flex min-h-9 items-center gap-2 rounded border border-white/15 px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--gold-primary)] hover:text-[var(--gold-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
      title="Data diperbarui otomatis tiap menit. Klik untuk memperbarui sekarang."
    >
      <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} aria-hidden="true" />
      <span aria-live="polite">{pending ? "Memperbarui…" : at ? `Diperbarui ${at} WIB` : "Perbarui"}</span>
    </button>
  );
}
