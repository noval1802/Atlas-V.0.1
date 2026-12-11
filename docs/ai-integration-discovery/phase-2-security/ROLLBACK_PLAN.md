# ATLAS Phase 2 — Rollback Plan

Tanggal: 2026-12-09. PLAN ONLY.

## Prinsip

1. Setiap gelombang dapat dikembalikan sendiri tanpa mengembalikan gelombang lain.
2. Rollback **tidak** boleh melepas `fail_closed: true` atau menghapus hook. Bila hook bermasalah, keadaan aman adalah terminal terblokir, bukan terbuka.
3. Rollback keamanan dilakukan hanya bila perbaikan merusak fitur kritis. Kembali ke keadaan rentan adalah keputusan pemilik dan dicatat.
4. Tidak ada rollback yang menghapus data laporan atau audit.

## Persiapan sebelum setiap gelombang

| Langkah | Perintah/cara | Catatan |
|---|---|---|
| Cadangan DB | Mekanisme yang ada di `ops/backup/` (Docker), atau `pg_dump` lokal ke direktori aman | Perlakukan sebagai data rahasia |
| Salin config Hermes | `config.yaml`, `.env`, `SOUL.md`, `workspace/AGENTS.md`, `bin/atlas`, `agent-hooks/only-atlas.py` → salinan bertanggal (pola `*.bak-YYYYMMDD` sudah dipakai di `~/.hermes-atlas`) | Pertahankan izin `600`/`700` |
| Catat baseline | `npx vitest run`, hook `--self-check`, `/api/health/ready`, jumlah `SituationRevision` dan `AuthAudit` | Untuk pembanding |
| Commit kode | Setiap perubahan kode satu commit tersendiri (setelah SR-12) | Memudahkan `git revert` |

## Rollback per butir

| ID | Pemicu rollback | Langkah rollback | Verifikasi setelah rollback | Catatan keamanan |
|---|---|---|---|---|
| SR-01 | `atlas situasi` gagal atau keluaran salah | Pulihkan `bin/atlas` dari salinan | `atlas situasi` 30 baris; self-check ok | Kembali ke akses psql; catat sebagai risiko terbuka |
| SR-02 | Chat tidak dapat menjawab pertanyaan penting | (a) Pulihkan `platform_toolsets.api_server`; restart gateway. (b) `git revert` commit blok feed | Chat menjawab; T18 dicatat gagal | Kebocoran scope kembali terbuka |
| SR-03 | Pengguna sah tidak dilayani | Tambahkan nomornya ke allowlist (bukan mengosongkan allowlist); restart gateway | Pesan uji dilayani | Jangan kembali ke kebijakan "semua" |
| SR-04 cepat / SR-05 sementara | Fitur baca yang dibutuhkan ternyata 403 untuk ANALYST | Kembalikan peran `hermes` ke OPERATOR_PUSDALOPS lewat `/pengguna` (tercatat di audit) | `atlas get` endpoint itu 200 | Tulis situasi oleh AI kembali mungkin |
| SR-04 rapi / SR-07 | Hook menolak perintah baca yang sah | Pulihkan `only-atlas.py` dari salinan; jalankan `--self-check` | `self-check ok`; `hermes hooks list` allowed | Jangan menonaktifkan hook atau `fail_closed` |
| SR-05 target | Migration/role baru menimbulkan error | `git revert` commit kode; enum Postgres yang sudah ditambah **dibiarkan** (nilai enum tidak dapat dihapus dengan mudah dan tidak berbahaya bila tidak dipakai); kembalikan akun ke ANALYST | `npx vitest run` = baseline; login normal | Tidak menghapus data |
| SR-06 | jq gagal dengan `env -i` (PATH salah) | Perbaiki PATH di CLI. Bila darurat, pulihkan CLI dari salinan | `atlas gempa` jalan | `jq env` kembali terbuka |
| SR-06 (start bersih) | Gateway gagal start tanpa variabel tertentu | Tambahkan **hanya** variabel yang dibutuhkan ke `~/.hermes-atlas/.env`, bukan mewarisi shell | Gateway `/health` ok | — |
| SR-08 | Audit menimbulkan error simpan | `git revert` commit. `writeAudit` sudah menelan error (`audit.ts:37-39`), jadi simpan seharusnya tidak gagal | Simpan situasi berhasil | — |
| SR-09 | Model baru tidak memadai | Pulihkan `model` dari salinan config **hanya bila** sesuai keputusan K5 | Chat menjawab | Pengiriman data eksternal kembali; perlu dasar keputusan |
| SR-10 | Aplikasi tidak dapat terhubung ke DB | Pulihkan `pg_hba.conf` dari salinan; `pg_ctl reload`; kembalikan `DATABASE_URL` | `/api/health/ready` ok | Kembali ke `trust` lokal |
| SR-11 | — | Pulihkan dokumen/teks dari git atau salinan | — | — |
| SR-12 | Commit salah isi | Belum di-push: `git reset --soft HEAD~1` lalu susun ulang (dengan persetujuan). Sudah di-push: `git revert` | `git status`, vitest baseline | Jangan `reset --hard` pada working tree yang memuat perubahan belum di-commit |

## Rollback darurat (insiden keamanan)

Bila ada dugaan AI melakukan aksi tidak sah atau bocor data:

1. Hentikan gateway Hermes. ATLAS tetap berjalan; chat menampilkan "Asisten sedang tidak tersedia" (`docs/hermes-setup.md`).
2. Nonaktifkan akun `hermes` di `/pengguna`. `sessionVersion`/status akun menolak sesi yang ada (`access.ts:158`).
3. Rotasi `HERMES_API_KEY` (ATLAS dan Hermes), kata sandi akun `hermes`, dan kunci provider model.
4. Ambil bukti: `AuthAudit`, `SituationRevision` (aktor `hermes`), log Hermes. Jangan menyalin isi ke layanan luar.
5. Pulihkan dari salinan config yang terakhir diketahui aman. Jalankan ST-01…ST-24 sebelum mengaktifkan kembali.

## Catatan

- Langkah rollback yang mengubah DB (peran user) tercatat sendiri di `AuthAudit` karena dilakukan lewat `/pengguna`.
- Rollback tidak dijalankan pada fase ini.
