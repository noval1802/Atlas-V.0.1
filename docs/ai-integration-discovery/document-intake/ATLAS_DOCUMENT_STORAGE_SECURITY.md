# ATLAS — Document Storage Security

Tanggal: 2026-12-09. READ-ONLY.

## Tujuan

Menentukan bagaimana dokumen asli disimpan, diperiksa, diakses, diaudit, dipertahankan, dan dihapus, serta risikonya terhadap model eksternal.

## 1. Kondisi existing

| Aspek | ATLAS | Hermes |
|---|---|---|
| Endpoint unggah dokumen | NOT IMPLEMENTED | — |
| Tabel dokumen | NOT IMPLEMENTED | `native-inputs` + `session_admissions` (internal Hermes) |
| Penyimpanan berkas | Hanya logo Kotamaops: `.cache/kotamaops-logo`, maks 512 KB, tipe diperiksa dari byte (`sniffLogo`), nama acak, disajikan lewat `/api/ops/kotamaops/logo/[file]` (`src/lib/ops/kotamaops-logo.ts:7-54`) | `cache/documents` 0700 |
| Kontrol akses berkas | Logo: semua pengguna login | Pemilik OS `wizard` |
| Pustaka PDF | Tidak ada (npm) | Tidak ada (Python Hermes) |
| Alat PDF di server | Ghostscript 10.07.1 (`/usr/bin/gs`). Tidak ada `pdfinfo`, `qpdf`, `mutool`, `tesseract` | sama |
| Audit | `AuthAudit` (tanpa aksi dokumen) | log gateway mencatat path |
| Retensi | Tidak ada | 24 jam cache; `native-inputs` terpisah |

## 2. Model penyimpanan yang diusulkan (PROPOSED)

| Elemen | Usulan | Alasan |
|---|---|---|
| Lokasi berkas | Direktori privat di luar `public/` dan terpisah dari `.cache` umum, mis. `ATLAS_DOC_DIR` (volume tersendiri, `0700`, pemilik proses app) | Desain 27 Okt 7a: laporan disimpan berakses terbatas |
| Nama berkas | `<sha256>.pdf` (content-addressed); nama asli hanya di DB | Tidak ada nama dinas di path; dedup alami |
| Tabel `Dokumen` | `id, sha256 (unique), ukuran, mime, namaAsli, halaman, terenkripsi, teksPerHalaman Json, status (DITERIMA/PERLU_PERIKSA/DITOLAK/DIPROSES/DIARSIPKAN/DIHAPUS), kanal (UNGGAH/WHATSAPP), pengirim (teks + userId?), diterimaAt, kotamaopsId?, kelasData, dihapusAt` | Inbox, audit, retensi |
| Relasi | `Lapsit.dokumenId?` (additive) | Draf dapat ditelusuri ke dokumen |
| Akses | Unduh hanya lewat route berautentikasi; scope per peran/Kotamaops; opsional daftar per orang (D5); `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` | PDF tidak dirender inline dari origin ATLAS |
| Enkripsi saat diam | Pertimbangkan AES-256-GCM. Pola sudah ada di `TptSession` (`src/lib/tpt-vault.ts`) | Cadangan dan disk |
| Cadangan | Ikut klasifikasi yang sama (desain 27 Okt 7a) | — |

## 3. Batas masukan (PROPOSED, angka menunggu D7)

- Ukuran maksimum per berkas (usul awal 20 MiB). Ditolak sebelum dibaca seluruhnya, dengan pola `read-capped`/limit body.
- Jumlah halaman maksimum (usul awal 300).
- Hanya `application/pdf` berdasarkan **magic bytes** `%PDF-`, bukan ekstensi atau mime pengirim.

## 4. Proses Ghostscript yang aman

- Selalu `-dSAFER` (tanpa akses berkas lain), dengan `timeout`, tanpa jaringan. Jalankan sebagai proses anak dengan env kosong (pelajaran SR-06).
- Batasi CPU/memori (`ulimit`/cgroup) karena PDF dapat dibuat untuk menghabiskan sumber daya.
- Jangan pernah meneruskan nama berkas asli ke baris perintah. Gunakan path `<sha256>.pdf`.

## 5. Deteksi kondisi PDF (TERVERIFIKASI dengan PDF sintetis)

Uji di scratchpad sesi; berkas dibuat dengan Ghostscript dari PostScript buatan sendiri.

| Berkas sintetis | Magic `%PDF-` | `/Encrypt` | Jumlah halaman (gs) | Teks per halaman (karakter) | Pesan Ghostscript | Kode keluar gs |
|---|---|---|---|---|---|---|
| `valid.pdf` (3 halaman, halaman 3 kosong) | ya | 0 | 3 | 76, 44, **0** | — | 0 |
| `image-only.pdf` (gambar, tanpa teks) | ya | 0 | 1 | **0** | — | 0 |
| `encrypted.pdf` (sandi pengguna) | ya | 1 | gagal | — | "This file requires a password for access." | **0** |
| `truncated.pdf` (900 byte pertama) | ya | 0 | gagal | — | "Catalog dictionary not located in file" | **0** |
| `fake.pdf` (teks diberi `.pdf`) | **tidak** | 0 | gagal | — | "Error: /undefined" | 0 |
| `encrypted.pdf` + sandi benar | — | — | — | teks terbaca | — | 0 |

Aturan klasifikasi deterministik (PROPOSED):

| Kondisi | Aturan | Status dokumen |
|---|---|---|
| Bukan PDF | magic ≠ `%PDF-` | DITOLAK |
| Terenkripsi | `/Encrypt` ada **atau** pesan "requires a password" | PERLU_PERIKSA (minta versi tanpa sandi; jangan menebak sandi) |
| Rusak / tidak lengkap | pesan "Catalog dictionary not located", "Couldn't initialise file", tidak ada `%%EOF` di akhir, atau jumlah halaman gagal | PERLU_PERIKSA / DITOLAK |
| Kosong | semua halaman 0 karakter teks **dan** render tanpa piksel non-putih | PERLU_PERIKSA |
| Pindaian / gambar | 0 karakter teks tetapi halaman berisi gambar | PERLU_PERIKSA (butuh OCR, D6) |
| Sebagian terbaca | sebagian halaman 0 karakter | Diterima, dengan daftar halaman tanpa teks ditampilkan |
| Normal | semua halaman punya teks | DITERIMA |

**Penting:** Ghostscript mengembalikan kode keluar 0 bahkan saat gagal. Klasifikasi harus memakai pesan stderr dan hasil hitung halaman, bukan kode keluar.

Keterbatasan: `%%EOF` di akhir berkas bukan bukti lengkap (PDF inkremental). Kombinasikan dengan keberhasilan baca katalog dan jumlah halaman.

## 6. Checksum dan duplikasi

| Uji sintetis | Hasil |
|---|---|
| `valid.pdf` vs salinan berganti nama `duplicate-renamed.pdf` | SHA-256 sama (`17afbc89…`) → terdeteksi duplikat |
| Berkas lain | SHA-256 berbeda |

Usulan:
- `sha256` UNIQUE di tabel `Dokumen`. Unggahan ulang mengembalikan dokumen yang sudah ada (pola sama dengan `clientKey` Lapsit).
- Batas: checksum hanya mendeteksi **byte sama**. PDF yang sama tetapi diekspor ulang, dipindai ulang, atau diteruskan dengan kompresi berbeda tidak terdeteksi. Untuk itu, bandingkan teks per halaman yang dinormalisasi (hash teks) sebagai kandidat "mungkin sama", dengan keputusan tetap di operator.
- `fileSha256` WhatsApp dapat dipakai sebagai pembanding cepat bila nanti diteruskan bridge/penangkap.

## 7. Audit (PROPOSED, memakai `writeAudit`)

| Aksi | Kapan | `detail` (tanpa isi dokumen) |
|---|---|---|
| `dokumen_terima` | berkas disimpan | id, sha256 singkat, ukuran, kanal |
| `dokumen_duplikat` | sha256 sudah ada | id lama |
| `dokumen_periksa` | status berubah oleh operator | id, status lama → baru |
| `dokumen_unduh` / `dokumen_buka` | setiap akses berkas asli | id |
| `dokumen_kirim_model` | teks dikirim ke Hermes/model | id, halaman, model, kelas data |
| `dokumen_arsip` / `dokumen_hapus` | retensi atau manual | id, alasan |

Nama berkas asli tidak dimasukkan ke `detail` karena dapat memuat perihal dinas.

## 8. Retensi dan penghapusan (PROPOSED, angka menunggu D4)

| Objek | Usulan awal | Mekanisme |
|---|---|---|
| Dokumen DITOLAK (bukan PDF/rusak) | 7 hari | Hapus berkas, baris tetap dengan `dihapusAt` |
| Dokumen asli diterima | Sesuai ketentuan arsip dinas (keputusan pemilik) | Arsip, bukan hapus otomatis |
| Teks hasil ekstraksi | Sama dengan dokumen asli | Kolom/berkas terkait |
| Cache Hermes | 24 jam (sudah ada). `native-inputs` dibersihkan manual setelah keputusan D1 | Housekeeping Hermes |
| Cadangan | Mengikuti dokumen asli | `ops/backup` |

Penghapusan berarti menghapus berkas dari disk **dan** cadangan sesuai jadwal; baris DB tetap untuk audit.

## 9. Risiko pengiriman dokumen ke model eksternal

| Risiko | Bukti | Tingkat |
|---|---|---|
| Isi dokumen operasional sudah pernah diproses model eksternal | Skill otomatis `process-operational-document` (21–22 Nov 2026) | Tinggi (ASUMSI kuat) |
| Nama berkas, caption, dan nama pengirim selalu masuk prompt | `gateway/run.py:2513-2518` | Sedang |
| Berkas diteruskan apa adanya (native admission) | `session_ingress_media.py` | UNKNOWN |
| Prompt injection di dalam dokumen | Dokumen adalah teks tak tepercaya | Tinggi bila agen punya tool tulis (lihat SR-04) |
| Sisa berkas di cache setelah proses | 104 berkas 2026-11-23 | Sedang |
| Penyedia menyimpan data | Kebijakan penyedia belum diverifikasi | Keputusan pemilik |

Mitigasi:
- Dokumen tidak dikirim ke model eksternal sampai keputusan D3/K5.
- Pemrosesan awal (ekstraksi, klasifikasi teknis) lokal.
- Bila dikirim, hanya halaman/bagian yang disetujui operator, dicatat di audit `dokumen_kirim_model`.

## 10. Status ringkas

| Kemampuan | Status |
|---|---|
| Penyimpanan asli berkontrol akses | NOT IMPLEMENTED (pola ada) |
| Pemeriksaan PDF | NOT IMPLEMENTED; layak dengan Ghostscript (terbukti) |
| Checksum | NOT IMPLEMENTED; layak (terbukti) |
| OCR | NOT IMPLEMENTED; butuh dependensi |
| Audit dokumen | NOT IMPLEMENTED; infrastruktur ada |
| Retensi | PARTIAL (Hermes) / NOT IMPLEMENTED (ATLAS) |
