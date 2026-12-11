# 05 — ATLAS Classification and Extraction

## Tujuan

Memetakan kategori dan master data yang ada, serta informasi yang dapat diekstraksi AI ke field yang tersedia.

## Ruang lingkup

Konstanta pilihan Lapsit, master Kotamaops, status situasi, dan sumber data feed yang sudah berklasifikasi.

## Temuan aktual

### Jenis laporan

Hanya **satu** jenis laporan terstruktur: Lapsit. Tidak ada tabel jenis laporan, subkategori, atau form berbeda per kategori. — NOT IMPLEMENTED (multi-jenis)

### Kategori kejadian (`JENIS_KEJADIAN`, `src/lib/ops/lapsit.ts:3`)

Kontak Tembak; Penembakan Anggota TNI; Penyerahan Senmuhandak; Penemuan Senmuhandak; Laka Latihan Anggota TNI; Meninggal Dalam Tugas; Penyerangan Anggota TNI; Penusukan Anggota TNI; Laka Lalin Anggota TNI; Bunuh Diri Anggota TNI; Kecelakaan Kerja Anggota TNI; Pelanggaran Anggota TNI; Penangkapan Anggota TNI; Penyalahgunaan Narkoba; Laporan Lintas Batas; Laporan Lintas Laut; Laporan Radar; Bencana Alam; Karhutla.

- Subkategori: NOT IMPLEMENTED.
- Hubungan kategori ↔ field wajib: **tidak ada**; semua kategori memakai field yang sama (mis. "Laporan Radar" tetap wajib motif).
- Hubungan kategori ↔ fitur: hanya saringan di `/lapsit/daftar`. Dashboard dan peta tidak membaca Lapsit.

### Master data lain

| Master | Nilai | Sumber | Status resmi |
|---|---|---|---|
| Motif | 10 nilai | `lapsit.ts:26` | Ditandai di kode sebagai **contoh, bukan resmi** |
| Jenis kerugian | Personel, Senjata, Amunisi, Kendaraan, Bangunan, Lainnya | `lapsit.ts:38` | Contoh |
| Satuan kerugian | Orang, Pucuk, Butir, Unit, Buah | `lapsit.ts:39` | Contoh |
| Kondisi kerugian | 8 nilai | `lapsit.ts:40` | Contoh |
| ID pihak | Tidak ada, TNI, POLRI, Masyarakat | `lapsit.ts:51` | — |
| Zona waktu | WIB, WITA, WIT | `lapsit.ts:60` | — |
| Kotamaops | 30 baris (kode, nama, wilayah, lokasi, lat/lon, matra) | tabel `Kotamaops` | DB |
| Status situasi | KONDUSIF, WASPADA, SIAGA | enum `OpsStatus` | DB |

Status Lapsit: DRAF, FINAL, DITOLAK. Sumber: MANUAL, HERMES.

### Aturan klasifikasi

Tidak ada aturan otomatis di kode untuk menentukan jenis kejadian, motif, atau status situasi. Seluruhnya dipilih manusia. — NOT IMPLEMENTED
(Ada skor risiko berita berbasis kata kunci di `src/app/api/news/route.ts` (`scoreRisk`), tetapi itu untuk feed berita, bukan laporan.)

### Pemetaan ekstraksi

| Jenis informasi sumber | Target field | Normalisasi | Validasi | Master data | Status |
|---|---|---|---|---|---|
| Satuan pelapor / Kodam / Lantamal / Koopsud | `kotamaops` | cocokkan ke kode/nama Kotamaops | id ada; scope | Kotamaops | Target EXISTING, pencocokan AI PROPOSED |
| Tanggal & jam laporan dibuat | `waktu_pembuatan` + `zona_pembuatan` | → `YYYY-MM-DDTHH:mm`, zona eksplisit | regex + kalender | zona | EXISTING |
| Tanggal & jam kejadian | `waktu_kejadian` + `zona_kejadian` | sama; jangan tebak zona | sama | zona | EXISTING |
| Lokasi (kampung, distrik, kabupaten) | `tempat` (≤200) | rapikan ejaan, pertahankan teks asli | panjang | **tidak ada master wilayah** | PARTIAL |
| Koordinat | — | — | — | — | NOT IMPLEMENTED (tidak ada field) |
| Jenis peristiwa | `jenis_kejadian` | klasifikasi ke 19 nilai | daftar | konstanta | EXISTING |
| Motif | `motif` | klasifikasi; "Belum diketahui" bila tidak disebut | daftar | konstanta (contoh) | EXISTING |
| Pelaku | `ket_pelaku` | — | ≤2000 | — | EXISTING |
| Sasaran | `sasaran` | — | ≤2000 | — | EXISTING |
| Korban/kerugian per pihak | `kerugian_*_{kita,musuh,lain}` | angka bulat, satuan, kondisi | daftar + angka | konstanta | EXISTING (1 entri per pihak) |
| Kronologi naratif | — | — | — | — | NOT IMPLEMENTED (tidak ada field uraian) |
| Upaya/tindakan yang dilakukan | — | — | — | — | NOT IMPLEMENTED |
| Sumber/pelapor asli, nomor surat | — | — | — | — | NOT IMPLEMENTED |
| Teks asli pesan | `pesanAsli` | tidak diubah | — | — | EXISTING (kolom), pengisian NOT IMPLEMENTED |
| Status situasi satuan | `Situation.status` | — | daftar | OpsStatus | EXISTING (lewat `atlas perbarui`) |

### Informasi yang tidak punya field

Kronologi, tindakan/upaya, koordinat, nomor surat/referensi, sumber kedua, beberapa korban per pihak, lampiran (foto/dokumen).
Tempat yang tersedia sekarang: `ketPelaku`, `sasaran`, `kerugian.*.keterangan` (teks bebas) dan `pesanAsli` (teks utuh). Tidak ada kolom metadata atau catatan umum di `Lapsit`.

Prinsip: **jangan membuang informasi sumber**. Sampai field baru tersedia, `pesanAsli` adalah satu-satunya penyimpan utuh, dan draf AI harus menyebut informasi yang tidak terpetakan.

## Status implementasi

Master data dasar EXISTING (sebagian berstatus contoh). Klasifikasi otomatis, master wilayah, subkategori: NOT IMPLEMENTED.

## Keterbatasan

Tidak ada dokumen resmi daftar jenis/motif di repository; status resmi daftar UNKNOWN.

## Kebutuhan integrasi

Daftar pilihan harus diekspos ke Hermes dari sumber yang sama dengan validator (PROPOSED: `GET /api/ops/lapsit/opsi`) agar AI tidak menyalin daftar yang bisa basi.

## Risiko

AI dapat memaksakan kejadian yang tidak cocok ke salah satu dari 19 jenis; motif contoh dapat menjadi "resmi" secara tidak sengaja.

## Rekomendasi (PROPOSED)

1. Endpoint opsi master read-only.
2. Draf AI menyertakan `tidak_terpetakan[]` dan `keyakinan` per field; bila jenis tidak cocok, kosongkan dan minta manusia memilih (form akan menolak simpan sampai dipilih).
3. Pertimbangkan field `kronologi` dan `tindakan` (additive) setelah disetujui pemilik sistem.
