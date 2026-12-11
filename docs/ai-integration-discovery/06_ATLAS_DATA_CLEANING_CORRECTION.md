# 06 — ATLAS Data Cleaning and Correction

## Tujuan

Mengidentifikasi normalisasi dan koreksi yang sudah ada, dan menetapkan batas koreksi yang aman dilakukan AI.

## Ruang lingkup

Lapsit, Situation, Kotamaops, CLI `atlas`.

## Temuan aktual

| Aspek | Mekanisme yang ada | Ref | Status |
|---|---|---|---|
| Tanggal/waktu | Input `YYYY-MM-DDTHH:mm` + zona; dikonversi ke UTC; ditolak bila tidak terbaca balik sama (30 Feb, 24:00) | `lapsit.ts:123-131` | EXISTING |
| Zona waktu | WIB/WITA/WIT → `Asia/Jakarta/Makassar/Jayapura`; zona asli disimpan dan dipakai saat tampil | `lapsit.ts:60-71, 193` | EXISTING |
| Tampilan waktu | `formatInZone` (id-ID) "dd/mm/yyyy HH.mm ZONA" | `lapsit.ts:66` | EXISTING |
| Filter hari | Hari kalender WIB (`+07:00`) | `lapsit/daftar/page.tsx` | EXISTING |
| Angka | Jumlah kerugian: digit saja; situasi: bilangan bulat 0–1.000.000. CLI `perbarui` membuang `.`/`,` dari angka | `lapsit.ts:145`, `access.ts:233`, `bin/atlas` | EXISTING |
| Spasi | `trim()` pada semua teks | `lapsit.ts:104` | EXISTING |
| Kode Kotamaops | trim, spasi tunggal, huruf besar | `access.ts:267` | EXISTING |
| Koordinat | Koma desimal diterima (`,`→`.`) | `access.ts:289` | EXISTING (Kotamaops) |
| Nama wilayah / satuan / singkatan | Tidak ada kamus atau normalisasi | — | NOT IMPLEMENTED |
| Enum | Nilai harus sama persis dengan daftar (case-sensitive); CLI menaikkan huruf status | `lapsit.ts:111`, `bin/atlas` | EXISTING |
| Data kosong | Opsional → `''`; jumlah kosong → `null` | `lapsit.ts:146` | EXISTING |
| Kesalahan input | Pesan Indonesia per field, 400 | `lapsit.ts:105-131` | EXISTING |
| Riwayat koreksi Lapsit | Tidak ada; nilai draf ditimpa saat disetujui | `[id]/route.ts:46` | NOT IMPLEMENTED |
| Riwayat situasi | `SituationRevision` per simpan | `situations/[id]/route.ts:19-28` | EXISTING |

### Lima jenis perubahan dan siapa yang boleh

| Jenis | Contoh | Otomatis oleh AI? | Syarat |
|---|---|---|---|
| 1. Koreksi format | "5/12/26 jam 14.30 WIT" → `2026-12-05T14:30` + WIT | Ya, di draf | Nilai asli tetap di `pesanAsli`/`aiDraft` |
| 2. Koreksi redaksi | Ejaan, kapitalisasi nama tempat, singkatan baku | Ya sebagai usulan di draf | Tampil di form; manusia setujui |
| 3. Normalisasi nilai | "tembak-menembak" → "Kontak Tembak"; "3 org" → 3 Orang | Usulan | Wajib verifikasi; sertakan alasan |
| 4. Koreksi fakta | Mengubah jumlah korban, lokasi, waktu karena sumber lain | **Tidak** | Hanya manusia, dengan rujukan sumber |
| 5. Ubah data tersimpan (FINAL / Situation) | Mengubah Lapsit FINAL, status situasi | **Tidak** otomatis | Belum ada endpoint ubah Lapsit FINAL; situasi PROPOSED lewat persetujuan |

Catatan: saat ini `atlas perbarui` membiarkan Hermes mengubah `Situation` (jenis 5) **tanpa persetujuan**. Itu bertentangan dengan tabel di atas (lihat dokumen 12).

## Status implementasi

Normalisasi waktu/angka/enum EXISTING. Kamus wilayah/satuan/singkatan dan riwayat koreksi Lapsit NOT IMPLEMENTED.

## Keterbatasan

Tidak ada daftar singkatan atau nomenklatur resmi di repository.

## Kebutuhan integrasi

Menyimpan nilai asli + nilai usulan + nilai disetujui untuk setiap draf.

## Risiko

Tanpa snapshot draf, tidak dapat diukur seberapa sering AI salah dan tidak dapat diaudit siapa mengubah apa.

## Rekomendasi (PROPOSED)

1. `Lapsit.aiDraft` (snapshot nilai Hermes) diisi saat DRAF dibuat dan tidak pernah ditimpa; diff dengan nilai FINAL tampil di verifikasi.
2. `LapsitRevision` untuk perubahan setelah FINAL (bila fitur ubah dibuat).
3. Kamus singkatan/nomenklatur sebagai file referensi skill Hermes, bukan logika DB, sampai ada daftar resmi.
4. Normalisasi deterministik (tanggal, angka, zona) dilakukan di kode tool, bukan oleh model.
