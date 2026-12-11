"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { OpsShell } from "@/components/ops/ops-shell";
import { KotamaopsTabs } from "@/components/ops/kotamaops-tabs";
import { StatTile } from "@/app/(id)/dashboard/charts";
import { AtlasChat } from "@/components/ops/atlas-chat";
import { KotamaopsManager } from "@/components/ops/kotamaops-form";
import { OperatorBoard, type SituationRow } from "@/app/(id)/operator/operator-board";
import {
  filterSituations,
  formatWib,
  pageWindow,
  situationTotals,
  sortSituations,
  SITUATION_STATUSES,
  type SituationStatus,
} from "@/lib/ops/operator-view";

const PAGE_SIZE = 8;

export type OperatorIdentity = {
  name: string;
  username: string;
  role: string;
  portal: string;
  unit: string | null;
};

type Probe = "memeriksa" | "menjawab" | "gagal";

function statusClass(status: SituationStatus) {
  if (status === "SIAGA") return "border-[var(--alert-red)] text-[var(--alert-red)]";
  if (status === "WASPADA") return "border-[var(--alert-orange)] text-[var(--alert-orange)]";
  return "border-[var(--border-secondary)] text-[var(--text-heading)]";
}

function WibNow() {
  const [label, setLabel] = useState("WIB");
  const [full, setFull] = useState("Waktu Indonesia Barat");
  useEffect(() => {
    const clock = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const dated = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "medium",
    });
    const tick = () => {
      const now = new Date();
      setLabel(`${clock.format(now)} WIB`);
      setFull(`${dated.format(now)} WIB`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <time className="tabular-nums text-sm text-[var(--text-heading)]" title={full}>
      {label}
    </time>
  );
}

function useAppProbe() {
  const [state, setState] = useState<Probe>("memeriksa");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  useEffect(() => {
    let stopped = false;
    const run = async () => {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as { status?: string; scope?: string } | null;
        const serving = response.ok && body?.status === "serving" && body.scope === "process";
        if (stopped) return;
        setState(serving ? "menjawab" : "gagal");
        setCheckedAt(new Date().toISOString());
      } catch {
        if (stopped) return;
        setState("gagal");
        setCheckedAt(new Date().toISOString());
      }
    };
    void run();
    const id = window.setInterval(() => void run(), 60_000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, []);
  return { state, checkedAt };
}

function probeCopy(state: Probe) {
  if (state === "memeriksa") return "Memeriksa proses aplikasi.";
  if (state === "menjawab") return "Proses aplikasi merespons.";
  return "Proses aplikasi tidak merespons.";
}

export function OperatorDashboard({
  me,
  boardUser,
  canWrite,
  canAdd,
  canDelete,
  initial,
}: {
  me: OperatorIdentity;
  boardUser: { name: string; role: string; kotamaops: { code: string; name: string } | null };
  canWrite: boolean;
  /** User management now sits in the portal menu; kept so the page's props stay unchanged. */
  canManage: boolean;
  canAdd: boolean;
  canDelete: boolean;
  initial: SituationRow[];
}) {
  const probe = useAppProbe();
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<SituationStatus | "SEMUA">("SEMUA");
  const [direction, setDirection] = useState<"baru" | "lama">("baru");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const totals = useMemo(() => situationTotals(rows), [rows]);
  const listed = useMemo(
    () => sortSituations(filterSituations(rows, query, status), direction),
    [rows, query, status, direction],
  );
  const windowed = pageWindow(listed, page, PAGE_SIZE);
  const displayName = me.name.trim() || me.username;

  function openSheet(id: string, from: HTMLElement) {
    opener.current = from;
    setOpenId(id);
    if (!sheet.current?.open) sheet.current?.showModal();
  }
  function closeSheet() {
    sheet.current?.close();
  }

  function onSaved(row: SituationRow) {
    setRows((current) => current.map((item) => (item.id === row.id ? row : item)));
  }

  // The board keeps its own copy of rows; bumping its key remounts it after a unit is added, edited, or deleted.
  const [boardVersion, setBoardVersion] = useState(0);
  function onAdded(row: SituationRow) {
    setRows((current) => [...current, row]);
    setBoardVersion((value) => value + 1);
  }
  function onUpdated(row: SituationRow) {
    setRows((current) => current.map((item) => (item.id === row.id ? row : item)));
    setBoardVersion((value) => value + 1);
  }
  function onRemoved(situationId: string) {
    setRows((current) => current.filter((item) => item.id !== situationId));
    setBoardVersion((value) => value + 1);
    if (openId === situationId) closeSheet();
  }

  const control =
    "min-h-11 rounded border border-[var(--control-border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";
  // Status and sort match the 45px, 12px-radius search field beside them.
  const filterControl = control.replace("min-h-11 rounded ", "h-[45px] rounded-[12px] ");
  const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
  const action =
    "ops-btn inline-flex min-h-11 items-center rounded border border-[var(--gold-dim)] px-3 text-sm font-medium text-[var(--gold-primary)] hover:bg-[var(--hover-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";
  const dot = probe.state === "menjawab" ? "bg-[var(--alert-green)]" : probe.state === "gagal" ? "bg-[var(--alert-red)]" : "bg-[var(--text-secondary)]";
  const opened = rows.find((row) => row.id === openId) ?? null;

  return (
    <OpsShell
      title="Kotamaops"
      subtitle={`${me.portal} · ${me.unit ?? "seluruh Kotamaops"}`}
      role={me.role}
      user={{ name: displayName, role: me.role }}
    >
      <KotamaopsTabs current="/operator" />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--text-secondary)]">
          <p role="status" className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
            {probeCopy(probe.state)}
            {probe.checkedAt && <span className="tabular-nums">Diperiksa {formatWib(probe.checkedAt)}.</span>}
          </p>
          <WibNow />
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <StatTile label="Kotamaops" value={totals.units} hint={totals.latestUpdate ? `Pembaruan terakhir ${formatWib(totals.latestUpdate)}` : "belum ada pembaruan"} />
          <StatTile label="Siaga" value={totals.siaga} tone={totals.siaga ? "var(--alert-red)" : undefined} hint="satuan berstatus siaga" />
          <StatTile label="Waspada" value={totals.waspada} tone={totals.waspada ? "var(--alert-orange)" : undefined} hint="satuan berstatus waspada" />
          <StatTile label="Kondusif" value={totals.kondusif} hint="satuan berstatus kondusif" />
          <StatTile label="Kejadian tersimpan" value={totals.incidentStored} hint={`${totals.deployed.toLocaleString("id-ID")} personel dikerahkan`} />
        </div>

        {/* Kelola sits beside the table only when the content area (not the viewport) fits both: the table needs ~57rem. */}
        <div className="@container">
        <div className={`grid items-start gap-4 ${canAdd ? "@[81rem]:grid-cols-[minmax(0,1fr)_22rem]" : ""}`}>
        <section id="daftar-situasi" aria-labelledby="daftar-judul" className={`${panel} min-w-0 scroll-mt-6`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="daftar-judul" className="text-sm font-semibold text-[var(--text-heading)]">Situasi Kotamaops</h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {canWrite ? "Pilih Perbarui untuk mengisi laporan situasi satuan." : "Pilih Lihat untuk membaca rincian satuan."}
              </p>
            </div>
            {/* One row from sm up: the search shrinks before Status or the sort button wrap. */}
            <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto sm:flex-nowrap">
              <label className="min-w-0 basis-full text-xs text-[var(--text-secondary)] sm:basis-64">
                Cari satuan atau lokasi
                {/* From Uiverse.io by LightAndy1 - https://uiverse.io/LightAndy1/tidy-pig-67 — MIT License, Copyright (c) LightAndy1 (LightAndy). Styles: .uv-search in globals.css */}
                <span className="uv-search mt-1">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="uv-search__icon">
                    <path d="M21.53 20.47l-3.66-3.66C19.195 15.24 20 13.214 20 11c0-4.97-4.03-9-9-9s-9 4.03-9 9 4.03 9 9 9c2.215 0 4.24-.804 5.808-2.13l3.66 3.66c.147.146.34.22.53.22s.385-.073.53-.22c.295-.293.295-.767.002-1.06zM3.5 11c0-4.135 3.365-7.5 7.5-7.5s7.5 3.365 7.5 7.5-3.365 7.5-7.5 7.5-7.5-3.365-7.5-7.5z" />
                  </svg>
                  <input
                    type="search"
                    name="cari-satuan"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Kodam, Koarmada, Jayapura…"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPage(1);
                    }}
                    className="uv-search__input"
                  />
                </span>
              </label>
              <label className="shrink-0 text-xs text-[var(--text-secondary)]">
                Status
                <select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as SituationStatus | "SEMUA");
                    setPage(1);
                  }}
                  className={`mt-1 block ${filterControl}`}
                >
                  <option value="SEMUA">Semua</option>
                  {SITUATION_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  setDirection((value) => (value === "baru" ? "lama" : "baru"));
                  setPage(1);
                }}
                className={`ops-btn shrink-0 ${filterControl}`}
                aria-label={`Urutan: ${direction === "baru" ? "terbaru dulu" : "terlama dulu"}. Ganti urutan`}
              >
                {direction === "baru" ? "Terbaru ↓" : "Terlama ↑"}
              </button>
            </div>
          </div>

          <div className="mt-4">
            {windowed.total === 0 ? (
              <p className="ops-fade rounded bg-[var(--bg-secondary)] px-4 py-6 text-sm text-[var(--text-secondary)]">
                {rows.length === 0 ? "Tidak ada Kotamaops pada cakupan akun ini." : "Tidak ada satuan yang cocok dengan pencarian atau status ini."}
              </p>
            ) : (
              <>
                <ul className="space-y-2 md:hidden">
                  {windowed.items.map((row, index) => (
                    <li key={row.id} style={{ "--i": index } as React.CSSProperties} className="ops-rise rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0">
                          <span className="font-medium text-[var(--text-heading)]">{row.code}</span>
                          <span className="block text-[var(--text-secondary)]">{row.name}</span>
                        </p>
                        <StatusBadge status={row.status} />
                      </div>
                      <p className="mt-2 tabular-nums text-xs text-[var(--text-secondary)]">
                        {row.location} · {row.incidentCount.toLocaleString("id-ID")} kejadian · {formatWib(row.updatedAt)}
                      </p>
                      <button type="button" onClick={(event) => openSheet(row.id, event.currentTarget)} className={`mt-2 ${action}`}>
                        {canWrite ? "Perbarui" : "Lihat"}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <caption className="sr-only">Situasi satuan dalam cakupan akun. Lokasi adalah markas satuan.</caption>
                    <thead className="text-xs text-[var(--text-secondary)]">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-medium">Satuan</th>
                        <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">Lokasi</th>
                        <th scope="col" className="px-3 py-2 font-medium">Status</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Personel</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Dikerahkan</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Kejadian</th>
                        <th scope="col" className="px-3 py-2 font-medium">Diperbarui</th>
                        <th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Tindakan</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {windowed.items.map((row, index) => (
                        <tr key={row.id} style={{ "--i": index } as React.CSSProperties} className={`ops-rise border-t border-white/10 hover:bg-[var(--hover-accent)] ${openId === row.id ? "bg-[var(--hover-accent)]" : ""}`}>
                          <td className="px-3 py-3 align-middle">
                            <span className="font-medium text-[var(--text-heading)]">{row.code}</span>
                            <span className="block whitespace-nowrap text-xs text-[var(--text-secondary)]">{row.name}</span>
                          </td>
                          <td className="hidden px-3 py-3 align-middle text-xs text-[var(--text-secondary)] lg:table-cell">
                            {row.location}
                            <span className="block">{row.region}</span>
                          </td>
                          <td className="px-3 py-3 align-middle"><StatusBadge status={row.status} /></td>
                          <td className="px-3 py-3 text-right align-middle tabular-nums">{row.personnel.toLocaleString("id-ID")}</td>
                          <td className="px-3 py-3 text-right align-middle tabular-nums">{row.deployed.toLocaleString("id-ID")}</td>
                          <td className="px-3 py-3 text-right align-middle tabular-nums font-medium text-[var(--text-heading)]">{row.incidentCount.toLocaleString("id-ID")}</td>
                          <td className="whitespace-nowrap px-3 py-3 align-middle text-xs tabular-nums text-[var(--text-secondary)]">{formatWib(row.updatedAt)}</td>
                          <td className="px-3 py-3 text-right align-middle">
                            <button type="button" onClick={(event) => openSheet(row.id, event.currentTarget)} className={action} aria-label={`${canWrite ? "Perbarui" : "Lihat"} ${row.code}`}>
                              {canWrite ? "Perbarui" : "Lihat"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
              <p>
                {windowed.total.toLocaleString("id-ID")} satuan · halaman {windowed.page.toLocaleString("id-ID")} dari {windowed.pages.toLocaleString("id-ID")}
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={windowed.page <= 1} onClick={() => setPage(windowed.page - 1)} className={`ops-btn ${control} disabled:opacity-40`}>
                  Sebelumnya
                </button>
                <button type="button" disabled={windowed.page >= windowed.pages} onClick={() => setPage(windowed.page + 1)} className={`ops-btn ${control} disabled:opacity-40`}>
                  Berikutnya
                </button>
              </div>
            </div>
          </div>
        </section>

        {canAdd && (
          <section aria-labelledby="tambah-judul" className="min-w-0">
            <details open className={panel}>
              <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-[var(--text-heading)]">
                <span id="tambah-judul">Kelola Kotamaops</span>
                <span className="mt-0.5 block pl-[1.1em] text-xs font-normal text-[var(--text-secondary)]">tambah, ubah, atau hapus satuan</span>
              </summary>
              <div className="mt-3">
                <KotamaopsManager canDelete={canDelete} onAdded={onAdded} onUpdated={onUpdated} onRemoved={onRemoved} />
              </div>
            </details>
          </section>
        )}
        </div>
        </div>

        <p className="max-w-3xl text-xs text-[var(--text-secondary)]">
          Status proses hanya menunjukkan aplikasi merespons /api/health (diperiksa tiap menit). Kesehatan CCTV dan feed peta dipantau di Peta situasi.
        </p>
      </div>

      {/* Side sheet. A native modal dialog traps focus, closes on Esc, and returns focus to the button that opened it. */}
      <dialog
        ref={sheet}
        aria-labelledby="formulir-judul"
        onClose={() => { setOpenId(null); opener.current?.focus(); }}
        onClick={(event) => { if (event.target === event.currentTarget) closeSheet(); }}
        className="ops-sheet m-0 ml-auto h-dvh max-h-none w-full max-w-[30rem] border-0 border-l border-white/10 bg-[var(--bg-primary)] p-0 text-[var(--text-primary)] backdrop:bg-black/50"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div className="min-w-0">
              <h2 id="formulir-judul" className="text-base font-semibold text-[var(--text-heading)]">{canWrite ? "Perbarui situasi" : "Rincian situasi"}</h2>
              {opened && <p className="truncate text-xs text-[var(--text-secondary)]">{opened.code} · {opened.name}</p>}
            </div>
            <button type="button" onClick={closeSheet} className="ops-btn inline-flex min-h-11 min-w-11 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold-primary)]">
              <X className="h-5 w-5" aria-hidden="true" />
              <span className="sr-only">Tutup</span>
            </button>
          </div>
          <div id="formulir-situasi" className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {openId && (
              <OperatorBoard key={`${boardVersion}-${openId}`} me={boardUser} initial={rows} initialId={openId} canWrite={canWrite} showChrome={false} onSaved={onSaved} />
            )}
          </div>
        </div>
      </dialog>
      <AtlasChat />
    </OpsShell>
  );
}

function StatusBadge({ status }: { status: SituationStatus }) {
  return <span className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold tracking-wide ${statusClass(status)}`}>{status}</span>;
}
