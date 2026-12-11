# 17 — ATLAS Implementation Roadmap

## Tujuan

Urutan pengerjaan integrasi Hermes yang additive, aman, dan dapat dipakai bertahap.

## Ruang lingkup

Berdasarkan temuan dokumen 01–16. Tidak ada yang diimplementasikan pada tahap discovery.

## Urutan yang direkomendasikan

| Tahap | Isi | Kelas | Prasyarat | Hasil yang dapat dipakai |
|---|---|---|---|---|
| 0 | Commit modul Lapsit yang ada (kode + 2 migration) | — | Review | Basis stabil |
| 1 | Tutup celah keamanan: CLI tanpa `psql`; cabut tulis `perbarui` dari WhatsApp/chat atau ganti jadi usulan; selaraskan `CHAT_SYSTEM` dan `hermes-setup.md`; uji T18/T19 | CONFIG + REFACTOR kecil | Keputusan K1, K2 | Data isolation dan tidak ada tulis AI tanpa persetujuan |
| 2 | Peran/akun layanan `HERMES` + `canDraftLapsit` | ADDITIVE | K3 | Least privilege |
| 3 | Endpoint `GET /api/ops/lapsit/opsi`, `POST /validasi`, `POST /draf` (status dipaksa DRAF), batas `pesanAsli`, audit `lapsit_draft_create` | ADDITIVE | Tahap 2 | Jalur draf resmi |
| 4 | `Lapsit.aiDraft`/`aiMeta` + diff di halaman verifikasi | ADDITIVE | Tahap 3 | Koreksi dapat diaudit |
| 5 | Ekstraksi: route ATLAS → Hermes (opsi B) dengan kontrak JSON dokumen 13, maks 2 koreksi; input tempel teks manual | ADDITIVE | K4, K5 | Operator menempel pesan, mendapat draf |
| 6 | Kandidat duplikat (`client_key` dari ID pesan + query ±6 jam) di verifikasi | ADDITIVE | Tahap 3 | Kurangi laporan ganda |
| 7 | `GET /api/ops/lapsit` berscope + rekap statistik deterministik | ADDITIVE | — | Bahan ringkasan |
| 8 | Ringkasan berujuk sumber (`AiProduct` DRAF → setujui) | ADDITIVE | K6 | Ringkasan periode |
| 9 | Penangkap WhatsApp hanya-baca (desain 27 Okt) | ADDITIVE (layanan baru) | K7 | Input otomatis |
| 10 | Haljol, Kesimpulan, Saran, lapsit harian (Word/PDF), alur paraf | ADDITIVE | K8, K9 | Produk lapsit harian |

Tahap 1 didahulukan karena celahnya ada sekarang, tidak bergantung pada fitur baru.

## Keputusan yang dibutuhkan dari pemilik sistem

| ID | Keputusan |
|---|---|
| K1 | Apakah Hermes (chat/WhatsApp) boleh tetap mengubah situasi Kotamaops langsung, atau harus lewat persetujuan? |
| K2 | Chat untuk Operator Kodam: tanpa tool (hanya data berscope) atau dengan identitas penanya diteruskan? |
| K3 | Peran baru `HERMES` di `OpsRole` atau akun biasa dengan flag? Peran mana yang boleh menyetujui draf (sekarang termasuk PIMPINAN)? |
| K4 | Arah integrasi ekstraksi: opsi A (Hermes → ATLAS via tool, perlu toolset `file`) atau opsi B (ATLAS → Hermes)? |
| K5 | Model untuk data laporan: penyedia eksternal (keputusan 30 Okt: boleh) atau lokal (konsep 27 Okt: laporan *Rahasia* butuh keputusan pimpinan dan penyimpanan terbatas)? Perlu satu keputusan tertulis yang berlaku. |
| K6 | Format dan template resmi ringkasan/lapsit harian; batas periode (09.00–09.00 WIB?) |
| K7 | Nomor WhatsApp untuk penangkap pesan (nomor dinas yang sama atau nomor kedua) |
| K8 | Kriteria resmi Haljol dan pejabat yang menetapkan |
| K9 | Alur paraf (digital/kertas) dan jabatan penyetuju |
| K10 | Daftar resmi MOTIF, jenis/kondisi/satuan kerugian (sekarang contoh) |
| K11 | Field tambahan Lapsit (kronologi, tindakan, koordinat, lampiran)? |
| K12 | Retensi laporan mentah (`pesanAsli`) dan draf yang ditolak |

## Status implementasi

Semua tahap PROPOSED.

## Keterbatasan

Estimasi waktu tidak diberikan; bergantung keputusan K1–K12.

## Risiko

Melompat ke tahap 5+ sebelum tahap 1 menumpuk kemampuan AI di atas celah scope dan tulis langsung.

## Rekomendasi

Kerjakan tahap 0–4 sebagai satu paket kecil; itu sudah memberi jalur draf yang aman tanpa bergantung pada pilihan model.
