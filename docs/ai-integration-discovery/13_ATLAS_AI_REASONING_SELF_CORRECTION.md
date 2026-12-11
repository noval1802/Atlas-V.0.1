# 13 — ATLAS AI Reasoning and Self-Correction

## Tujuan

Menilai mekanisme pemrosesan AI yang ada dan mengusulkan alur bertahap dengan pembagian tugas yang jelas antara model, kode, database, dan manusia.

## Ruang lingkup

`src/lib/ai-chat.ts`, `src/app/api/ai/*`, konfigurasi dan skill Hermes.

## Temuan aktual

| Mekanisme | Temuan | Ref | Status |
|---|---|---|---|
| AI processing | Chat lewat Hermes; heuristik overview tanpa model | `ai/chat/route.ts`, `ai/overview/route.ts` | EXISTING |
| Structured output | Tidak ada; balasan chat berupa teks | `chatReply` `ai-chat.ts:53` | NOT IMPLEMENTED |
| JSON schema | Tidak ada untuk keluaran AI | — | NOT IMPLEMENTED |
| Prompt management | `CHAT_SYSTEM` konstanta di kode; SOUL.md + AGENTS.md di Hermes; tanpa versi | `ai-chat.ts:21`, `~/.hermes-atlas/SOUL.md`, `workspace/AGENTS.md` | PARTIAL |
| Reasoning workflow | Didefinisikan di SKILL.md (10 fase), tidak dapat dijalankan | `SKILL.md` | PARTIAL (dokumen) |
| Data validation hasil AI | Tidak ada | — | NOT IMPLEMENTED |
| Output verification | Tidak ada | — | NOT IMPLEMENTED |
| Retry | Tidak ada; 429 → 503 ke pengguna | `ai/chat/route.ts:40` | NOT IMPLEMENTED |
| Error handling | Timeout 110 detik, pesan generik, log 300 karakter | `ai/chat/route.ts:33-44` | EXISTING |
| Human review | Halaman verifikasi DRAF | `lapsit/verifikasi/**` | EXISTING |
| Approval workflow | Setujui/Tolak DRAF Lapsit | `api/ops/lapsit/[id]` | EXISTING |
| Model provider abstraction | Hermes memilih model (`model: "hermes-agent"` dari ATLAS); ganti model cukup di `config.yaml` | `ai/chat/route.ts:31`, `config.yaml` | EXISTING |
| AI processing history | Riwayat sesi di Hermes (`state.db`, `sessions/`); tidak ada di ATLAS | `~/.hermes-atlas/` | PARTIAL (di luar ATLAS) |

## Alur usulan (PROPOSED)

```mermaid
flowchart TD
  R[RECEIVE<br/>pesan/dokumen + metadata] --> E[EXTRACT<br/>model → JSON]
  E --> C[CLASSIFY<br/>model usul pilihan dari daftar opsi]
  C --> N[NORMALIZE<br/>kode: tanggal, zona, angka]
  N --> V[VALIDATE<br/>kode: /validasi = parseLapsit]
  V -->|gagal & percobaan < 2| CO[CORRECT<br/>model menerima pesan error persis]
  CO --> N
  V -->|gagal setelah 2x| ST[STOP: draf dengan catatan kesalahan,<br/>field bermasalah dikosongkan]
  V --> A[ANALYZE<br/>kode: kandidat duplikat; model: catatan]
  A --> RV[REVIEW<br/>model memeriksa kutipan vs pesan asli]
  RV --> RE[REVALIDATE<br/>kode]
  RE --> D[DRAFT<br/>POST /api/ops/lapsit/draf]
  ST --> D
  D --> AP[APPROVAL<br/>operator di /lapsit/verifikasi]
  AP --> P[PERSIST FINAL<br/>backend + audit]
```

### Pembagian tugas

| Tahap | Pelaksana | Alasan |
|---|---|---|
| RECEIVE | Hermes (WhatsApp/chat) atau penangkap terpisah (desain 27 Okt) | Menyimpan teks asli utuh |
| EXTRACT | Model AI (Hermes skill) | Bahasa bebas → field |
| CLASSIFY | Model AI, dibatasi daftar dari `GET /opsi` | Pilihan tertutup |
| NORMALIZE | Hermes tool (kode) | Deterministik, bukan tebakan model |
| VALIDATE | Backend `parseLapsit` lewat `/validasi` | Satu sumber kebenaran |
| ANALYZE (duplikat) | Backend query + rule | Deterministik |
| REVIEW (kutipan) | Model + rule (setiap nilai harus muncul di pesan) | Anti-halusinasi |
| CORRECT | Model, maksimal 2 putaran | Batasi biaya dan loop |
| DRAFT | Backend endpoint draf | Status dipaksa server |
| APPROVAL | Pengguna berwenang | Keputusan manusia |
| PERSIST | Backend + DB (constraint, audit) | Integritas |

### Batas koreksi mandiri

- Maksimal **2** putaran CORRECT per draf; error yang sama dua kali berturut-turut → berhenti lebih awal.
- Saat berhenti: field bermasalah dikosongkan (form tetap menolak simpan sampai manusia mengisi), alasan dicatat di `aiMeta.kesalahan`.
- Model tidak boleh "memperbaiki" dengan mengarang nilai; bila sumber tidak menyebut, nilai = kosong + `tidak_tersedia`.

### Kontrak ekstraksi (sintetis)

```json
{
  "client_key": "wa-SINTETIS-0001",
  "fields": {
    "kotamaops": { "nilai": "SINTETIS-1", "kutipan": "Kodam Sintetis melaporkan", "keyakinan": "tinggi" },
    "waktu_kejadian": { "nilai": "2026-12-09T06:30", "asli": "pukul 06.30 Wita", "zona": "WITA" },
    "jenis_kejadian": { "nilai": "Bencana Alam", "kutipan": "banjir", "keyakinan": "sedang" },
    "motif": { "nilai": "Faktor alam", "keyakinan": "sedang" }
  },
  "tidak_terpetakan": ["Upaya evakuasi oleh Koramil Sintetis"],
  "tidak_tersedia": ["ket_pelaku", "sasaran"]
}
```

## Status implementasi

Komponen dasar (gateway, model abstraction, human review, approval) EXISTING. Structured output, validasi keluaran, retry, riwayat AI di ATLAS: NOT IMPLEMENTED.

## Keterbatasan

Kemampuan Hermes untuk structured output/JSON mode pada model terpilih belum diuji.

## Kebutuhan integrasi

Endpoint `opsi`, `validasi`, `draf`; skill ekstraksi Lapsit; tool CLI yang mengirim JSON tanpa karakter yang diblokir hook.

## Risiko

Hook menolak `$`, `\`, baris baru → JSON multi-baris atau teks pesan tidak bisa dilewatkan sebagai argumen terminal. Perlu mekanisme lain (lihat dokumen 14).

## Rekomendasi

Kerjakan validasi di backend, bukan di prompt. Model hanya mengusulkan; kode memutuskan sah/tidak; manusia memutuskan benar/tidak.
