# 02 — ATLAS Database Schema

## Tujuan

Mendokumentasikan seluruh model yang benar-benar ada dan relevansinya terhadap pengelolaan laporan.

## Ruang lingkup

`prisma/schema.prisma` dan 7 migration di `prisma/migrations/`. Agregat baris dibaca read-only (hanya `count`).

## Temuan aktual

### Daftar model

| Model / Tabel | Fungsi | Relevansi laporan | Ref |
|---|---|---|---|
| `User` | Akun operasional | Pelapor, verifikator, akun layanan Hermes | `schema.prisma:41` |
| `Kotamaops` | Master satuan (kode, nama, wilayah, lokasi, koordinat, matra, logo) | Satuan pelapor Lapsit | `:71` |
| `Situation` | Satu baris terkini per Kotamaops (status, personel, kejadian, catatan) | Situasi agregat, bukan laporan kejadian | `:93` |
| `SituationRevision` | Riwayat setiap simpan `Situation` | Riwayat perubahan situasi | `:108` |
| `Lapsit` | Laporan situasi kejadian | **Tabel laporan utama** | `:196` |
| `AuthAudit` | Jejak aksi (login, akun, kotamaops, lapsit) | Audit log | `:151` |
| `PasswordReset` | Token reset (hash) | Tidak | `:125` |
| `TptSession` | Sesi CCTV TPT terenkripsi | Tidak | `:140` |
| `VolcanoSeismic` | Riwayat gempa vulkanik MAGMA | Tidak (data feed) | `:168` |

### Enum

| Enum | Nilai | Ref |
|---|---|---|
| `OpsRole` | SUPER_ADMIN, ADMIN, OPERATOR_PUSDALOPS, OPERATOR_KODAM, ANALYST, PIMPINAN | `:10` |
| `Matra` | AD, AL, AU | `:20` |
| `OpsStatus` | KONDUSIF, WASPADA, SIAGA | `:26` |
| `AccountStatus` | PENDING, ACTIVE, REJECTED, DISABLED | `:33` |
| `LapsitStatus` | DRAF, FINAL, DITOLAK | `:184` |
| `LapsitSumber` | MANUAL, HERMES | `:190` |

### `Lapsit` (rinci)

Migration: `20261201120000_lapsit`, `20261201150000_lapsit_status` (keduanya belum di-commit).

| Kolom | Tipe DB | Null | Default | Catatan |
|---|---|---|---|---|
| id | TEXT PK | tidak | cuid() | |
| clientKey | TEXT | tidak | — | **UNIQUE** `Lapsit_clientKey_key`; kunci idempotensi |
| kotamaopsId | TEXT FK→Kotamaops.id | ya | — | `ON DELETE SET NULL` |
| kotamaopsCode | TEXT | tidak | — | Salinan, bertahan bila Kotamaops dihapus |
| kotamaopsName | TEXT | tidak | — | Salinan |
| reporterId | TEXT FK→User.id | ya | — | `ON DELETE SET NULL` |
| reporterName | TEXT | tidak | — | Salinan nama pelapor |
| waktuPembuatan | TIMESTAMP(3) | tidak | — | UTC |
| zonaPembuatan | TEXT | tidak | — | WIB/WITA/WIT (dicek di kode, bukan DB) |
| waktuKejadian | TIMESTAMP(3) | tidak | — | UTC |
| zonaKejadian | TEXT | tidak | — | WIB/WITA/WIT |
| tempat | TEXT | tidak | — | maks 200 (kode) |
| jenisKejadian | TEXT | tidak | — | daftar `JENIS_KEJADIAN` (kode, bukan enum DB) |
| motif | TEXT | tidak | — | daftar `MOTIF` (kode) |
| ketPelaku | TEXT | tidak | '' | |
| sasaran | TEXT | tidak | '' | |
| kerugian | JSONB | tidak | — | `{kita, musuh, lain}` masing-masing `{nama,id,jenis,kondisi,jumlah,satuan,keterangan}` |
| status | LapsitStatus | tidak | FINAL | |
| sumber | LapsitSumber | tidak | MANUAL | |
| pesanAsli | TEXT | tidak | '' | Teks pesan sumber yang dibaca Hermes |
| verifierId | TEXT FK→User.id | ya | — | `ON DELETE SET NULL` |
| verifierName | TEXT | tidak | '' | |
| verifiedAt | TIMESTAMP(3) | ya | — | |
| createdAt | TIMESTAMP(3) | tidak | now() | |

Index: `(status, waktuKejadian)`, `(kotamaopsId, waktuKejadian)`, `(waktuKejadian)`, unique `clientKey`.
Tidak ada: `updatedAt`, soft delete, CHECK constraint, enum DB untuk jenis/motif/zona.

### `Situation` / `SituationRevision`

`Situation`: `kotamaopsId` UNIQUE (FK cascade), `status OpsStatus`, `personnel`, `deployed`, `incidentCount` (Int), `note` (default ''), `updatedByName`, `createdAt`, `updatedAt`. Validasi angka dan `deployed ≤ personnel` di kode (`access.ts:208`).
`SituationRevision`: salinan nilai + `editorId` (SetNull) + `createdAt`; index `(kotamaopsId, createdAt)`.

### `AuthAudit`

`action`, `result` (TEXT), `actorId`/`targetId` (FK User, SetNull), `ip`, `detail` (≤300, disaring `scrubDetail`), `createdAt`; index `createdAt`, `action`. Aksi yang tercatat di DB lokal: `login_success`, `login_failure`, `logout`, `account_create`, `kotamaops_create/update`, `cctv_token_update`, `password_recovery_local`, `lapsit_create`, `lapsit_approve`. Ada juga di kode: `lapsit_reject`, `kotamaops_delete`.

### `User` (kolom relevan)

`username` UNIQUE, `email` UNIQUE nullable, `role OpsRole`, `active`, `accountStatus`, `sessionVersion`, `kotamaopsId` (wajib untuk OPERATOR_KODAM, dicek di kode), `organization`, `position`, `lastLoginAt`, `createdAt`, `updatedAt`.

### Tabel yang diminta tetapi TIDAK ditemukan

| Kebutuhan | Status | Pengganti terdekat |
|---|---|---|
| Jenis laporan | NOT IMPLEMENTED (hanya satu jenis: Lapsit) | — |
| Kategori/subkategori kejadian | NOT IMPLEMENTED sebagai tabel | Konstanta `JENIS_KEJADIAN` (`lapsit.ts:3`) |
| Wilayah | NOT IMPLEMENTED sebagai tabel | `Kotamaops.region` (teks), `Lapsit.tempat` (teks bebas) |
| Satuan | EXISTING | `Kotamaops` |
| Sumber laporan | PARTIAL | enum `LapsitSumber` + `pesanAsli` |
| Haljol | NOT IMPLEMENTED | — |
| Ringkasan / Analisis / Kesimpulan / Rekomendasi | NOT IMPLEMENTED | — |
| Status laporan | EXISTING | `LapsitStatus` |
| Lampiran | NOT IMPLEMENTED | — |
| Riwayat perubahan Lapsit | NOT IMPLEMENTED (nilai draf AI ditimpa saat disetujui) | `AuthAudit` hanya mencatat aksi |
| Audit log | EXISTING | `AuthAudit` |

### Jumlah baris (lokal, read-only, 2026-12-09)

Lapsit: 2 (1 FINAL/MANUAL, 1 FINAL/HERMES). Kotamaops: 30. SituationRevision: 33. User: 2 (SUPER_ADMIN, OPERATOR_PUSDALOPS = akun `hermes`).
Baris `HERMES` yang ada tidak memiliki jalur pembuatan di kode; asalnya UNKNOWN (kemungkinan dimasukkan manual saat pengembangan).

### ERD

```mermaid
erDiagram
  User }o--o| Kotamaops : "kotamaopsId (Operator Kodam)"
  Kotamaops ||--o| Situation : "kotamaopsId unique, cascade"
  Kotamaops ||--o{ SituationRevision : "cascade"
  User |o--o{ SituationRevision : "editorId, set null"
  Kotamaops |o--o{ Lapsit : "kotamaopsId, set null"
  User |o--o{ Lapsit : "reporterId (LapsitReporter)"
  User |o--o{ Lapsit : "verifierId (LapsitVerifier)"
  User ||--o{ PasswordReset : cascade
  User |o--o{ AuthAudit : "actorId / targetId"

  Lapsit {
    string id PK
    string clientKey UK
    string kotamaopsId FK
    string kotamaopsCode
    datetime waktuKejadian
    string zonaKejadian
    string tempat
    string jenisKejadian
    string motif
    json kerugian
    LapsitStatus status
    LapsitSumber sumber
    string pesanAsli
    string verifierId FK
  }
  Situation {
    string kotamaopsId UK
    OpsStatus status
    int personnel
    int deployed
    int incidentCount
    string note
  }
```

## Status implementasi

Skema laporan dasar EXISTING; entitas AI (Haljol, ringkasan, analisis, lampiran, riwayat koreksi) NOT IMPLEMENTED.

## Keterbatasan

Pilihan nilai (jenis, motif, zona, kerugian) hanya dijaga kode aplikasi. Penulisan langsung ke DB (mis. `psql`) dapat memasukkan nilai di luar daftar.

## Kebutuhan integrasi

Tempat menyimpan: nilai asli draf AI, alasan/keyakinan per field, keterkaitan antar-laporan (duplikat/pembaruan), hasil AI (ringkasan/analisis) sebagai draf.

## Risiko

`Lapsit` tidak punya `updatedAt` atau tabel revisi; koreksi operator atas draf Hermes tidak dapat ditelusuri balik.

## Rekomendasi (PROPOSED, additive)

1. Kolom `Lapsit.aiDraft Json?` (snapshot nilai Hermes sebelum koreksi) + `aiMeta Json?` (model, versi prompt, keyakinan, alasan per field).
2. Tabel `LapsitRevision` (pola sama dengan `SituationRevision`).
3. Kolom `Lapsit.relatedId` / tabel `LapsitLink(type: DUPLIKAT|PEMBARUAN|KOREKSI|BERTENTANGAN)`.
4. Tabel `AiProduct` (jenis: RINGKASAN|ANALISIS|HALJOL_USULAN, status DRAF/FINAL/DITOLAK, sumber Lapsit ids, isi, verifier) — hanya setelah format resmi ditetapkan.
