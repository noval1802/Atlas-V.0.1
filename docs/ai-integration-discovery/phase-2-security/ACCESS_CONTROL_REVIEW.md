# ATLAS Phase 2 — Access Control Review

Tanggal: 2026-12-09. PLAN ONLY.

## Tujuan

Memeriksa kontrol akses yang ada untuk manusia dan untuk Hermes, lalu menetapkan model least privilege yang diusulkan.

## 1. Lapisan kontrol yang ada (TERVERIFIKASI)

| Lapisan | Mekanisme | Ref |
|---|---|---|
| Transport/CSRF | Tulis lintas situs ditolak (`Sec-Fetch-Site`/`Origin`) | `src/lib/ops/gate.ts:38` |
| Sesi | Cookie HMAC, secret ≥32 karakter atau gagal tertutup; akun harus ACTIVE dan `sessionVersion` cocok | `session.ts:7`, `access.ts:158`, `gate.ts:55` |
| Gate global | `/api/*` wajib sesi kecuali 7 path publik; admin API untuk users/audit/token CCTV | `src/proxy.ts:14-24`, `gate.ts:6-35` |
| Halaman | `isProtectedPage` + `deniedPage` | `gate.ts:71`, `access.ts:92` |
| Route | Cek ulang `currentUser` + fungsi peran + scope | tiap `route.ts` |
| Scope | `situationWhere`, `lapsitScope`, luar scope = 404 | `access.ts:103`, `lapsit-scope.ts:6` |
| DB | FK, unique; peran DB tunggal `atlas` untuk aplikasi | `schema.prisma` |
| Hermes | Instance terpisah, toolset minimal, hook fail-closed | `~/.hermes-atlas/config.yaml`, `only-atlas.py` |

## 2. Matriks peran manusia (TERVERIFIKASI dari `access.ts`)

| Kemampuan | SUPER_ADMIN | ADMIN | OP_PUSDALOPS | OP_KODAM | ANALYST | PIMPINAN | Ref |
|---|---|---|---|---|---|---|---|
| Baca situasi | semua | semua | semua | satuannya | semua | semua | `access.ts:103` |
| Tulis situasi | ✓ | ✓ | ✓ | satuannya | ✗ | ✗ | `:44`, `:109` |
| Buka/buat Lapsit (FINAL) | ✓ | ✓ | ✓ | satuannya | ✗ | ✓ | `:54` |
| Setujui/tolak draf | ✓ | ✓ | ✓ | satuannya | ✗ | ✓ | `[id]/route.ts:15` |
| Tambah/ubah Kotamaops | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ | `:240` |
| Hapus Kotamaops | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | `:245` |
| Kelola pengguna / audit | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | `:23`, `gate.ts:22` |
| Ubah peran SUPER_ADMIN | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | `:32` |
| Chat AI | ✓ | ✓ | ✓ | ✓ (data berscope) | ✓ | ✓ | `ai/chat/route.ts:15` |
| Feed publik | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | `proxy.ts` |

Catatan untuk pemilik:
- PIMPINAN (label "Monitoring") dapat membuat Lapsit FINAL dan menyetujui draf. Perlu dikonfirmasi apakah ini dikehendaki (K3).
- Tidak ada pemisahan pembuat dan penyetuju: operator yang sama dapat membuat dan (bila draf) menyetujui.

## 3. Hak efektif Hermes saat ini

Akun `hermes` = `OPERATOR_PUSDALOPS` (TERVERIFIKASI, query read-only).

| Jalur | Hak efektif | Lewat API? | Scope | Status |
|---|---|---|---|---|
| `atlas situasi` | Baca `Situation`+`Kotamaops` | **Tidak** (psql) | semua | TERVERIFIKASI |
| `atlas perbarui` | Baca psql + PATCH situasi | Sebagian | semua | TERVERIFIKASI; 21 revisi tercatat |
| `atlas get /api/*` | GET apa pun yang boleh untuk OP_PUSDALOPS (situasi, kotamaops, feed); bukan users/audit | Ya | semua | TERVERIFIKASI |
| `atlas get … '<jq>'` | Termasuk builtin jq `env` | — | env proses CLI | TERVERIFIKASI lolos hook; isi env ASUMSI |
| POST/DELETE lain | Tidak tersedia di CLI | — | — | TERVERIFIKASI (CLI hanya GET dan PATCH situasi) |
| Kredensial `atlas-cred` + `atlas.cookie` | Hak penuh OP_PUSDALOPS bila dipakai di luar CLI | — | — | Terlindungi `600` dan hook; toolset `file` mati |
| DB via `trust` (lokal) | Semua role tanpa kata sandi | Tidak | seluruh DB | TERVERIFIKASI untuk proses lokal; dihalangi hook untuk AI |

Penanya dan scope:

| Kanal | Identitas penanya diketahui ATLAS? | Scope data yang dapat sampai ke penanya |
|---|---|---|
| Chat web | Ya (sesi) | Blok `<data>` berscope; **tetapi** tool membaca sebagai `hermes` (semua satuan) |
| WhatsApp | **Tidak** (hanya allowlist Hermes) | Semua satuan, plus tulis situasi |

## 4. Kesenjangan least privilege

| ID | Kesenjangan | Rujukan rencana |
|---|---|---|
| AC-1 | Akun AI berhak menulis situasi, Lapsit FINAL, menyetujui draf, mengubah Kotamaops | SR-05 |
| AC-2 | AI membaca DB tanpa API | SR-01, SR-10 |
| AC-3 | Scope penanya tidak diteruskan ke tool | SR-02 |
| AC-4 | Kanal WhatsApp tanpa pemetaan identitas | SR-03 |
| AC-5 | Tulis AI tanpa persetujuan | SR-04 |
| AC-6 | Filter jq bebas | SR-06 |
| AC-7 | Tidak ada peran akun layanan | SR-05 |
| AC-8 | Pembuat = penyetuju mungkin sama | Keputusan K3 |

## 5. Model target (REKOMENDASI)

### Tahap sementara (tanpa kode)
`hermes` → `ANALYST`. Hak efektif: baca situasi + feed semua satuan. Tidak dapat tulis, tidak dapat Lapsit, tidak dapat Kotamaops/users/audit.

### Tahap target (kode additive)

| Kewenangan | `HERMES_SERVICE` | Operator | Ref usulan |
|---|---|---|---|
| Read situasi/feed | ✓ (berscope bila identitas diteruskan) | ✓ | `situationWhere` |
| Read Lapsit | ✓ via `GET /api/ops/lapsit` (dokumen 11) | ✓ | baru |
| Extract | di Hermes, tanpa DB | — | — |
| Validate | ✓ `POST /validasi` (tanpa tulis) | ✓ | baru |
| Draft / submit for approval | ✓ `POST /draf` (status dipaksa DRAF) | — | baru |
| Create FINAL | ✗ | ✓ | `canOpenLapsit` mengecualikan |
| Update situasi / FINAL | ✗ (usulan saja) | ✓ | `canWriteSituation` mengecualikan |
| Delete | ✗ | admin | — |
| Approve / reject | ✗ | ✓ | `[id]` mengecualikan |
| Login UI | ✗ (opsional: tolak di halaman) | ✓ | `homeForRole` |

Fungsi yang harus diuji saat menambah peran: `canWriteSituation`, `canOpenLapsit`, `seesAllKotamaops`, `canAddKotamaops`, `canManageUsers`, `portalLabel`, `homeForRole`, `portalLinks`, `allowedNext`, `deniedPage`, `superAdminRoleChangeError`, `parseNewUser`/`parseUserPatch` (daftar `OPS_ROLES`), UI `/pengguna`.

## 6. Acceptance criteria (ringkas)

- Matriks hak akun AI di atas terbukti dengan uji HTTP: setiap ✗ menghasilkan 403/404.
- Tidak ada akses DB dari CLI (`grep psql` = 0).
- Chat dari OP_KODAM sintetis tidak pernah memuat satuan lain (T18).
- Setiap tulis yang berasal dari AI tercatat dengan aktor dan kanal (SR-08).

## 7. Keputusan pemilik

- Peran PIMPINAN untuk Lapsit.
- Pemisahan pembuat/penyetuju.
- Peran `HERMES_SERVICE` vs akun ANALYST.
- Siapa yang ada di allowlist WhatsApp.
