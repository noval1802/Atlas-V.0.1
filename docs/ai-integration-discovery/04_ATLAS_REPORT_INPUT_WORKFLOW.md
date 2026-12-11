# 04 — ATLAS Report Input Workflow

## Tujuan

Menelusuri alur input laporan dari layar sampai database, dan menentukan titik masuk Hermes yang tidak melewati validasi dan otorisasi.

## Ruang lingkup

Lapsit (laporan kejadian) dan Situasi Kotamaops (pembaruan status per satuan), termasuk jalur Hermes yang sudah ada.

## Temuan aktual

### Halaman

| Halaman | Fungsi | Akses | Ref |
|---|---|---|---|
| `/lapsit` | Buat Lapsit | `canOpenLapsit`: SUPER_ADMIN, ADMIN, OPERATOR_PUSDALOPS, OPERATOR_KODAM, PIMPINAN | `src/app/(id)/lapsit/page.tsx` |
| `/lapsit/daftar` | Daftar FINAL, saring tanggal (hari WIB), Kotamaops, jenis; maks 100 baris | sama; Kodam hanya satuannya | `src/app/(id)/lapsit/daftar/page.tsx` |
| `/lapsit/verifikasi` | Daftar DRAF | sama + `lapsitScope` | `src/app/(id)/lapsit/verifikasi/page.tsx` |
| `/lapsit/verifikasi/[id]` | Form terisi draf + panel "Pesan asli"; tombol Setujui / Tolak | sama | `.../verifikasi/[id]/page.tsx` |
| `/operator` | Papan situasi Kotamaops (ubah status/angka/catatan) | `canWriteSituation` untuk tulis | `src/app/(id)/operator/` |

### Form Lapsit

- Field tampil: waktu & zona pembuatan, waktu & zona kejadian, Kotamaops, tempat, jenis kejadian, motif, ket. pelaku, sasaran, 3 blok kerugian (kita/musuh/lain: nama, ID [radio], jenis, kondisi, jumlah, satuan, keterangan). Ref `lapsit-fields.tsx`.
- Field tersembunyi/diisi skrip: `client_key` (UUID per form, `lapsit-form.tsx`), `aksi` (verifikasi).
- Tidak tampil (diisi server): reporter, kotamaopsCode/Name, status, sumber, pesanAsli, verifier.
- Required (HTML): waktu pembuatan, waktu kejadian, Kotamaops, tempat, jenis, motif. `maxLength` sesuai batas parser.
- Conditional: Operator Kodam hanya melihat satuannya; bila satu satuan, terpilih otomatis.
- Dropdown/master: Kotamaops (DB), jenis/motif/kerugian/zona (konstanta kode).
- Upload lampiran: **NOT IMPLEMENTED**.

### Validasi

| Lapisan | Isi | Ref |
|---|---|---|
| Frontend | `required`, `maxLength`, `type=number min=0`, `datetime-local` | `lapsit-fields.tsx` |
| Proxy | CSRF lintas situs (`crossSiteWrite`), sesi hidup | `src/proxy.ts:15-20` |
| Route | sesi (`currentUser`), peran (`canOpenLapsit`), scope Kodam, Kotamaops ada | `api/ops/lapsit/route.ts:12-31` |
| Parser | wajib, panjang, daftar pilihan, zona, waktu kalender valid (round-trip), angka bulat, format clientKey | `lapsit.ts:102` |
| DB | NOT NULL, unique clientKey, FK | migration |

### Alur buat (manual)

```mermaid
flowchart LR
  A[Operator isi form /lapsit] --> B[LapsitForm: client_key = UUID]
  B -->|POST multipart /api/ops/lapsit| C[proxy.ts: CSRF + sesi]
  C --> D[route: currentUser + canOpenLapsit]
  D --> E[parseLapsit]
  E -->|gagal| E1[400 + pesan]
  E --> F{clientKey sudah ada?}
  F -->|ya| F1[200 id, duplicate:true]
  F --> G[scope Kodam + Kotamaops ada?]
  G -->|tidak| G1[403 / 400]
  G --> H[prisma.lapsit.create status FINAL sumber MANUAL]
  H -->|P2002 balapan| F1
  H --> I[writeAudit lapsit_create]
  I --> J[201 id]
```

### Alur verifikasi draf

```mermaid
flowchart LR
  D0[(Lapsit DRAF/HERMES)] --> V1[/lapsit/verifikasi/id: form terisi + pesan asli/]
  V1 -->|Setujui: PATCH aksi=setujui + seluruh field| P1[parseLapsit + scope + Kotamaops]
  P1 --> P2[updateMany where status=DRAF → FINAL + verifier]
  P2 -->|count 0| P3[409 sudah diproses]
  P2 --> P4[writeAudit lapsit_approve]
  V1 -->|Tolak: PATCH aksi=tolak| R1[updateMany DRAF → DITOLAK + verifier]
  R1 --> R2[writeAudit lapsit_reject]
```

Ref: `src/app/api/ops/lapsit/[id]/route.ts:12-64`.

### Status awal, persetujuan, perubahan

| Aspek | Temuan | Status |
|---|---|---|
| Status awal manual | FINAL (default DB) | EXISTING |
| Status awal Hermes | Dirancang DRAF (komentar schema), tetapi tidak ada jalur pembuatan | NOT IMPLEMENTED |
| Persetujuan | Setujui/Tolak draf oleh peran `canOpenLapsit`, aman terhadap balapan | EXISTING |
| Ubah Lapsit FINAL | Tidak ada endpoint/halaman | NOT IMPLEMENTED |
| Hapus Lapsit | Tidak ada | NOT IMPLEMENTED |
| Riwayat koreksi | Hanya baris audit; nilai sebelum koreksi tidak disimpan | NOT IMPLEMENTED |

### Jalur Hermes yang sudah ada

| Jalur | Arah | Lewat | Ref |
|---|---|---|---|
| `atlas get /api/...` | Baca | API + cookie akun `hermes` | `~/.hermes-atlas/bin/atlas` (`get`) |
| `atlas situasi` | Baca | **psql langsung** | `bin/atlas` (`situasi`) |
| `atlas perbarui KODE k=v` | Tulis Situation | Baca baris via **psql**, tulis via `PATCH /api/ops/situations/{id}` | `bin/atlas` (`perbarui`) |
| Chat ATLAS | Tanya-jawab | `POST /api/ai/chat` → Hermes | `src/app/api/ai/chat/route.ts` |
| WhatsApp | Tanya-jawab + tool terminal | Hermes WhatsApp bridge | `~/.hermes-atlas/config.yaml` |

## Titik integrasi terbaik (PROPOSED)

```mermaid
flowchart LR
  WA[Pesan WhatsApp / dokumen] --> H[Hermes: ekstrak + klasifikasi]
  H --> T[Tool: atlas lapsit-draf JSON]
  T --> HK[only-atlas.py]
  HK --> API[POST /api/ops/lapsit/draf<br/>akun layanan HERMES]
  API --> PL[parseLapsit yang sama + scope + Kotamaops]
  PL --> DB[(Lapsit DRAF/HERMES + pesanAsli + aiDraft)]
  DB --> UI[/lapsit/verifikasi: manusia setujui/tolak/]
```

Alasan: memakai validator, scope, idempotensi `clientKey`, dan halaman verifikasi yang sudah ada; Hermes tidak pernah membuat FINAL.

## Status implementasi

Input manual + verifikasi: EXISTING. Pembuatan draf oleh Hermes: NOT IMPLEMENTED.

## Keterbatasan

Komponen `lapsit-fields.tsx` hanya diperiksa atributnya, bukan perilaku interaktif di browser.

## Kebutuhan integrasi

Endpoint pembuatan DRAF; peran/akun layanan yang hanya boleh membuat DRAF; subperintah CLI + daftar izin di hook.

## Risiko

Bila Hermes diberi `POST /api/ops/lapsit` dengan akun operator biasa, laporannya langsung FINAL tanpa verifikasi.

## Rekomendasi

Jangan memakai `POST /api/ops/lapsit` untuk Hermes. Tambah endpoint DRAF terpisah yang memaksa `status=DRAF`, `sumber=HERMES` di server.
