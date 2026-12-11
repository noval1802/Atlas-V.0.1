"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

const button =
  "ops-btn inline-flex min-h-11 items-center rounded border px-4 py-2 text-sm disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";

/**
 * Hapus (to the archive) and, when `editHref` is given, Ubah for a live row; Pulihkan and Hapus permanen
 * for an archived one. `endpoint` takes PATCH aksi=arsip|pulihkan|hapus; `back` is the list page the result is shown on.
 */
export function ArchiveActions({
  endpoint,
  back,
  noun,
  archived,
  editHref,
  purgeDate,
}: {
  endpoint: string;
  back: string;
  noun: string;
  archived: boolean;
  editHref?: string;
  purgeDate?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(
    aksi: "arsip" | "pulihkan" | "hapus",
    question: string,
    hasil: string,
  ) {
    if (busy || !window.confirm(question)) return;
    setBusy(true);
    setError("");
    try {
      const data = new FormData();
      data.set("aksi", aksi);
      const response = await fetch(endpoint, { method: "PATCH", body: data });
      const result = (await response.json().catch(() => null)) as {
        id?: string;
        error?: string;
      } | null;
      if (!response.ok || !result?.id) {
        setError(result?.error ?? "Aksi gagal.");
        return;
      }
      router.push(`${back}?${archived ? "arsip=1&" : ""}hasil=${hasil}`);
      router.refresh();
    } catch {
      setError("Aksi gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {archived ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => act("pulihkan", `Pulihkan ${noun} ini?`, "dipulihkan")}
            className={`${button} border-[var(--gold-primary)] text-[var(--gold-primary)] hover:bg-[var(--hover-accent)]`}
          >
            Pulihkan
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act(
                "hapus",
                `Hapus permanen ${noun} ini? ${noun[0].toUpperCase()}${noun.slice(1)} terhapus sekarang juga dan tidak dapat dipulihkan.`,
                "dihapus_permanen",
              )
            }
            className={`${button} border-[var(--alert-red)] text-[var(--alert-red)]`}
          >
            Hapus permanen
          </button>
        </>
      ) : (
        <>
          {editHref && (
            <Link
              href={editHref}
              className={`${button} border-[var(--gold-primary)] text-[var(--gold-primary)] hover:bg-[var(--hover-accent)]`}
            >
              Ubah
            </Link>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act(
                "arsip",
                `Hapus ${noun} ini? ${noun[0].toUpperCase()}${noun.slice(1)} dipindah ke Arsip dan terhapus permanen setelah 30 hari.`,
                "dihapus",
              )
            }
            className={`${button} border-[var(--alert-red)] text-[var(--alert-red)]`}
          >
            Hapus
          </button>
        </>
      )}
      {archived && purgeDate && (
        <span className="text-xs text-[var(--text-secondary)]">
          Terhapus permanen {purgeDate}
        </span>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--alert-red)]">
          {error}
        </p>
      )}
    </div>
  );
}
