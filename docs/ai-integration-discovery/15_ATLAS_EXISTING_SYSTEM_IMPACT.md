# 15 — ATLAS Existing System Impact

## Tujuan

Menilai dampak integrasi Hermes terhadap sistem yang berjalan dan mengklasifikasikan perubahan.

## Ruang lingkup

Rencana integrasi pada dokumen 11–14 (opsi B: ATLAS → Hermes untuk ekstraksi, endpoint DRAF additive).

## Temuan aktual dan klasifikasi

Kelas: **NO CHANGE**, **CONFIG** (konfigurasi saja), **ADDITIVE**, **REFACTOR**, **BREAKING**.

| Area | Dampak | Kelas | Catatan |
|---|---|---|---|
| Database | Kolom baru nullable di `Lapsit` (`aiDraft`, `aiMeta`), tabel baru (`LapsitRevision`, `AiProduct`, opsional `LapsitLink`) | ADDITIVE | Migration baru; tidak mengubah kolom lama |
| Backend | Endpoint `opsi`, `validasi`, `draf`, `GET lapsit`, `kandidat-duplikat`; fungsi peran baru `canDraftLapsit` | ADDITIVE | `parseLapsit` dipakai ulang tanpa diubah |
| `POST /api/ops/lapsit` | Tetap | NO CHANGE | Jangan dipakai Hermes |
| `PATCH /api/ops/lapsit/{id}` | Simpan snapshot draf sebelum ditimpa | ADDITIVE (kecil) | Perilaku untuk pengguna sama |
| Frontend | Halaman verifikasi: tampilkan diff `aiDraft` vs isian dan kandidat duplikat | ADDITIVE | Form tetap |
| API eksisting | Tidak ada perubahan kontrak | NO CHANGE | |
| Business logic | Status DRAF sudah ada | NO CHANGE | |
| Performance | Panggilan ke Hermes 10–110 detik; harus di route terpisah dengan timeout | ADDITIVE | Tidak menyentuh route lain |
| Authentication | Akun layanan Hermes memakai login yang sama | NO CHANGE | |
| Authorization | Peran baru `HERMES` (enum `OpsRole`) **atau** flag akun | ADDITIVE (enum) | Menambah nilai enum Postgres: migration, aman. Kode yang meng-*switch* peran (`portalLabel`, `homeForRole`) perlu ditinjau |
| Dashboard | Tidak membaca Lapsit | NO CHANGE | |
| Laporan existing | Baris lama tidak berubah; `aiDraft` null | NO CHANGE | |
| Pengguna existing | Tidak berubah | NO CHANGE | |
| Deployment | Hermes tetap di host; env tidak bertambah untuk opsi B | NO CHANGE / CONFIG | |
| Security hook | Opsi B: tidak perlu subperintah baru. Bila subperintah `situasi` dialihkan ke API: tidak perlu ubah hook | NO CHANGE | Opsi A butuh ubah hook (`SUBCOMMANDS`) |
| ATLAS CLI | `situasi`/`perbarui` diganti dari `psql` ke API | REFACTOR (di luar repo) | Keluaran harus sama agar Hermes tetap paham |
| Hermes config | Cabut `terminal` dari `whatsapp` atau hapus `perbarui`; selaraskan prompt chat | CONFIG | Mengubah kemampuan yang sekarang dipakai pengguna → perlu persetujuan |
| `CHAT_SYSTEM` | Teks disesuaikan dengan tool yang benar-benar ada | REFACTOR (kecil) | |
| `docs/hermes-setup.md` | Diperbarui | CONFIG/dokumen | |
| `karhutla-lapsit.ts` (statis) | Tidak tersentuh oleh rencana ini; rencana karhutla PDF (desain 30 Okt) terpisah | NO CHANGE | |

Tidak ada perubahan yang diklasifikasikan **BREAKING** dalam rencana yang diusulkan. Mencabut `atlas perbarui` dari WhatsApp adalah perubahan perilaku yang dirasakan pengguna (bukan breaking secara API).

## Status implementasi

Belum ada perubahan apa pun (discovery).

## Keterbatasan

Dampak performa model belum diukur; tergantung model dan panjang teks.

## Kebutuhan integrasi

Migration additive, endpoint baru, penyesuaian CLI/config Hermes.

## Risiko

- Modul Lapsit masih uncommitted: perubahan baru harus menunggu modul ini di-commit agar riwayat jelas.
- Menambah nilai enum `OpsRole` memengaruhi semua tempat yang memetakan peran (UI manajemen pengguna).

## Rekomendasi

Commit modul Lapsit lebih dulu, lalu kerjakan perubahan additive dalam urutan dokumen 17. Perubahan config Hermes dilakukan terpisah dan dicatat.
