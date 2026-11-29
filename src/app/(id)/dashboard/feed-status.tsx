"use client";

import { useEffect, useState } from "react";
import { formatAge, STATE_COLOR, STATE_TEXT, type SourceStatus } from "@/lib/source-status";

/** Live feeds, polled from /api/sources like the map's status bar. Ages use the server clock. */
export function FeedStatus() {
  const [report, setReport] = useState<{ now: number; sources: SourceStatus[] } | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let live = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/sources", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { now: number; sources: SourceStatus[] };
        if (live) { setReport(body); setOffline(false); }
      } catch {
        if (live) setOffline(true);
      }
    };
    void poll();
    const iv = setInterval(poll, 60_000);
    return () => { live = false; clearInterval(iv); };
  }, []);

  if (offline) return <p role="alert" className="text-sm text-[var(--alert-red)]">Server tidak menjawab. Status sumber tidak dapat dimuat.</p>;
  if (!report) return <p className="text-sm text-[var(--text-secondary)]">Memuat status sumber…</p>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {report.sources.map((s) => (
        <li key={s.id} className="rounded-lg border border-white/10 bg-black/20 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-heading)]">{s.label}</span>
            <span className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[s.state] }} />
              {STATE_TEXT[s.state]}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{s.source}</p>
          <p className="mt-3 text-2xl font-semibold tabular-nums text-[var(--text-heading)]">{s.count.toLocaleString("id-ID")}</p>
          <p className="text-xs text-[var(--text-secondary)]">
            {s.badge ?? (s.fetchedAt !== null ? `Diperbarui ${formatAge(report.now - s.fetchedAt)}${formatAge(report.now - s.fetchedAt) === "baru" ? "" : " lalu"}` : "Belum pernah diambil")}
          </p>
          {s.note && <p className="mt-1 text-xs text-[var(--alert-orange)]">{s.note}</p>}
        </li>
      ))}
    </ul>
  );
}
