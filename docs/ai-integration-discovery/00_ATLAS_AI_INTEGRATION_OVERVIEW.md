# 00 — ATLAS AI Integration Overview

Tanggal pemeriksaan: 2026-12-09. Basis: working tree branch `master` (commit `9bd957f` + perubahan belum di-commit, termasuk seluruh modul Lapsit).
Sifat: READ-ONLY DISCOVERY. Tidak ada kode, database, konfigurasi, atau layanan yang diubah.

## Tujuan

Memberi peta satu halaman tentang kondisi ATLAS saat ini sebagai dasar pengembangan Hermes Agent ATLAS, dan menjadi pintu masuk ke dokumen 01–18.

## Ruang lingkup

Repository `/home/wizard/Atlas-V.0.1`, instance Hermes `~/.hermes-atlas` (config, SOUL, AGENTS, hook, CLI `atlas`, skill), dan pembacaan agregat read-only database lokal (`BEGIN READ ONLY … ROLLBACK`, hanya `count`).

## Legenda status

| Status | Arti |
|---|---|
| EXISTING | Sudah diimplementasikan dan ditemukan di kode |
| PARTIAL | Sebagian ada (mis. skema/UI ada, jalur pengisian belum) |
| NOT IMPLEMENTED | Tidak ditemukan di kode |
| UNKNOWN | Tidak dapat diverifikasi dari repository |
| PROPOSED | Usulan, belum dibuat |

## Temuan utama (ringkas)

1. **Modul laporan inti = Lapsit (Laporan Situasi).** Tabel `Lapsit` (`prisma/schema.prisma:196`), parser/validator `parseLapsit` (`src/lib/ops/lapsit.ts:102`), API buat (`POST /api/ops/lapsit`) dan verifikasi (`PATCH /api/ops/lapsit/[id]`), halaman Buat / Daftar / Perlu Verifikasi. Seluruhnya **belum di-commit** (`git status`: `??`). — EXISTING (uncommitted)
2. **Alur draf AI → verifikasi operator sudah disiapkan di sisi ATLAS**: enum `LapsitStatus {DRAF, FINAL, DITOLAK}`, `LapsitSumber {MANUAL, HERMES}`, kolom `pesanAsli`, `verifierId/Name/At`, halaman verifikasi berdampingan dengan pesan asli. — EXISTING
3. **Jalur Hermes untuk MEMBUAT draf Lapsit tidak ada.** Tidak ada endpoint atau perintah CLI yang menulis `status=DRAF, sumber=HERMES`. `POST /api/ops/lapsit` selalu memakai default `FINAL/MANUAL`. — NOT IMPLEMENTED
4. **Haljol, ringkasan laporan, analisis, kesimpulan, rekomendasi** tidak memiliki tabel, field, endpoint, atau aturan di kode. — NOT IMPLEMENTED
5. **Integrasi Hermes yang berjalan**: chat operator `POST /api/ai/chat` → Hermes API server `127.0.0.1:8642`; Hermes membaca/menulis ATLAS lewat CLI `~/.hermes-atlas/bin/atlas` yang dibatasi hook `only-atlas.py` (fail-closed). — EXISTING
6. **Skill `executive-integrated-report`** ada sebagai SKILL.md, tetapi folder `scripts/`, `templates/`, `tests/`, `references/` kosong, dan toolset `skills` serta `file` dinonaktifkan di config ATLAS sehingga skill ini tidak dapat dijalankan pada profil ATLAS. — PARTIAL (dokumen saja)
7. **Temuan keamanan yang harus diputuskan sebelum integrasi** (rinci di dokumen 12): CLI `atlas situasi`/`perbarui` membaca database langsung lewat `psql` (melewati API dan scope peran); chat AI dapat melihat data semua Kotamaops lewat CLI meskipun pengguna adalah Operator Kodam; WhatsApp memiliki toolset `terminal` termasuk perintah tulis `perbarui`; model berjalan di penyedia eksternal (OpenRouter).

8. **Dua dokumen desain yang belum dibangun** memuat konteks domain dan keputusan penting: `docs/superpowers/specs/2026-10-27-agent-lapsit-design.md` (alur WhatsApp → Lapsit harian ke Panglima, bagian Haljol, Kesimpulan/Saran oleh manusia, penangkap pesan hanya-baca, laporan *Rahasia*) dan `docs/superpowers/specs/2026-10-30-atlas-hermes-lapsit-design.md` (ATLAS → Hermes, data boleh ke penyedia AI, karhutla PDF → DB). Keduanya berbeda sikap soal pengiriman data ke model eksternal.

## Peta dokumen

| No | Dokumen | Isi |
|---|---|---|
| 01 | System Architecture | Komponen, runtime, diagram Mermaid |
| 02 | Database Schema | Seluruh model Prisma + ERD |
| 03 | Data Dictionary | Field Lapsit dan pendukungnya |
| 04 | Report Input Workflow | Alur form → API → DB, titik integrasi |
| 05 | Classification & Extraction | Master data dan pemetaan ekstraksi |
| 06 | Data Cleaning & Correction | Normalisasi yang ada dan batas koreksi |
| 07 | Validation & Deduplication | Validasi, idempotensi, konflik |
| 08 | Haljol Discovery | Status fitur Haljol |
| 09 | Summary Generation | Status fitur ringkasan |
| 10 | Analysis / Conclusion / Recommendation | Status dan tempat penyimpanan draf |
| 11 | API Contract | Inventaris endpoint dan endpoint usulan |
| 12 | Security & Authorization | Peran, sesi, audit, risiko |
| 13 | AI Reasoning & Self-Correction | Pipeline usulan dan pembagian tugas |
| 14 | Hermes Integration Mapping | SOUL/AGENTS/SKILL/TOOLS/BACKEND |
| 15 | Existing System Impact | Klasifikasi perubahan |
| 16 | Testing Strategy | Skenario uji sintetis |
| 17 | Implementation Roadmap | Urutan pengerjaan |
| 18 | Context for ChatGPT | Ringkasan mandiri untuk AI lain |

## Keterbatasan

- Modul Lapsit belum di-commit; isinya bisa berubah sebelum masuk riwayat git.
- Kode Hermes (`/home/wizard/hermes`) tidak diperiksa; perilaku gateway, WhatsApp allowlist, dan hook diambil dari config dan dokumen.
- Nilai rahasia (`.env`, `atlas-cred`, cookie) tidak dibuka; hanya nama variabel yang dicatat.

## Rekomendasi inti

Bangun integrasi secara additive: Hermes menulis **hanya draf** (`DRAF/HERMES`) lewat endpoint API resmi dengan akun layanan berhak minimum, manusia tetap menyetujui di halaman verifikasi yang sudah ada. Tutup dulu jalur baca database langsung dan kebocoran scope (dokumen 12, 15, 17).
