# 03 — ATLAS Data Dictionary

## Tujuan

Kamus data field laporan untuk dipakai Hermes saat mengekstraksi dan mengisi draf.

## Ruang lingkup

Field `Lapsit` (form + DB), field `Situation` yang dapat diubah Hermes lewat CLI, dan field sistem terkait.

## Temuan aktual

Kode sumber pengisian: **U** = diinput pengguna, **M** = master data, **E** = dapat diekstrak dari laporan, **S** = dibuat otomatis sistem, **V** = memerlukan verifikasi manusia, **AI** = dapat disarankan AI.

### Lapsit

Referensi validasi: `parseLapsit()` `src/lib/ops/lapsit.ts:102-190`; form `src/components/ops/lapsit-fields.tsx`.

| Field (DB / form) | Tipe | Wajib | Fungsi | Allowed values | Validasi | Sumber | AI editable | Ref |
|---|---|---|---|---|---|---|---|---|
| `id` | cuid | — | PK | — | — | S | Tidak | schema:197 |
| `clientKey` / `client_key` | string | Ya | Idempotensi | `^[A-Za-z0-9-]{8,64}$` | regex, unique | S (form: UUID browser) | Tidak (Hermes: usul pakai ID pesan) | lapsit.ts:142 |
| `kotamaopsId` / `kotamaops` | id | Ya | Satuan pelapor | id `Kotamaops` yang ada | lookup DB; Kodam = satuannya sendiri | M + E | Usulan, V | route.ts:26-31 |
| `kotamaopsCode`, `kotamaopsName` | string | — | Salinan master | — | disalin server | S | Tidak | route.ts:36 |
| `reporterId`, `reporterName` | id/string | — | Pelapor | user sesi | dari sesi | S | Tidak | route.ts:38 |
| `waktuPembuatan` / `waktu_pembuatan` | datetime | Ya | Waktu laporan dibuat | `YYYY-MM-DDTHH:mm` | regex + round-trip kalender | U/E | Usulan, V | lapsit.ts:123 |
| `zonaPembuatan` / `zona_pembuatan` | string | Ya | Zona waktu pembuatan | WIB, WITA, WIT | daftar | U/E | Usulan | lapsit.ts:118 |
| `waktuKejadian` / `waktu_kejadian` | datetime | Ya | Waktu kejadian | sama | sama | E | Usulan, V | |
| `zonaKejadian` / `zona_kejadian` | string | Ya | Zona kejadian | WIB, WITA, WIT | daftar | E | Usulan, V (jangan ditebak) | |
| `tempat` | string ≤200 | Ya | Lokasi teks | bebas | panjang | E | Usulan + normalisasi ejaan, V | lapsit.ts:164 |
| `jenisKejadian` / `jenis_kejadian` | string | Ya | Jenis kejadian | 19 nilai `JENIS_KEJADIAN` | harus ada di daftar | E→klasifikasi | Usulan, V | lapsit.ts:3 |
| `motif` | string | Ya | Motif | 10 nilai `MOTIF` (ditandai *contoh, bukan resmi*) | daftar | E→klasifikasi | Usulan, V | lapsit.ts:25-37 |
| `ketPelaku` / `ket_pelaku` | string ≤2000 | Tidak | Keterangan pelaku | bebas | panjang | E | Usulan, V | |
| `sasaran` | string ≤2000 | Tidak | Sasaran | bebas | panjang | E | Usulan, V | |
| `kerugian.{side}.nama` / `kerugian_{side}` | string ≤4000 | Tidak | Nama personel/materiil | bebas | panjang | E | Usulan, V (data pribadi) | lapsit.ts:147 |
| `kerugian.{side}.id` / `kerugian_id_{side}` | string | Tidak | Identitas pihak | '', TNI, POLRI, Masyarakat | daftar | E | Usulan, V | lapsit.ts:51 |
| `kerugian.{side}.jenis` | string | Tidak | Jenis kerugian | Personel, Senjata, Amunisi, Kendaraan, Bangunan, Lainnya | daftar | E | Usulan | lapsit.ts:38 |
| `kerugian.{side}.kondisi` | string | Tidak | Kondisi | Gugur/Tewas, Luka berat, Luka ringan, Hilang, Tertangkap, Rusak berat, Rusak ringan, Dirampas | daftar | E | Usulan, V | lapsit.ts:40 |
| `kerugian.{side}.jumlah` | int\|null | Tidak | Jumlah | 0–9.999.999 | `^\d{1,7}$` | E | Usulan, V (angka) | lapsit.ts:145 |
| `kerugian.{side}.satuan` | string | Tidak | Satuan jumlah | Orang, Pucuk, Butir, Unit, Buah | daftar | E | Usulan | lapsit.ts:39 |
| `kerugian.{side}.keterangan` | string ≤2000 | Tidak | Keterangan | bebas | panjang | E | Usulan | |
| `status` | enum | — | Siklus | DRAF, FINAL, DITOLAK | transisi DRAF→FINAL/DITOLAK di PATCH | S | Tidak (Hermes hanya boleh DRAF) | [id]/route.ts |
| `sumber` | enum | — | Asal | MANUAL, HERMES | — | S | Tidak | |
| `pesanAsli` | text | — | Teks sumber | bebas | **tidak dibatasi panjang di kode** | S (salinan pesan) | Tidak boleh diubah | schema |
| `verifierId/Name/At` | — | — | Persetujuan | — | dari sesi saat setujui/tolak | S | Tidak | [id]/route.ts:27 |
| `createdAt` | datetime | — | Waktu simpan | — | default | S | Tidak | |

`side` ∈ `kita`, `musuh`, `lain` (`LOSS_SIDES`, `lapsit.ts:58`). Hanya **satu** entri kerugian per pihak; beberapa korban/materiil harus digabung di `nama`/`keterangan`.

### Situation (ditulis Hermes lewat `atlas perbarui`)

| Field | Tipe | Wajib | Allowed | Validasi | AI editable | Ref |
|---|---|---|---|---|---|---|
| `status` | OpsStatus | Ya | KONDUSIF, WASPADA, SIAGA | daftar | **Saat ini ya, tanpa persetujuan** (PROPOSED: wajib persetujuan) | access.ts:208 |
| `personnel` | int | Ya | 0–1.000.000 | integer | idem | |
| `deployed` | int | Ya | 0–1.000.000, ≤ personnel | integer + relasi | idem | |
| `incidentCount` | int | Ya | 0–1.000.000 | integer | idem | |
| `note` | string ≤2000 | Tidak | bebas | panjang | idem | |
| `updatedByName` | string | — | nama sesi | server | Tidak | situations/[id]/route.ts:21 |

### Ringkasan klasifikasi field

- **Wajib**: kotamaops, waktu+zona pembuatan, waktu+zona kejadian, tempat, jenisKejadian, motif, clientKey.
- **Opsional**: ketPelaku, sasaran, seluruh kerugian.
- **Tidak boleh diubah AI**: id, clientKey (setelah dibuat), kotamaopsCode/Name, reporter*, verifier*, status (kecuali membuat DRAF), sumber, pesanAsli, createdAt.
- **Dapat dinormalisasi otomatis (format)**: tanggal/jam ke `YYYY-MM-DDTHH:mm`, zona ke kode WIB/WITA/WIT bila tertulis eksplisit, angka (titik ribuan), spasi berlebih.
- **Dapat disarankan AI (wajib verifikasi)**: Kotamaops, jenisKejadian, motif, kondisi, ID pihak, jumlah, tempat.
- **Dibuat backend**: id, salinan master, reporter, verifier, createdAt, status default.

## Status implementasi

Kamus berasal dari kode EXISTING. Field AI (keyakinan, alasan, nilai asli) NOT IMPLEMENTED.

## Keterbatasan

Daftar `MOTIF`, `JENIS_KERUGIAN`, `SATUAN_KERUGIAN`, `KONDISI_KERUGIAN` ditandai di kode sebagai daftar contoh (`lapsit.ts:25`: *"example lists, not official ones"*). Pemetaan AI ke daftar ini belum berdasar ketentuan resmi.

## Kebutuhan integrasi

Hermes harus mengirim nilai persis seperti nama field form (`multipart/form-data`) atau lewat kontrak JSON baru yang dipetakan ke `parseLapsit`.

## Risiko

`pesanAsli` tanpa batas panjang; `kerugian.nama` dapat memuat data pribadi; motif bukan daftar resmi.

## Rekomendasi

1. Pemilik sistem menetapkan daftar resmi MOTIF dan kerugian sebelum AI mengklasifikasikan.
2. Batasi `pesanAsli` (mis. 20.000 karakter) di endpoint draf.
3. Simpan nilai mentah hasil ekstraksi di `aiDraft` (PROPOSED) agar nilai asli tidak hilang saat dinormalisasi.
