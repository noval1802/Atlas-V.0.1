# 07 — ATLAS Validation and Deduplication

## Tujuan

Menginventarisasi validasi yang ada dan membedakan laporan baru, duplikat, pembaruan, koreksi, konflik, dan belum terverifikasi.

## Ruang lingkup

Lapsit, Situation, CLI Hermes.

## Temuan aktual

| Mekanisme | Temuan | Ref | Status |
|---|---|---|---|
| Schema validation | `parseLapsit` (FormData), `parseSituation`, `parseNewKotamaops`, `parseChatMessages`; tanpa library skema (zod dll.) | `lapsit.ts:102`, `access.ts:208,264`, `ai-chat.ts:37` | EXISTING |
| Form validation | Atribut HTML | `lapsit-fields.tsx` | EXISTING |
| DB constraint | NOT NULL, FK, unique `clientKey`, unique `Situation.kotamaopsId`, unique `Kotamaops.code` | schema | EXISTING |
| Duplicate detection (isi) | Tidak ada pembandingan waktu/tempat/jenis | — | NOT IMPLEMENTED |
| Idempotency | `clientKey` unik; kiriman ulang → `{id, duplicate:true}`; balapan ditangani P2002 | `api/ops/lapsit/route.ts:22-58` | EXISTING |
| Conflict handling | Verifikasi: `updateMany where status=DRAF` → 409 bila sudah diproses | `[id]/route.ts:30,46` | EXISTING |
| Situation conflict | Tidak ada optimistic lock; simpan terakhir menang (riwayat tetap tercatat). Klien menahan satu simpan per baris | `situation-save.ts:31` | PARTIAL |
| Master data reference | Kotamaops dicek ada; pilihan dicek terhadap daftar | `route.ts:30` | EXISTING |
| Tanggal/waktu | Kalender valid; **tidak** dicek urutan (kejadian ≤ pembuatan) atau masa depan | `lapsit.ts:123` | PARTIAL |
| Angka | Bulat ≥0; situasi `deployed ≤ personnel` | `access.ts:221` | EXISTING |
| Status | Transisi hanya dari DRAF | `[id]/route.ts:21` | EXISTING |
| Relasi | Scope Kodam pada buat/verifikasi | `route.ts:26`, `lapsit-scope.ts` | EXISTING |
| Audit perubahan | `lapsit_create/approve/reject` di `AuthAudit` | `[id]/route.ts:33,55` | EXISTING |

### Cara sistem membedakan kasus

| Kasus | Bagaimana sekarang | Status |
|---|---|---|
| Laporan baru | Setiap `clientKey` baru = baris baru | EXISTING |
| Laporan duplikat (kiriman ulang form sama) | `clientKey` sama | EXISTING |
| Laporan duplikat (dua pelapor, kejadian sama) | Tidak dibedakan; menjadi dua baris | NOT IMPLEMENTED |
| Pembaruan laporan (perkembangan kejadian) | Tidak ada relasi antar-Lapsit | NOT IMPLEMENTED |
| Koreksi laporan | Hanya saat DRAF (verifikasi); FINAL tidak dapat diubah | PARTIAL |
| Informasi bertentangan | Tidak dideteksi | NOT IMPLEMENTED |
| Belum terverifikasi | `status=DRAF` | EXISTING |

### Validasi tambahan yang diusulkan (PROPOSED, tidak diimplementasikan)

Deterministik (kode):
1. `waktuKejadian ≤ waktuPembuatan + toleransi` dan tidak di masa depan (> sekarang + 15 menit) → peringatan, bukan penolakan, untuk draf.
2. Kandidat duplikat: Lapsit dalam ±6 jam, Kotamaops sama, jenis sama, kemiripan `tempat` (trigram/normalisasi) → daftar kandidat, bukan penolakan.
3. `clientKey` Hermes = `wa-<id pesan WhatsApp>` atau `doc-<hash isi>` agar pesan sama yang diproses ulang tidak membuat draf kedua (pola ini sudah dipakai di fixture uji `[id]/route.test.ts:36`: `"wa-msg-123"`).
4. Jumlah kerugian > 0 wajib punya satuan dan kondisi.
5. Endpoint pemeriksaan duplikasi read-only (dokumen 11).

Peran model AI: hanya mengusulkan "kemungkinan duplikat/pembaruan/bertentangan" beserta alasannya; keputusan di manusia saat verifikasi.

## Status implementasi

Validasi format dan idempotensi EXISTING. Deduplikasi isi, relasi pembaruan, deteksi kontradiksi NOT IMPLEMENTED.

## Keterbatasan

Volume data lokal sangat kecil (2 Lapsit); ambang deduplikasi belum dapat dikalibrasi.

## Kebutuhan integrasi

Endpoint kandidat duplikat; relasi antar-Lapsit; field peringatan di draf.

## Risiko

Pesan WhatsApp yang diteruskan beberapa grup dapat menghasilkan banyak draf untuk satu kejadian; tanpa dedup, statistik ganda bila semua disetujui.

## Rekomendasi

Mulai dengan `clientKey` berbasis ID pesan (murah, deterministik), lalu kandidat duplikat di halaman verifikasi. Jangan biarkan AI menggabungkan atau menolak laporan sendiri.
