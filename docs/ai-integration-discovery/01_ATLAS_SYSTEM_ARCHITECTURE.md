# 01 — ATLAS System Architecture

## Tujuan

Mendokumentasikan arsitektur ATLAS yang benar-benar ada, untuk menentukan di mana Hermes dapat dipasang tanpa mengganggu sistem.

## Ruang lingkup

Struktur repository, runtime, framework, data, auth, job, storage, logging, audit, cache, konfigurasi (nama variabel saja), integrasi eksternal, deployment, modul laporan dan modul AI.

## Temuan aktual

### Stack

| Aspek | Temuan | Referensi | Status |
|---|---|---|---|
| Frontend | Next.js 16.4 App Router, React 19.2, Tailwind 4, MapLibre 6.7 | `package.json`, `src/app/` | EXISTING |
| Backend | Next.js Route Handlers (`src/app/api/**/route.ts`); tidak ada server backend terpisah untuk ops | `src/app/api/ops/*` | EXISTING |
| Runtime | Node.js (lokal: `~/.local/node22`); Node runtime, bukan edge | `start-local.sh` | EXISTING |
| Database | PostgreSQL 18 (lokal: cluster user `~/.local/share/atlas-pg`, port 5433; Docker: `postgres:18-alpine`) | `start-local.sh`, `docker-compose.yml:109` | EXISTING |
| ORM | Prisma 6.19, satu schema, 7 migration | `prisma/schema.prisma`, `prisma/migrations/` | EXISTING |
| API style | REST JSON + `multipart/form-data` (Lapsit); tanpa versioning, tanpa OpenAPI | `src/app/api/ops/lapsit/route.ts` | EXISTING |
| Authentication | Cookie `atlas_ops` berisi payload ditandatangani HMAC-SHA256, umur 8 jam / 14 hari (remember), versi sesi untuk pencabutan | `src/lib/ops/session.ts:1-3`, `src/lib/ops/gate.ts:55` | EXISTING |
| Authorization | Fungsi peran di `access.ts` + pagar global `src/proxy.ts` + pemeriksaan ulang di setiap route/page | `src/lib/ops/access.ts:23-131`, `src/proxy.ts:8` | EXISTING |
| Background jobs | Tidak ada worker/cron di aplikasi. Feed eksternal diambil di dalam request dan di-cache di memori | `src/lib/sourceCache.ts` | NOT IMPLEMENTED |
| Queue | Tidak ada | — | NOT IMPLEMENTED |
| File storage | Unggah logo Kotamaops (disajikan lewat `/api/ops/kotamaops/logo/[file]`). Tidak ada lampiran laporan | `src/lib/ops/kotamaops-logo.ts` | PARTIAL (bukan untuk laporan) |
| Logging | `console.error` di route; tidak ada log terstruktur | `src/app/api/ai/chat/route.ts:37` | PARTIAL |
| Audit trail | Tabel `AuthAudit` via `writeAudit()`; `SituationRevision` untuk situasi | `src/lib/ops/audit.ts:19`, `schema.prisma:108,151` | EXISTING |
| Caching | Cache memori per sumber (`sourceCache`), nginx cache (`atlas-cache`) untuk tile/feed | `src/lib/sourceCache.ts`, `docker-compose.yml:74` | EXISTING |
| Rate limiting | Peta di memori proses (`rateLimit`, `isRateLimited`) — hilang saat restart, tidak dibagi antar-instance | `src/lib/ops/rate-limit.ts`, `src/lib/ssrf-guard.ts:257` | EXISTING (single instance) |
| Konfigurasi | `.env` (nama variabel: `DATABASE_URL`, `OPS_SESSION_SECRET`, `HERMES_URL`, `HERMES_API_KEY`, `OPS_ADMIN_*`, token CCTV, `AIS_API_KEY`, dll.) | `.env.example` | EXISTING |
| Analytics | Umami (page view di proxy), `@vercel/analytics` terpasang | `src/proxy.ts:25`, `package.json` | EXISTING |

### Layanan pendukung

| Layanan | Fungsi | Port | Referensi |
|---|---|---|---|
| `atlas-intel` | Express; resolusi entitas OpenSanctions/Wikidata (`GET /resolve`). Tanpa auth, hanya localhost | 4000 | `intel/server.js:718`, `docker-compose.yml:97` |
| Hermes gateway | Hermes Agent (Nous Research) instance `~/.hermes-atlas`: API server OpenAI-compatible + WhatsApp bridge | 8642 (API), 3011 (bridge) | `docs/hermes-setup.md`, `~/.hermes-atlas/config.yaml` |
| Model AI | `deepseek/deepseek-v3.2` lewat OpenRouter (eksternal) | — | `~/.hermes-atlas/config.yaml` (`model.default`) |

### Deployment (docker-compose)

Layanan: `atlas` (app, `127.0.0.1:3000`), `atlas-migrate` (prisma migrate deploy), `atlas-cache` (nginx, 8443/8080), `atlas-intel`, `atlas-postgres` (`127.0.0.1:5433`), `atlas-backup`. Hermes berjalan di host, bukan container; container memakai `host.docker.internal:8642` (`docs/hermes-setup.md`). Lokal (WSL): `start-local.sh` + intel + Hermes dijalankan manual.

### Modul terkait laporan dan AI

| Modul | Lokasi | Status |
|---|---|---|
| Lapsit (laporan situasi kejadian) | `src/lib/ops/lapsit.ts`, `src/lib/ops/lapsit-scope.ts`, `src/app/api/ops/lapsit/**`, `src/app/(id)/lapsit/**`, `src/components/ops/lapsit-*.tsx` | EXISTING (uncommitted) |
| Situasi Kotamaops (status/personel/kejadian per satuan) | `src/app/api/ops/situations/**`, `src/components/ops/operator-dashboard.tsx` | EXISTING |
| Data karhutla statis (snapshot lapsit 5 Okt 2026, hard-coded) | `src/lib/karhutla-lapsit.ts` | EXISTING (statis) |
| Chat AI operator → Hermes | `src/app/api/ai/chat/route.ts`, `src/lib/ai-chat.ts`, `src/components/ops/atlas-chat.tsx` | EXISTING |
| Ringkasan alert heuristik (tanpa model) | `src/app/api/ai/overview/route.ts`, `src/lib/alert-digest.ts` | EXISTING (bukan untuk laporan) |
| Hermes CLI + hook | `~/.hermes-atlas/bin/atlas`, `~/.hermes-atlas/agent-hooks/only-atlas.py` | EXISTING (di luar repo) |

### Diagram komponen

```mermaid
flowchart LR
  subgraph Browser
    UI[Halaman ATLAS<br/>/peta /operator /dashboard /lapsit /pengguna]
    CHAT[Panel chat AI]
  end
  subgraph ATLAS_Next["ATLAS (Next.js 16, Node)"]
    PROXY[src/proxy.ts<br/>CSRF + sesi + admin gate]
    OPSAPI[/api/ops/*<br/>situations, lapsit, kotamaops, users, audit/]
    AICHAT[/api/ai/chat/]
    FEEDS[/api/earthquakes, weather, news, fires.../]
    LIB[src/lib/ops<br/>access, lapsit, audit, session]
  end
  PG[(PostgreSQL 18<br/>atlas_ops)]
  INTEL[atlas-intel :4000]
  subgraph Hermes["Hermes ~/.hermes-atlas"]
    GW[Gateway API :8642]
    WA[WhatsApp bridge :3011]
    HOOK[only-atlas.py<br/>pre_tool_call, fail-closed]
    CLI[bin/atlas]
  end
  LLM[(OpenRouter<br/>deepseek-v3.2)]
  EXT[(Sumber publik<br/>BMKG, MAGMA, FIRMS, GDELT, CCTV...)]

  UI --> PROXY --> OPSAPI --> LIB --> PG
  CHAT --> PROXY --> AICHAT
  AICHAT -- "Bearer HERMES_API_KEY" --> GW
  WA --> GW
  GW --> LLM
  GW -- terminal tool --> HOOK --> CLI
  CLI -- "HTTP + cookie akun hermes" --> PROXY
  CLI -- "psql langsung (situasi, perbarui)" --> PG
  FEEDS --> EXT
  FEEDS --> INTEL
```

Garis `CLI → PG` adalah jalur yang **melewati API** (lihat dokumen 12).

## Komponen yang harus dipertahankan

- `src/proxy.ts` dan `src/lib/ops/gate.ts` (CSRF lintas situs, sesi, admin API).
- `currentUser()` + fungsi peran di `access.ts` di setiap route.
- `parseLapsit()` sebagai satu-satunya validator Lapsit; `lapsitScope()` untuk scope Kodam.
- `writeAudit()` + `AuthAudit`; transaksi `Situation` + `SituationRevision`.
- Hook `only-atlas.py` dengan `fail_closed: true`; `platform_toolsets` minimal.
- Pemisahan instance `~/.hermes-atlas` dari profil Hermes lain.

## Status implementasi

Arsitektur inti EXISTING. Background job, queue, lampiran laporan, log terstruktur: NOT IMPLEMENTED.

## Keterbatasan

Kode Hermes dan proses WhatsApp bridge tidak diperiksa. Arsitektur produksi (TLS, firewall, systemd) hanya dari `docker-compose.yml` dan dokumen; belum diverifikasi berjalan.

## Kebutuhan integrasi

Hermes harus masuk lewat API ATLAS (jalur `CLI → PROXY`), bukan `psql`. Pemrosesan dokumen panjang butuh job asinkron (tidak tersedia; route chat dibatasi `maxDuration = 120`).

## Risiko

- Rate limit di memori: tidak efektif bila app di-scale >1 instance.
- Tidak ada queue: ekstraksi dokumen besar akan menahan request HTTP.
- Data operasional dikirim ke penyedia model eksternal.

## Rekomendasi

1. Pertahankan Next.js route handler sebagai satu-satunya pintu tulis.
2. Tambahkan endpoint additive untuk Hermes (dokumen 11) dan hapus akses `psql` dari CLI.
3. Untuk pemrosesan dokumen, mulai sinkron dengan batas ukuran; pertimbangkan job table + worker hanya bila volume membutuhkan.
