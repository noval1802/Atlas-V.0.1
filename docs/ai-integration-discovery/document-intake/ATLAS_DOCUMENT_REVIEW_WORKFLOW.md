# ATLAS — Document Review Workflow (Document Inbox)

Tanggal: 2026-12-09. PROPOSED. Tidak ada yang diimplementasikan.

## Tujuan

Menentukan kebutuhan halaman Document Inbox agar operator memeriksa dokumen sebelum ada pengolahan AI atau penyimpanan ke data laporan.

## 1. Kondisi existing

| Komponen | Status | Ref |
|---|---|---|
| Halaman inbox dokumen | NOT IMPLEMENTED | — |
| Pola pemeriksaan berdampingan (form + "Pesan asli") | EXISTING untuk Lapsit DRAF | `src/app/(id)/lapsit/verifikasi/[id]/page.tsx` |
| Tab dengan penghitung draf | EXISTING | `src/components/ops/lapsit-tabs.tsx`, `draftCount` |
| Scope per Kodam | EXISTING | `lapsitScope`, `seesAllKotamaops` |
| Persetujuan aman terhadap balapan | EXISTING | `updateMany where status=DRAF` |
| Audit | EXISTING (infrastruktur) | `writeAudit` |

## 2. Kebutuhan

| Kebutuhan | Alasan |
|---|---|
| Operator melihat semua dokumen masuk di satu tempat, dengan status teknis | Dokumen rusak/terenkripsi/pindaian tidak boleh hilang diam-diam |
| Pemeriksaan sebelum AI | Keputusan kelas data dan pengiriman ke model ada di manusia |
| Keterlacakan dokumen ↔ Lapsit | Setiap draf merujuk dokumen sumbernya |
| Akses dibatasi | Desain 27 Okt 7a |

## 3. Alur status

```mermaid
stateDiagram-v2
  [*] --> DITERIMA: unggah / penangkap
  DITERIMA --> DITOLAK: bukan PDF
  DITERIMA --> PERLU_PERIKSA: terenkripsi / rusak / pindaian / kosong / duplikat mungkin
  DITERIMA --> SIAP: teks terbaca
  PERLU_PERIKSA --> SIAP: operator menerima (mis. versi baru diunggah)
  PERLU_PERIKSA --> DITOLAK: operator menolak
  SIAP --> DIPROSES: operator memilih "buat draf" (kelas data diizinkan)
  SIAP --> DIARSIPKAN: arsip tanpa diproses
  DIPROSES --> DIARSIPKAN: draf Lapsit disetujui/ditolak
  DITOLAK --> DIHAPUS: retensi
  DIARSIPKAN --> DIHAPUS: retensi (bila berlaku)
```

Duplikat persis (sha256 sama) tidak membuat baris baru. Inbox menampilkan "diterima lagi" pada dokumen lama.

## 4. Halaman yang diusulkan

| Halaman | Isi | Akses |
|---|---|---|
| `/dokumen` | Tabel: waktu terima (WIB), kanal, pengirim, nama berkas, ukuran, halaman, status teknis (ikon + teks), Kotamaops, status. Saring per status/tanggal/Kotamaops | `canOpenLapsit` (atau peran khusus D5); Kodam hanya satuannya |
| `/dokumen/[id]` | Ringkasan teknis (sha256, halaman terbaca/tidak, terenkripsi), daftar halaman tanpa teks, pratinjau teks per halaman (bukan render PDF di origin), tombol unduh asli (tercatat audit), pilihan kelas data, aksi: Terima / Tolak / Buat draf / Arsipkan | sama |
| Tab di `/lapsit` | "Dokumen masuk (n)" bersebelahan dengan "Perlu Verifikasi" | sama |
| `/lapsit/verifikasi/[id]` | Bila draf berasal dari dokumen: panel kanan menampilkan teks halaman sumber dan tautan ke `/dokumen/[id]` | sama |

Aksesibilitas: status tidak hanya dengan warna; tabel dapat dibaca pembaca layar; target sentuh ≥44 px (pola kelas `min-h-11` yang sudah dipakai).

## 5. Aturan peran (usulan, menunggu D5/K3)

| Aksi | Operator Pusdalops | Operator Kodam | Pimpinan | Admin | Akun AI |
|---|---|---|---|---|---|
| Lihat daftar | ✓ semua | ✓ satuannya | ✓ | ✓ | ✗ |
| Unduh asli | ✓ | ✓ satuannya | keputusan | ✓ | ✗ |
| Terima/tolak | ✓ | ✓ satuannya | keputusan | ✓ | ✗ |
| Kirim ke AI (buat draf) | ✓ (bila kelas diizinkan) | keputusan | ✗ | ✓ | ✗ |
| Hapus manual | ✗ | ✗ | ✗ | ✓ (dengan alasan) | ✗ |
| Membaca teks untuk ekstraksi | — | — | — | — | Hanya teks yang dikirim ATLAS pada permintaan itu |

## 6. API yang diusulkan

| Method | Endpoint | Fungsi |
|---|---|---|
| POST | `/api/ops/dokumen` | Unggah (multipart), pemeriksaan teknis, simpan; idempoten per sha256 |
| GET | `/api/ops/dokumen?status&dari&sampai&kotamaops` | Daftar berscope |
| GET | `/api/ops/dokumen/[id]` | Metadata + teks per halaman |
| GET | `/api/ops/dokumen/[id]/berkas` | Unduh asli (audit `dokumen_unduh`) |
| PATCH | `/api/ops/dokumen/[id]` | `aksi=terima|tolak|arsip`, `kelasData` |
| POST | `/api/ops/dokumen/[id]/draf` | ATLAS memanggil Hermes dengan teks halaman terpilih; hasil menjadi Lapsit DRAF (`sumber=HERMES`, `dokumenId`) |

Semua lewat `proxy.ts` (sesi, CSRF) dan fungsi peran. Hermes tidak memanggil endpoint ini; arah panggilan ATLAS → Hermes (dokumen 14 opsi B).

## 7. Acceptance criteria

- Setiap dokumen yang masuk muncul di inbox dalam status yang benar. Tidak ada dokumen gagal yang hilang.
- Unduhan asli selalu tercatat audit.
- Operator Kodam tidak melihat dokumen satuan lain (404).
- Tidak ada teks dokumen terkirim ke model tanpa aksi "Buat draf" dan kelas data yang diizinkan.
- Draf yang dibuat dari dokumen menautkan dokumen sumbernya.

## 8. Dampak

ADDITIVE: tabel, endpoint, dan halaman baru. Halaman Lapsit mendapat satu tab dan panel tambahan. Tidak ada perubahan perilaku pada fitur yang ada.
