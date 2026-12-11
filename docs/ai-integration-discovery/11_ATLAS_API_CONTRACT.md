# 11 — ATLAS API Contract

## Tujuan

Inventaris endpoint yang relevan untuk Hermes, dan kontrak endpoint usulan.

## Ruang lingkup

`src/app/api/ops/*`, `src/app/api/ai/*`, endpoint baca yang dipakai CLI `atlas`, dan Hermes API server.

## Temuan aktual

Aturan umum (`src/proxy.ts`): semua `/api/*` kecuali daftar publik (`gate.ts:6-14`) wajib cookie sesi hidup → 401; `/api/ops/users*`, `/api/ops/audit*`, `/api/cctv/tokens*` wajib admin → 403; permintaan tulis lintas situs → 403. Body error selalu `{ "error": "<pesan Indonesia>" }`.

### Endpoint yang ada

| Method | Endpoint | Fungsi | Authn | Authz | Request | Response | Validasi | Ref |
|---|---|---|---|---|---|---|---|---|
| POST | `/api/ops/login` | Masuk | publik | — | JSON `{username,password,remember?}` | set cookie `atlas_ops` | rate limit, audit | `api/ops/login/route.ts:34` |
| POST | `/api/ops/logout` | Keluar | publik | — | — | hapus cookie | audit | `logout/route.ts:9` |
| GET | `/api/ops/situations` | Situasi semua Kotamaops dalam scope | sesi | `situationWhere` (Kodam: satuannya) | — | `{situations:[{id,code,name,region,location,status,personnel,deployed,incidentCount,note,updatedByName,updatedAt}]}` | — | `situations/route.ts:8` |
| PATCH | `/api/ops/situations/{id}` | Ubah situasi | sesi | `canWriteSituation` + scope; luar scope = 404 | JSON `{status,personnel,deployed,incidentCount,note}` | baris tersimpan | `parseSituation`; transaksi + `SituationRevision`; **tanpa** `writeAudit` | `situations/[id]/route.ts:8` |
| POST | `/api/ops/lapsit` | Buat Lapsit FINAL/MANUAL | sesi | `canOpenLapsit` + scope Kodam | multipart (nama field: dokumen 03) | 201 `{id}` / 200 `{id,duplicate:true}` | `parseLapsit`, Kotamaops ada, unique `clientKey`, audit | `api/ops/lapsit/route.ts:11` |
| PATCH | `/api/ops/lapsit/{id}` | Setujui (`aksi=setujui` + seluruh field) / tolak (`aksi=tolak`) draf | sesi | `canOpenLapsit` + `lapsitScope`; luar scope = 404 | multipart | `{id}`; 409 bila bukan DRAF | `parseLapsit`, conditional update, audit | `api/ops/lapsit/[id]/route.ts:12` |
| GET | `/api/ops/kotamaops` | Daftar Kotamaops (master) | sesi | `canAddKotamaops` (admin, Pusdalops) | — | daftar | — | `kotamaops/route.ts:11` |
| POST/PATCH/DELETE | `/api/ops/kotamaops[/id]` | Kelola master | sesi | add/edit: admin+Pusdalops; delete: admin | JSON | — | `parseNewKotamaops`, audit | `kotamaops/**` |
| GET/POST/PATCH | `/api/ops/users[/id]` | Kelola akun | sesi | admin | JSON | — | `parseNewUser/parseUserPatch`, audit | `users/**` |
| GET | `/api/ops/audit` | Jejak audit | sesi | admin | — | daftar | — | `audit/route.ts:8` |
| POST | `/api/ai/chat` | Chat → Hermes | sesi | semua peran login | JSON `{messages:[{role,content}]}` (≤20 giliran, user ≤2000 karakter) | `{reply}` | `parseChatMessages`, rate 10/menit/pengguna | `api/ai/chat/route.ts` |
| POST | `/api/ai/overview` | Ringkasan alert heuristik | sesi | — | JSON `{mode:'alerts',payload}` | brief | rate limit IP | `api/ai/overview/route.ts` |
| GET | `/api/earthquakes`, `/api/volcanoes`, `/api/weather`, `/api/fires`, `/api/news`, `/api/gdelt`, `/api/gdelt-events`, `/api/maritime`, `/api/sources` | Feed publik | sesi | — | — | JSON feed | — | `src/app/api/*` |
| GET | `/api/health`, `/api/health/ready` | Kesehatan app/DB | publik | — | — | `{status,database}` | — | `health/**` |

Hermes API server (di luar repo): `POST http://127.0.0.1:8642/v1/chat/completions` (OpenAI-compatible, Bearer key), `GET /health`.

### Kategori yang diminta

| Kategori | Ada? |
|---|---|
| Baca laporan (Lapsit) | **NOT IMPLEMENTED** sebagai API (hanya halaman server-rendered) |
| Master data | PARTIAL: `/api/ops/kotamaops` (hanya admin/Pusdalops); daftar pilihan Lapsit tidak ada endpoint |
| Pencarian laporan | NOT IMPLEMENTED (hanya filter halaman `/lapsit/daftar`) |
| Pemeriksaan duplikasi | NOT IMPLEMENTED (hanya idempotensi `clientKey`) |
| Pembuatan laporan | EXISTING (FINAL langsung) |
| Pembuatan draf AI | NOT IMPLEMENTED |
| Pembaruan laporan FINAL | NOT IMPLEMENTED |
| Validasi tanpa simpan (dry-run) | NOT IMPLEMENTED |
| Persetujuan | EXISTING (`PATCH /api/ops/lapsit/{id}`) |
| Upload | NOT IMPLEMENTED (kecuali logo Kotamaops) |
| Ringkasan / Haljol / Analisis | NOT IMPLEMENTED |

### Endpoint usulan (PROPOSED, additive)

| Method | Endpoint | Fungsi | Authz | Catatan |
|---|---|---|---|---|
| GET | `/api/ops/lapsit/opsi` | Daftar pilihan + Kotamaops dalam scope | `canOpenLapsit` atau peran HERMES | Satu sumber dengan `parseLapsit` |
| POST | `/api/ops/lapsit/validasi` | Dry-run `parseLapsit` → `{ok, error?, normal}` | idem | Tidak menulis |
| POST | `/api/ops/lapsit/draf` | Buat Lapsit **DRAF/HERMES** | peran HERMES saja | Server memaksa `status=DRAF, sumber=HERMES`; wajib `pesan_asli` (≤20.000); `client_key` = `wa-<id>`/`doc-<hash>`; audit `lapsit_draft_create` |
| GET | `/api/ops/lapsit?dari&sampai&kotamaops&jenis&status` | Baca Lapsit berscope, berhalaman | `canOpenLapsit`/HERMES | Kodam hanya satuannya |
| GET | `/api/ops/lapsit/kandidat-duplikat?...` | Kandidat kejadian sama | idem | Deterministik |

Contoh sintetis `POST /api/ops/lapsit/draf`:

```http
POST /api/ops/lapsit/draf
Content-Type: multipart/form-data
Cookie: atlas_ops=<sesi akun layanan>

client_key=wa-SINTETIS-0001
kotamaops=clxKOTAMAOPS-SINTETIS
waktu_pembuatan=2026-12-09T08:00   zona_pembuatan=WITA
waktu_kejadian=2026-12-09T06:30    zona_kejadian=WITA
tempat=Desa Contoh, Kecamatan Sintetis
jenis_kejadian=Bencana Alam
motif=Faktor alam
kerugian_lain=Rumah warga
kerugian_jenis_lain=Bangunan   kerugian_kondisi_lain=Rusak ringan
kerugian_jumlah_lain=3         kerugian_satuan_lain=Unit
pesan_asli=<teks pesan sintetis utuh>
```

```json
{ "id": "clxDRAFSINTETIS", "status": "DRAF" }
```

Kiriman ulang dengan `client_key` sama → `200 {"id":"clxDRAFSINTETIS","duplicate":true}`. Peran lain → 403. Pilihan tidak dikenal → `400 {"error":"Jenis kejadian tidak dikenal."}`.

### Integrasi Hermes dan CLI yang ada

| Perintah CLI | Jalur | Masalah |
|---|---|---|
| `atlas get /api/...` | API + cookie akun `hermes` | OK; akun `hermes` = OPERATOR_PUSDALOPS (melihat semua satuan) |
| `atlas situasi` | `psql` langsung sebagai role DB `atlas` | Melewati API, scope, dan audit |
| `atlas perbarui` | Baca `psql`, tulis `PATCH /api/ops/situations` | Penulisan tanpa persetujuan manusia; tercatat sebagai akun `hermes`, bukan pengirim pesan |
| `atlas gempa/gunung/cuaca/berita` | API + jq | OK (baca) |

## Status implementasi

Lihat tabel. Endpoint draf/baca Lapsit untuk Hermes NOT IMPLEMENTED.

## Keterbatasan

Tidak ada spesifikasi OpenAPI; kontrak diambil dari kode. Respons login dan beberapa route tidak dibaca rinci.

## Kebutuhan integrasi

Endpoint usulan di atas; ganti `psql` di CLI dengan `GET /api/ops/situations`.

## Risiko

Memakai `POST /api/ops/lapsit` untuk Hermes menghasilkan FINAL tanpa verifikasi.

## Rekomendasi

Implementasikan `draf` + `opsi` + `validasi` lebih dulu; `GET lapsit` dan `kandidat-duplikat` menyusul.
