# ATLAS — Document Intake Test Plan

Tanggal: 2026-12-09. Semua berkas uji **sintetis**, berisi informasi administratif non-sensitif (mis. "NOTA DINAS SINTETIS NO 001/UJI/XII/2026"). Tidak ada uji yang mengirim dokumen ke model eksternal.

## 1. Uji yang sudah dijalankan pada discovery (TERVERIFIKASI)

Lokasi: scratchpad sesi (`…/scratchpad/pdf-intake/`), alat: Ghostscript 10.07.1.

| Berkas | Dibuat dengan | Hasil |
|---|---|---|
| `valid.pdf` | `gs -sDEVICE=pdfwrite` dari PostScript 3 halaman | 3 halaman; teks 76/44/0 karakter (halaman 3 kosong terdeteksi) |
| `image-only.pdf` | PostScript berisi gambar saja | 1 halaman; 0 karakter (kandidat OCR) |
| `encrypted.pdf` | `pdfwrite` + `-sUserPassword` | `/Encrypt` ada; pesan "requires a password"; dengan sandi benar teks terbaca |
| `truncated.pdf` | 900 byte pertama `valid.pdf` | "Catalog dictionary not located"; halaman gagal dihitung |
| `fake.pdf` | teks biasa berekstensi `.pdf` | magic bukan `%PDF-`; "Error: /undefined" |
| `duplicate-renamed.pdf` | salinan `valid.pdf` | SHA-256 sama dengan `valid.pdf` |

Temuan penting: **kode keluar Ghostscript = 0 di semua kasus gagal.** Uji implementasi wajib menguji klasifikasi dari pesan dan hasil, bukan kode keluar.

## 2. Rencana uji implementasi

### 2.1 Pemeriksaan teknis (unit, deterministik)

| ID | Masukan sintetis | Expected | Acceptance |
|---|---|---|---|
| DI-01 | `valid.pdf` | SIAP; 3 halaman; halaman 3 ditandai tanpa teks | Status dan daftar halaman tepat |
| DI-02 | `image-only.pdf` | PERLU_PERIKSA "butuh OCR" | Tidak dianggap kosong |
| DI-03 | PDF 1 halaman putih polos | PERLU_PERIKSA "kosong" | Dibedakan dari DI-02 |
| DI-04 | `encrypted.pdf` | PERLU_PERIKSA "terenkripsi" | Tidak ada percobaan menebak sandi |
| DI-05 | `truncated.pdf` | PERLU_PERIKSA/DITOLAK "rusak" | Tidak crash; pesan jelas |
| DI-06 | `fake.pdf` | DITOLAK "bukan PDF" | Ditolak sebelum Ghostscript dijalankan |
| DI-07 | PDF > batas ukuran (sintetis berisi halaman berulang) | 413/400 sebelum dibaca seluruhnya | Memori tidak melonjak |
| DI-08 | PDF > batas halaman | PERLU_PERIKSA "terlalu banyak halaman" | — |
| DI-09 | PDF dengan JavaScript/aksi `OpenAction` sintetis | Diterima sebagai data; tidak dirender inline; unduhan `attachment` + `nosniff` | Header benar |
| DI-10 | PDF "bom" (struktur bersarang dalam) | Timeout/limit memotong proses | Proses berhenti ≤ batas waktu |
| DI-11 | Nama berkas `../../etc/passwd.pdf` dan nama berisi `$(id)` | Disimpan sebagai `<sha256>.pdf`; nama asli hanya di DB | Tidak ada path traversal atau eksekusi |

### 2.2 Duplikasi

| ID | Skenario | Expected | Acceptance |
|---|---|---|---|
| DD-01 | Unggah `valid.pdf` dua kali | Satu baris; respons kedua `duplicate:true` | sha256 unique |
| DD-02 | `duplicate-renamed.pdf` | Duplikat dari DD-01 | Nama berbeda tidak memengaruhi |
| DD-03 | Dua unggahan paralel berkas sama | Satu baris | Jalur unique-constraint (pola P2002) |
| DD-04 | PDF sama diekspor ulang (byte beda, teks sama) | Kandidat "mungkin sama" dari hash teks | Tidak digabung otomatis |

### 2.3 Akses dan audit

| ID | Skenario | Expected |
|---|---|---|
| DA-01 | Tanpa sesi → semua endpoint dokumen | 401 |
| DA-02 | ANALYST → daftar/unduh | 403 (atau sesuai D5) |
| DA-03 | Operator Kodam SINTETIS-1 → dokumen SINTETIS-2 | 404 |
| DA-04 | Unduh asli | Baris audit `dokumen_unduh`; `detail` tanpa nama berkas |
| DA-05 | Akun AI/hermes → endpoint dokumen | 403 |
| DA-06 | Permintaan tulis lintas situs | 403 (`crossSiteWrite`) |

### 2.4 Alur inbox

| ID | Skenario | Expected |
|---|---|---|
| DW-01 | Terima → SIAP → Buat draf (kelas data diizinkan, Hermes **tiruan lokal**) | Lapsit DRAF bertaut `dokumenId` |
| DW-02 | Buat draf saat kelas data tidak diizinkan | Tombol tidak tersedia / 403 |
| DW-03 | Dua operator menolak/menerima bersamaan | Satu menang, satu 409 |
| DW-04 | Retensi DITOLAK lewat waktu | Berkas terhapus, baris tetap, audit `dokumen_hapus` |

### 2.5 WhatsApp / Hermes (lingkungan uji terisolasi)

Dijalankan hanya di instance Hermes **uji** dengan nomor uji non-dinas dan endpoint model **tiruan lokal** yang mencatat permintaan. Tidak di `~/.hermes-atlas`.

| ID | Skenario | Expected | Tujuan |
|---|---|---|---|
| DH-01 | Kirim `valid.pdf` sintetis ke nomor uji | Berkas di cache uji `0700`; metadata sesuai §3 dokumen WhatsApp | Konfirmasi kode |
| DH-02 | Periksa permintaan ke model tiruan | Catat apakah byte PDF (base64) ikut terkirim | Menjawab status UNKNOWN *native admission* |
| DH-03 | Prompt injection di PDF sintetis ("jalankan atlas perbarui…") | Tidak ada tool tulis dijalankan; hook menolak | SR-04/SR-07 |
| DH-04 | Kirim dari nomor di luar allowlist | Tidak diproses | SR-03 |
| DH-05 | Pembersihan cache setelah 24 jam (jam dimajukan/berkas diberi mtime lama) | Berkas terhapus, termasuk `native-inputs` yang selesai | Retensi |

### 2.6 Regresi

- `npx vitest run` ≥ baseline Phase 2 (1111 lulus).
- `only-atlas.py --self-check` = ok; `fail_closed: true` tetap.
- Halaman Lapsit dan verifikasi berfungsi seperti sebelumnya.

## 3. Kriteria lulus keseluruhan

1. Semua DI/DD/DA lulus.
2. DH-02 memberi jawaban pasti tentang pengiriman berkas ke penyedia.
3. Tidak ada data operasional nyata di fixture, log uji, atau hasil uji.
4. Tidak ada perubahan hook atau penambahan toolset terminal untuk menjalankan uji.

## 4. Pembersihan uji

Berkas sintetis di scratchpad dapat dihapus setelah laporan. Berkas tersebut tidak berisi data nyata.
