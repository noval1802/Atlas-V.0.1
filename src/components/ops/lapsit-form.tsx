"use client";

import { FormEvent, ReactNode, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const button =
  "ops-btn min-h-11 rounded border px-5 py-2 text-sm disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";

/**
 * Wraps the server-rendered Lapsit fields. Without an id it creates a report; with `verifyId`
 * the operator approves (saving any corrections) or rejects that draft; with `editId` they
 * save corrections to a report already in the Daftar.
 */
export function LapsitForm({ children, verifyId, editId }: { children: ReactNode; verifyId?: string; editId?: string }) {
  const router = useRouter();
  // One key per filled-in form: a retry of the same form is recognised by the server, not saved twice.
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function send(url: string, method: string, body: FormData, failure: string) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const response = await fetch(url, { method, body });
      const result = (await response.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!response.ok || !result?.id) {
        setError(result?.error ?? failure);
        return false;
      }
      return true;
    } catch {
      setError(`${failure} Periksa koneksi lalu coba lagi.`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (editId) {
      data.set("aksi", "ubah");
      data.set("client_key", editId); // parsed like a new form; the server keeps the report's own key
      if (await send(`/api/ops/lapsit/${editId}`, "PATCH", data, "Perubahan gagal disimpan.")) {
        router.push("/lapsit/daftar?hasil=diubah");
        router.refresh();
      }
      return;
    }
    if (verifyId) {
      data.set("aksi", "setujui");
      data.set("client_key", verifyId); // parsed like a new form; the server keeps the draft's own key
      if (await send(`/api/ops/lapsit/${verifyId}`, "PATCH", data, "Lapsit gagal disetujui.")) {
        router.push("/lapsit/verifikasi?hasil=disetujui");
        router.refresh();
      }
      return;
    }
    key.current ??= crypto.randomUUID();
    data.set("client_key", key.current);
    if (await send("/api/ops/lapsit", "POST", data, "Lapsit gagal disimpan.")) {
      form.reset();
      key.current = null;
      setInfo("Lapsit tersimpan. Formulir siap untuk laporan berikutnya.");
      router.refresh();
    }
  }

  async function reject() {
    if (!verifyId || busy) return;
    if (!window.confirm("Tolak draf ini? Draf yang ditolak dihapus permanen dan tidak dapat dikembalikan.")) return;
    const data = new FormData();
    data.set("aksi", "tolak");
    if (await send(`/api/ops/lapsit/${verifyId}`, "PATCH", data, "Draf gagal ditolak.")) {
      router.push("/lapsit/verifikasi?hasil=ditolak");
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} onInput={() => setInfo("")}>
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className={`${button} border-[var(--gold-primary)] font-medium text-[var(--gold-primary)] hover:bg-[var(--hover-accent)]`}
        >
          {busy ? "Menyimpan…" : verifyId ? "Setujui" : editId ? "Simpan perubahan" : "Simpan"}
        </button>
        {verifyId && (
          <button type="button" onClick={reject} disabled={busy} className={`${button} border-[var(--alert-red)] text-[var(--alert-red)]`}>
            Tolak
          </button>
        )}
        <p role="status" className="text-sm text-[var(--text-heading)]">
          {info}
        </p>
        {error && (
          <p role="alert" className="text-sm text-[var(--alert-red)]">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
