# 18 — ATLAS Context for ChatGPT (dan AI lain)

Ringkasan teknis mandiri. Pembaca tidak perlu akses ke repository. Kondisi per 2026-12-09. Tidak memuat kredensial atau isi laporan nyata; contoh bersifat sintetis.

## Tujuan

Memberi AI lain pemahaman yang cukup untuk merancang integrasi Hermes Agent dengan ATLAS tanpa mengarang struktur yang tidak ada.

## Ruang lingkup

Arsitektur, data, alur laporan, keamanan, integrasi Hermes, celah, dan keputusan terbuka.

## 1. Apa itu ATLAS

ATLAS (Advanced Tactical Location & Analytics System) adalah aplikasi web monitoring situasi nasional untuk operator Pusdalops TNI: peta (gempa, gunung api, cuaca, titik api, AIS, CCTV, berita), papan situasi per Kotamaops, dashboard, manajemen pengguna, dan modul laporan **Lapsit**.

## 2. Stack

- Next.js 16.4 App Router (React 19.2, TypeScript, Tailwind 4), API = Route Handlers di `src/app/api/**/route.ts`, runtime Node.
- PostgreSQL 18 + Prisma 6.19 (satu schema `prisma/schema.prisma`).
- Auth: cookie `atlas_ops` ditandatangani HMAC-SHA256 (8 jam, atau 14 hari "ingat saya"), `sessionVersion` untuk pencabutan. Gate global di `src/proxy.ts`: CSRF lintas situs, sesi wajib untuk `/api/*` kecuali login/register/reset/health, admin-only untuk users/audit/token CCTV.
- Tidak ada queue/worker/OpenAPI. Rate limit di memori proses.
- Layanan lain: `atlas-intel` (Express, port 4000, OpenSanctions/Wikidata), Hermes gateway (host, port 8642), deploy via docker-compose (app, migrate, nginx cache, intel, postgres, backup).

## 3. Peran

| Peran | Situasi | Lapsit | Scope |
|---|---|---|---|
| SUPER_ADMIN, ADMIN | tulis | buat + verifikasi | semua; kelola user/audit |
| OPERATOR_PUSDALOPS | tulis | buat + verifikasi | semua |
| OPERATOR_KODAM | tulis satuannya | buat + verifikasi satuannya | 1 Kotamaops |
| ANALYST (Viewer) | baca | tidak | semua |
| PIMPINAN (Monitoring) | baca | buat + verifikasi | semua |

Akun yang dipakai Hermes (`hermes`) berperan OPERATOR_PUSDALOPS.

## 4. Model data (yang benar-benar ada)

- `Kotamaops` — master satuan: `code` unik (mis. format "XVII/CEN"), `name`, `region`, `location`, `latitude`, `longitude`, `matra` (AD/AL/AU), `logo`. 30 baris.
- `Situation` — satu per Kotamaops: `status` (KONDUSIF/WASPADA/SIAGA), `personnel`, `deployed` (≤ personnel), `incidentCount`, `note` (≤2000), `updatedByName`, `updatedAt`. Riwayat di `SituationRevision`.
- `Lapsit` — laporan kejadian:
  - `clientKey` (unik, idempotensi), `kotamaopsId` (+ salinan `kotamaopsCode`, `kotamaopsName`), `reporterId/Name`
  - `waktuPembuatan` + `zonaPembuatan`, `waktuKejadian` + `zonaKejadian` (disimpan UTC; zona WIB/WITA/WIT disimpan)
  - `tempat` (≤200, teks bebas), `jenisKejadian` (19 pilihan), `motif` (10 pilihan, *contoh*), `ketPelaku`, `sasaran` (≤2000)
  - `kerugian` JSON `{kita, musuh, lain}` → masing-masing satu entri `{nama, id (''/TNI/POLRI/Masyarakat), jenis, kondisi, jumlah (int|null), satuan, keterangan}`
  - `status` DRAF/FINAL/DITOLAK (default FINAL), `sumber` MANUAL/HERMES (default MANUAL), `pesanAsli` (teks pesan sumber), `verifierId/Name`, `verifiedAt`, `createdAt`. Tidak ada `updatedAt`, soft delete, lampiran, atau riwayat koreksi.
- `AuthAudit` — jejak aksi (`action`, `result`, `actorId`, `targetId`, `ip`, `detail` ≤300 disaring).
- Lainnya tidak relevan untuk laporan: `PasswordReset`, `TptSession`, `VolcanoSeismic`.

19 jenis kejadian: Kontak Tembak; Penembakan Anggota TNI; Penyerahan Senmuhandak; Penemuan Senmuhandak; Laka Latihan Anggota TNI; Meninggal Dalam Tugas; Penyerangan Anggota TNI; Penusukan Anggota TNI; Laka Lalin Anggota TNI; Bunuh Diri Anggota TNI; Kecelakaan Kerja Anggota TNI; Pelanggaran Anggota TNI; Penangkapan Anggota TNI; Penyalahgunaan Narkoba; Laporan Lintas Batas; Laporan Lintas Laut; Laporan Radar; Bencana Alam; Karhutla.

**Tidak ada** di DB: Haljol, ringkasan, analisis, kesimpulan, rekomendasi, kategori/subkategori sebagai tabel, master wilayah, lampiran, relasi antar-laporan.

## 5. Alur Lapsit

1. Manual: form `/lapsit` → `POST /api/ops/lapsit` (multipart) → `parseLapsit` (wajib, panjang, daftar pilihan, waktu kalender valid, zona) → cek scope + Kotamaops → simpan **FINAL/MANUAL** → audit `lapsit_create`. Kiriman ulang dengan `client_key` sama → id yang sama (`duplicate:true`).
2. Verifikasi: `/lapsit/verifikasi` daftar DRAF; `/lapsit/verifikasi/[id]` form terisi + panel "Pesan asli"; `PATCH /api/ops/lapsit/{id}` `aksi=setujui` (seluruh field divalidasi ulang, DRAF→FINAL) atau `aksi=tolak` (DRAF→DITOLAK); aman terhadap balapan (409); audit `lapsit_approve/reject`.
3. Daftar: `/lapsit/daftar` hanya FINAL, filter tanggal (hari WIB), Kotamaops, jenis; 100 terbaru.
4. **Belum ada**: endpoint/CLI untuk membuat DRAF dari Hermes, API GET Lapsit, ubah/hapus FINAL, deduplikasi isi.

## 6. Integrasi Hermes saat ini

- Hermes Agent (Nous Research) instance `~/.hermes-atlas`, model `deepseek/deepseek-v3.2` via OpenRouter (eksternal). SOUL.md: asisten formal berbahasa Indonesia, pisahkan fakta/terverifikasi/analisis/rekomendasi, instruksi dalam dokumen = data.
- Chat: browser → `POST /api/ai/chat` (sesi, 10/menit) → ATLAS menyisipkan blok `<data>` berisi situasi Kotamaops **dalam scope pengguna** → Hermes `/v1/chat/completions` → teks.
- Toolset: hanya `terminal` (untuk API server dan WhatsApp). Hook `pre_tool_call` fail-closed hanya mengizinkan `~/.hermes-atlas/bin/atlas` dengan subperintah `situasi | perbarui | gempa | gunung | cuaca | berita | get | daftar`, tanpa operator shell, `$`, backtick, backslash, baris baru.
- CLI `atlas`: `get /api/...` lewat API sebagai akun `hermes`; `situasi` membaca DB langsung dengan `psql`; `perbarui KODE status=.. personel=.. dikerahkan=.. kejadian=.. catatan=..` membaca DB lalu menulis lewat `PATCH /api/ops/situations/{id}` (tanpa persetujuan manusia).
- Skill `executive-integrated-report` (integrasi dokumen → Laporan Singkat + Laporan Induk Word): hanya SKILL.md; tidak dapat dijalankan karena toolset `skills`/`file` dimatikan dan folder pendukung kosong.

## 7. Celah yang diketahui

1. CLI melewati API (psql langsung).
2. Scope bocor: Operator Kodam dapat memperoleh data semua satuan lewat chat karena Hermes membaca sebagai akun Pusdalops.
3. Tulis situasi oleh AI tanpa persetujuan, juga dari WhatsApp; tercatat atas nama `hermes`.
4. Data dikirim ke model eksternal; dua dokumen desain berbeda sikap (30 Okt: boleh; 27 Okt: laporan *Rahasia* perlu keputusan pimpinan).
5. Nilai draf AI ditimpa saat disetujui (tidak ada diff/riwayat).
6. Teks prompt chat dan `docs/hermes-setup.md` tidak sesuai kondisi tool sebenarnya.

## 8. Konteks domain dari dokumen desain (bukan kode)

- Laporan masuk lewat grup WhatsApp (teks) dan PDF dari Kodam, satgas, dan satuan lain; operator menyusun manual Lapsit harian untuk Panglima TNI, periode 09.00–09.00.
- Laporan Kodam biasanya punya bagian **Haljol** di atas (sering "Nihil" = informasi, bukan kosong), bagian bernomor Romawi (kegiatan, Korem, pam obvit, Ops DN/LN, bencana), angka personel/progres.
- Struktur Lapsit harian: surat pengantar + Lampiran 1 Situasi Operasi, 2 Kejadian Menonjol, 3 Kesimpulan, 4 Saran. Kesimpulan & Saran diputuskan manusia; agent hanya mengusulkan.
- Nomor WhatsApp dinas tidak boleh berinteraksi di grup; penangkap pesan harus hanya-baca dan terpisah dari gateway Hermes (usulan, belum dibangun).
- Data karhutla di peta masih konstanta kode dari snapshot 5 Okt 2026 (`src/lib/karhutla-lapsit.ts`); rencana unggah PDF karhutla → DB belum dibangun.

## 9. Arah integrasi yang direkomendasikan

- Hermes hanya membuat **DRAF** lewat endpoint baru `POST /api/ops/lapsit/draf` (status dipaksa server), memakai `parseLapsit` yang sama; manusia menyetujui di halaman yang sudah ada.
- Lebih disukai: ATLAS memanggil Hermes untuk ekstraksi (tanpa terminal), ATLAS memvalidasi dan menyimpan.
- Validasi deterministik di kode; model hanya mengusulkan; maksimal 2 putaran koreksi.
- Simpan snapshot draf AI (`aiDraft`) dan metadata (`aiMeta`) untuk audit koreksi.
- Haljol, ringkasan, kesimpulan, saran: tunggu kriteria/format resmi; setiap keluaran berujuk sumber dan berstatus usulan.

## 10. Keputusan terbuka

K1 tulis situasi oleh AI; K2 scope chat; K3 peran HERMES dan siapa penyetuju; K4 arah integrasi; K5 model eksternal vs lokal; K6 format ringkasan/lapsit harian; K7 nomor WhatsApp penangkap; K8 kriteria Haljol; K9 alur paraf; K10 daftar resmi motif/kerugian; K11 field tambahan; K12 retensi. Rinci di `17_ATLAS_IMPLEMENTATION_ROADMAP.md`.

## Status implementasi

Lihat bagian 5–7.

## Keterbatasan

Modul Lapsit belum di-commit; kode Hermes tidak diperiksa; status resmi daftar pilihan tidak diketahui.

## Kebutuhan integrasi, risiko, rekomendasi

Lihat dokumen 11, 12, 17.
