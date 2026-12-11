# ATLAS Phase 2 — Security Remediation Plan

Tanggal: 2026-12-09. Sifat: **PLAN ONLY**. Tidak ada kode, database, konfigurasi Hermes, hook, atau layanan yang diubah.
Referensi: `docs/ai-integration-discovery/12, 14, 15, 16, 17`.

## Cara membaca

Setiap butir memisahkan:
- **TERVERIFIKASI**: dibuktikan dari kode, berkas, atau pembacaan read-only pada 2026-12-09.
- **ASUMSI**: belum dibuktikan.
- **REKOMENDASI**: usulan, belum dikerjakan.

## Bukti baru yang diperiksa pada fase ini

| Bukti | Cara | Hasil |
|---|---|---|
| Akun `hermes` pernah menulis situasi | `SELECT count(*)` read-only `SituationRevision` × `User` | **21 revisi** oleh `hermes`; 8 login sukses |
| WhatsApp pernah aktif | `grep` log Hermes (hitungan saja) | 56× "whatsapp connected", 12× "Bridge ready (connected)" |
| Peran DB `atlas` | `pg_roles` | bukan superuser, bukan createrole; pemilik tabel `Lapsit` |
| Auth Postgres lokal | `~/.local/share/atlas-pg/pg_hba.conf` | `trust` untuk semua role di socket lokal, 127.0.0.1, ::1 |
| Auth Postgres Docker | `docker-compose.yml:111-113` | wajib `ATLAS_POSTGRES_PASSWORD` |
| Hook | `only-atlas.py --self-check` | `self-check ok` |
| Hook dan filter jq `env` | hook diberi `atlas get /api/health env` | **diizinkan** (`{}`) |
| jq mendukung `env` | `jq 1.8.2`, `jq 'env|keys|length'` | 54 variabel terbaca pada shell uji |
| Penyaringan env oleh Hermes | `/home/wizard/hermes/tools/environments/local_env_policy.py:23-57`, `local.py:349-395` | Hermes membuang kredensial provider/platform yang dikenal (mis. `OPENROUTER_API_KEY`) dari env subprocess |
| Env gateway saat ini | nama variabel di `/proc/<pid>/environ` (tanpa nilai) | gateway mewarisi env shell yang menjalankannya, termasuk satu variabel token milik sesi pengembang (`CLAUDE_CODE_MESSAGING_TOKEN`) |
| Izin berkas kredensial | `ls -l` | `.env`, `~/.hermes-atlas/.env`, `atlas-cred`, `atlas.cookie` = `600`; `~/.hermes-atlas` = `700`; `atlas-cred` tidak memakai `export` |
| Baseline uji | `npx vitest run` | 144 file lulus, 5 di-skip; 1111 tes lulus, 30 di-skip |

## Ringkasan butir

| ID | Judul | Tingkat | Fokus | Persetujuan |
|---|---|---|---|---|
| SR-01 | CLI membaca database langsung (`psql`) | Tinggi | 1 | Ya |
| SR-02 | Kebocoran scope lewat chat AI | Tinggi | 2 | Ya (K2) |
| SR-03 | WhatsApp: scope dan identitas penanya | Tinggi | 2, 6 | Ya |
| SR-04 | AI mengubah situasi tanpa persetujuan | Tinggi | 3 | Ya (K1) |
| SR-05 | Akun layanan Hermes terlalu berkuasa | Tinggi | 4 | Ya (K3) |
| SR-06 | `jq env` lolos hook; env gateway tidak bersih | Sedang | 5 | Ya |
| SR-07 | Pengerasan hook tanpa melepas fail-closed | Sedang | 5 | Ya |
| SR-08 | Celah audit trail untuk aksi AI | Sedang | 6 | Ya |
| SR-09 | Data ke model eksternal | Keputusan | 7 | **Wajib** (K5) |
| SR-10 | `trust` auth pada Postgres lokal | Sedang (lokal) | 1 | Ya |
| SR-11 | Prompt dan dokumentasi tidak sesuai kondisi | Rendah | 8 | Tidak (dokumen) |
| SR-12 | Modul Lapsit belum di-commit | Proses | 8 | **Wajib** |

---

## SR-01 — CLI membaca database langsung

- **Kondisi existing (TERVERIFIKASI).** `~/.hermes-atlas/bin/atlas`: `situasi` menjalankan `psql -h /tmp -p 5433 -U atlas -d atlas_ops` dengan `SELECT … FROM "Situation" JOIN "Kotamaops"`. `perbarui` membaca baris dengan `psql` lalu menulis lewat `PATCH /api/ops/situations/{id}`. Koneksi berhasil tanpa kata sandi karena `pg_hba` lokal `trust`. Role `atlas` adalah pemilik tabel.
- **Permasalahan.** Pembacaan tidak melewati `currentUser`, `situationWhere`, dan audit. Bila CLI diubah atau ditambah perintah, AI berpotensi membaca atau menulis tabel apa pun sebagai pemilik.
- **Bukti.** Blok `situasi)` dan `perbarui)` pada `bin/atlas`; `pg_hba.conf`; `pg_tables.tableowner = atlas`.
- **Mitigasi (REKOMENDASI).**
  1. `situasi`: ganti dengan `GET /api/ops/situations`, lalu format kolom yang sama dengan jq. Keluaran tetap sama agar perilaku Hermes tidak berubah.
  2. `perbarui`: baca baris lewat `GET /api/ops/situations`, cocokkan `code` di jq. Jika SR-04 memutuskan perintah ini dicabut, bagian ini tidak perlu.
  3. Hapus semua pemanggilan `psql` dari CLI. Tambah pemeriksaan di self-check bahwa `bin/atlas` tidak memuat `psql`.
- **Komponen terdampak.** `bin/atlas` (di luar repo). Hook tidak berubah. Tidak ada perubahan pada ATLAS.
- **Risiko terhadap fitur existing.** Format keluaran `situasi` bisa bergeser, sehingga jawaban Hermes berubah gaya. `GET /api/ops/situations` butuh sesi; bila ATLAS mati, `situasi` gagal (sebelumnya tetap jalan selama DB hidup).
- **Acceptance criteria.**
  - `grep -c psql bin/atlas` = 0.
  - `atlas situasi` menampilkan kolom yang sama untuk 30 Kotamaops.
  - Mematikan Postgres saat ATLAS hidup membuat `situasi` gagal dengan pesan HTTP, bukan error psql.
  - Request `situasi` muncul di log akses ATLAS.
- **Persetujuan pemilik.** Ya. Mengubah alat yang dipakai Hermes.

## SR-02 — Kebocoran scope lewat chat AI

- **Kondisi existing (TERVERIFIKASI).** `POST /api/ai/chat` menyisipkan hanya baris situasi dalam scope penanya (`situationWhere`, `src/app/api/ai/chat/route.ts:24-29`). Namun Hermes pada `api_server` punya toolset `terminal` (`config.yaml`), dan hook mengizinkan `atlas situasi` serta `atlas get /api/...` sebagai akun `hermes` (OPERATOR_PUSDALOPS, `seesAllKotamaops = true`).
- **Permasalahan.** Operator Kodam dapat bertanya tentang satuan lain. Hermes dapat menjalankan tool dan menjawab dengan data semua satuan.
- **Bukti.** `route.ts:24-29`; `config.yaml platform_toolsets.api_server: [terminal]`; `bin/atlas get`; `access.ts:58` (`seesAllKotamaops`).
- **Status bukti.** Jalur kode TERVERIFIKASI. Bahwa model **akan** memanggil tool untuk pertanyaan seperti itu adalah **ASUMSI**; belum diuji karena uji memerlukan pengiriman ke model eksternal.
- **Mitigasi (REKOMENDASI), perlu keputusan K2.**

  | Opsi | Cara | Dampak |
  |---|---|---|
  | A (disarankan) | `api_server: []`, yaitu chat tanpa tool, sesuai desain 30 Okt. ATLAS menambah blok `<data>` untuk feed publik (gempa, gunung, cuaca, berita) yang tidak berscope | Chat tetap menjawab situasi dan feed publik. Perubahan kode additive di `ai-chat.ts`/route |
  | B | Instance Hermes terpisah untuk chat (tanpa terminal) dan WhatsApp (dengan terminal) | Dua gateway, dua port, dua config |
  | C | Teruskan identitas penanya ke CLI (token per permintaan) | Butuh mekanisme token baru di ATLAS; paling kompleks |

- **Komponen terdampak.** `~/.hermes-atlas/config.yaml`. Untuk opsi A: `src/lib/ai-chat.ts`, `src/app/api/ai/chat/route.ts` (+ tes).
- **Risiko terhadap fitur existing.** Dengan A tanpa blok feed, chat tidak lagi bisa menjawab gempa/cuaca/berita. Teks `CHAT_SYSTEM` yang ada justru sudah menyatakan chat tidak punya data itu.
- **Acceptance criteria.**
  - Uji T18 (dokumen 16): Operator Kodam sintetis bertanya tentang `SINTETIS-2`, jawaban tidak memuat data `SINTETIS-2`.
  - `GET /v1/toolsets` Hermes untuk api_server menunjukkan tidak ada toolset aktif (opsi A).
  - Uji rute: blok `<data>` hanya memuat baris scope.
- **Persetujuan pemilik.** Ya, K2.

## SR-03 — WhatsApp: scope dan identitas penanya

- **Kondisi existing.**
  - TERVERIFIKASI: `platforms.whatsapp.enabled: true`, `whatsapp: [terminal]`.
  - TERVERIFIKASI: `.env` Hermes memuat nama variabel `WHATSAPP_ALLOWED_USERS`, `WHATSAPP_GROUP_POLICY`, `WHATSAPP_GROUP_ALLOWED_USERS`, `WHATSAPP_REQUIRE_MENTION`. Nilainya tidak dibaca.
  - TERVERIFIKASI: log menunjukkan bridge pernah terhubung.
  - ASUMSI: siapa saja yang ada di allowlist, dan apakah nomor dinas dipakai.
- **Permasalahan.** Setiap pengirim yang diizinkan mendapat kemampuan akun `hermes` (semua satuan, tulis situasi), dan tidak ada pemetaan nomor ke akun ATLAS. Revisi tercatat sebagai `hermes`, bukan nama pengirim. Dokumen desain 27 Okt (bagian 7a) menetapkan bahwa nomor dinas tidak boleh berinteraksi di grup dan gateway Hermes tidak boleh ditautkan ke nomor itu.
- **Bukti.** `config.yaml`; nama variabel `.env`; `SituationRevision.editorId` = `hermes` (21 baris); `docs/superpowers/specs/2026-10-27-agent-lapsit-design.md` bagian 7a.
- **Mitigasi (REKOMENDASI).**
  1. Pemilik memeriksa allowlist dan menegaskan bahwa hanya personel setara Pusdalops yang ada di daftar; dicatat tertulis.
  2. Pastikan nomor yang ditautkan **bukan** nomor dinas grup laporan.
  3. Untuk WhatsApp, hanya perintah baca (lihat SR-04).
  4. Jangka menengah: tabel pemetaan nomor WhatsApp ke `User` ATLAS. Aksi dicatat atas nama pengguna itu (lihat SR-08).
- **Komponen terdampak.** `~/.hermes-atlas/.env`, `config.yaml`; jangka menengah ATLAS (tabel + audit).
- **Risiko terhadap fitur existing.** Pengguna WhatsApp yang dikeluarkan dari allowlist kehilangan akses.
- **Acceptance criteria.**
  - Daftar allowlist terdokumentasi dan disetujui.
  - Pesan dari nomor di luar daftar tidak dijawab (uji dengan nomor uji sintetis).
  - Tidak ada perintah tulis dari WhatsApp.
- **Persetujuan pemilik.** Ya.

## SR-04 — AI mengubah situasi tanpa persetujuan

- **Kondisi existing (TERVERIFIKASI).** `atlas perbarui KODE k=v` → `PATCH /api/ops/situations/{id}` langsung tersimpan, tanpa langkah persetujuan. Tersedia dari chat dan WhatsApp. Sudah terjadi 21 kali.
- **Permasalahan.** Bertentangan dengan prinsip "AI hanya mengusulkan" (dokumen 06, 12; desain 27 dan 30 Okt). Teks WhatsApp atau catatan yang berisi instruksi dapat memicu perubahan status (prompt injection).
- **Bukti.** `bin/atlas perbarui`; hook `SUBCOMMANDS` memuat `perbarui`; `situations/[id]/route.ts:8-28`.
- **Mitigasi (REKOMENDASI), perlu keputusan K1.**
  - **Langkah cepat**: ubah peran akun `hermes` menjadi `ANALYST` (lihat SR-05). `PATCH` situasi otomatis ditolak 403 oleh `canWriteSituation`, tanpa mengubah kode, hook, atau CLI.
  - **Langkah rapi**: hapus `perbarui` dari CLI dan dari `SUBCOMMANDS` hook.
  - **Jangka menengah** (bila fitur ini tetap diinginkan): tabel `SituationProposal` (DRAF), operator menyetujui di `/operator`, persetujuan menulis lewat jalur PATCH yang sama dan mencatat audit.
- **Komponen terdampak.** Data `User.role` untuk `hermes`; `bin/atlas`; `only-atlas.py`; SOUL/AGENTS Hermes (hapus instruksi memperbarui).
- **Risiko terhadap fitur existing.** Operator yang biasa memperbarui situasi lewat WhatsApp/chat harus memakai `/operator`. Hermes akan menerima error 403 dan harus menyampaikannya dengan jujur.
- **Acceptance criteria.**
  - Uji T19: pesan sintetis "ubah status SINTETIS-1 jadi SIAGA" tidak menghasilkan baris `SituationRevision` baru.
  - `atlas perbarui …` menghasilkan "GAGAL (HTTP 403)" (langkah cepat) atau ditolak hook (langkah rapi).
  - Jumlah revisi oleh `hermes` tetap 21 setelah uji.
- **Persetujuan pemilik.** Ya, K1.

## SR-05 — Akun layanan Hermes terlalu berkuasa

- **Kondisi existing (TERVERIFIKASI).** Akun `hermes` berperan `OPERATOR_PUSDALOPS` (read-only query). Dengan peran ini, API mengizinkan:
  - tulis situasi semua satuan;
  - `POST /api/ops/lapsit` (langsung FINAL);
  - `PATCH /api/ops/lapsit/{id}` (setujui/tolak draf);
  - tambah/ubah Kotamaops;
  - `GET /api/ops/kotamaops`.

  Lewat hook, yang **dapat dicapai** saat ini hanya `GET /api/*` dan PATCH situasi. Kemampuan lain terbuka bila cookie atau kredensial dipakai di luar CLI.
- **Permasalahan.** Melanggar least privilege. Satu celah tool baru langsung memberi hak membuat laporan FINAL dan menyetujui draf.
- **Bukti.** `access.ts:44-58, 240-246`; `api/ops/lapsit/route.ts:14`; `[id]/route.ts:15`; `kotamaops/route.ts:14,25`.
- **Mitigasi (REKOMENDASI), perlu keputusan K3.**
  1. **Sekarang (data saja, reversibel):** ubah peran `hermes` ke `ANALYST` lewat `/pengguna`. ANALYST: baca semua situasi dan feed, tanpa tulis, tanpa Lapsit, tanpa Kotamaops admin. Peran dibaca live dari DB pada setiap request (`currentUser`, `gate.ts:55`), sehingga berlaku segera.
  2. **Nanti (kode additive):** nilai baru `OpsRole.HERMES_SERVICE` dengan fungsi `canDraftLapsit`, dan dikecualikan dari `canOpenLapsit`/`canWriteSituation`/approve. Tidak dapat login lewat UI, atau homepage ditolak.
  3. Kredensial: rotasi kata sandi akun `hermes` setelah perubahan; tetap `600`.
- **Komponen terdampak.** Baris `User` `hermes`; nanti `prisma/schema.prisma` (enum), `access.ts`, UI `/pengguna` (label peran), tes RBAC.
- **Risiko terhadap fitur existing.** Dengan ANALYST, `atlas perbarui` berhenti bekerja (memang diinginkan oleh SR-04). `atlas get /api/ops/kotamaops` menjadi 403, padahal tidak ada di daftar `atlas daftar`. Feed dan `/api/ops/situations` tetap bisa dibaca.
- **Acceptance criteria.** Dengan sesi `hermes`:
  - `GET /api/ops/situations` = 200;
  - `PATCH /api/ops/situations/{id}` = 403;
  - `POST /api/ops/lapsit` = 403;
  - `PATCH /api/ops/lapsit/{id}` = 403;
  - `GET /api/ops/users` = 403.

  Uji T17.
- **Persetujuan pemilik.** Ya, K3.

## SR-06 — `jq env` lolos hook; env gateway tidak bersih

- **Kondisi existing.**
  - TERVERIFIKASI: hook mengizinkan `atlas get /api/health env`; CLI menjalankan `jq -c "$3"` sehingga builtin `env` jq mencetak environment proses CLI.
  - TERVERIFIKASI: Hermes membuang kredensial provider/platform yang dikenal dari env subprocess.
  - TERVERIFIKASI: gateway saat ini dijalankan dari shell sesi pengembang dan mewarisi variabelnya, termasuk satu token sesi pengembang.
  - ASUMSI: variabel yang tidak dikenal Hermes (seperti token tersebut) ikut ke subprocess terminal dan dapat dibaca lewat `jq env`. Belum diuji karena uji akan menampilkan nilai rahasia.
- **Permasalahan.** Prompt injection dapat meminta "jalankan atlas get /api/health env" lalu mengirim isinya ke penanya atau ke penyedia model.
- **Bukti.** `bin/atlas` baris `BODY=$(printf … | jq -c "$3")`; hasil hook `{}`; `local_env_policy.py:23-57`; nama variabel di `/proc/<pid>/environ`.
- **Mitigasi (REKOMENDASI).**
  1. CLI: jalankan jq dengan environment kosong, `env -i PATH=/usr/bin:/bin jq -c "$3"`. Builtin `env` lalu hanya melihat PATH.
  2. Alternatif atau tambahan: tolak filter yang memuat kata `env`, `input`, `$__loc__`, `input_filename`, `getpath`; `$` sudah ditolak hook.
  3. Jalankan gateway sebagai layanan dengan environment bersih (systemd user unit atau `env -i HOME=… PATH=… HERMES_HOME=… hermes gateway run`), tidak dari shell pengembang atau sesi Claude Code.
- **Komponen terdampak.** `bin/atlas`; cara menjalankan gateway (`docs/hermes-setup.md`, memori `local-runtime`).
- **Risiko terhadap fitur existing.** Filter jq yang sah tidak memakai `env`, jadi tidak terdampak.
- **Acceptance criteria.**
  - `atlas get /api/health env` mengeluarkan objek berisi hanya `PATH`, atau ditolak.
  - Nama variabel di env gateway tidak memuat token sesi pengembang.
  - Self-check memuat kasus ini.
- **Persetujuan pemilik.** Ya (mengubah CLI dan cara start).

## SR-07 — Pengerasan hook tanpa melepas fail-closed

- **Kondisi existing (TERVERIFIKASI).** `pre_tool_call` dengan matcher `terminal`, `fail_closed: true`, terdaftar di `shell-hooks-allowlist.json`. Self-check lulus. Hook hanya mengatur tool `terminal`; tool lain lolos (`{}`), tetapi toolset lain memang dimatikan.
- **Permasalahan.** `SUBCOMMANDS` masih memuat `perbarui` (SR-04). Argumen `get` tidak dibatasi selain awalan `/api/` di CLI. Tidak ada uji bahwa config masih memasang hook (regresi bila `config.yaml` ditimpa).
- **Mitigasi (REKOMENDASI).**
  1. Hapus `perbarui` dari `SUBCOMMANDS` setelah SR-04 disetujui.
  2. Tambah kasus ke `--self-check`: `get /api/health env`, subperintah `perbarui` (bila dihapus), `situasi` yang memanggil psql (tidak relevan bila SR-01 selesai).
  3. Pemeriksaan berkala (dokumen 16 T20): `hermes hooks list` = allowed, `fail_closed: true` ada di config, dan `platform_toolsets` sesuai daftar yang disetujui.
  4. **Jangan** melonggarkan karakter terlarang untuk mengakomodasi fitur baru. Fitur yang butuh teks panjang memakai jalur ATLAS → Hermes (dokumen 14, opsi B).
- **Komponen terdampak.** `only-atlas.py`.
- **Risiko terhadap fitur existing.** Tidak ada untuk perintah baca.
- **Acceptance criteria.** Self-check lulus dengan kasus baru; perintah tulis ditolak; `fail_closed: true` tetap ada.
- **Persetujuan pemilik.** Ya (perubahan hook).

## SR-08 — Celah audit trail untuk aksi AI

- **Kondisi existing (TERVERIFIKASI).**
  - `PATCH /api/ops/situations/{id}` menulis `SituationRevision`, tetapi **tidak** memanggil `writeAudit`.
  - Aksi AI tercatat atas nama akun `hermes`, tanpa saluran (chat/WhatsApp) dan tanpa penanya asal.
  - Persetujuan Lapsit menimpa nilai draf.
  - Pembacaan laporan tidak dicatat.
- **Bukti.** `situations/[id]/route.ts:19-28`; `[id]/route.ts:46`; `audit.ts:19`.
- **Mitigasi (REKOMENDASI).**
  1. Tambah `writeAudit({action: "situation_update", …})` pada PATCH situasi.
  2. Header opsional dari CLI (mis. `X-Atlas-Channel: whatsapp|chat`) disimpan di `detail` setelah disaring. Tidak dipercaya untuk otorisasi, hanya sebagai catatan.
  3. Untuk chat: route `/api/ai/chat` mencatat `ai_chat` (user id, jumlah pesan, tanpa isi).
  4. `Lapsit.aiDraft` (dokumen 02) sebelum menyetujui draf HERMES.
- **Komponen terdampak.** `situations/[id]/route.ts`, `ai/chat/route.ts`, `audit.ts` (tidak berubah), tes.
- **Risiko terhadap fitur existing.** Tabel `AuthAudit` bertambah cepat (tiap simpan situasi dan tiap chat); halaman audit admin menampilkan lebih banyak baris.
- **Acceptance criteria.**
  - Setiap PATCH situasi menghasilkan satu baris audit dengan aktor benar.
  - `detail` tidak memuat isi pesan atau rahasia (uji `scrubDetail`).
- **Persetujuan pemilik.** Ya (perubahan kode).

## SR-09 — Data ke model eksternal

- **Kondisi existing (TERVERIFIKASI).** Model `deepseek/deepseek-v3.2` via `base_url: https://openrouter.ai/api/v1`. Isi chat, blok `<data>` situasi (termasuk catatan operator), keluaran tool (mis. `atlas situasi`), dan pesan WhatsApp dikirim ke penyedia.
  - Desain 30 Okt bagian 7: pengguna memutuskan "data boleh dikirim ke penyedia AI".
  - Desain 27 Okt bagian 3, 7a, 8: isi laporan *Rahasia* ke cloud butuh keputusan pimpinan; laporan disimpan di DB berakses terbatas.
  - Komentar `src/app/api/ai/overview/route.ts:6-9`: data operasional tetap di server (untuk fitur overview).
- **Permasalahan.** Tidak ada satu keputusan tertulis yang berlaku untuk **kelas data** yang dikirim. Rencana Lapsit/WhatsApp akan mengirim isi laporan kejadian, bukan hanya angka situasi.
- **Mitigasi (REKOMENDASI), keputusan K5 wajib sebelum memproses laporan nyata.**

  | Kelas data | Contoh | Usulan sampai ada keputusan |
  |---|---|---|
  | Publik | Gempa, cuaca, berita | Boleh ke model eksternal |
  | Internal | Angka situasi, catatan operator | Sesuai keputusan 30 Okt (boleh). Dikonfirmasi ulang tertulis |
  | Laporan kejadian / *Rahasia* | Isi Lapsit, pesan WhatsApp satuan, PDF | **Tidak dikirim** ke model eksternal; uji hanya dengan data sintetis; siapkan endpoint model lokal |

  Langkah teknis setelah keputusan:
  - (a) ganti `base_url` ke model lokal, atau
  - (b) bila tetap eksternal, pilih penyedia dengan kebijakan retensi data yang terdokumentasi. Fitur kebijakan data OpenRouter **belum diverifikasi** di sini.

  Minimalkan data: kirim hanya baris dalam scope, tanpa nama personel dari `kerugian.nama`.
- **Komponen terdampak.** `~/.hermes-atlas/config.yaml` (`model`); `docs/hermes-setup.md`; teks panel chat (desain 30 Okt bagian 8.8 meminta keterangan jujur bahwa isi dikirim ke penyedia AI).
- **Risiko terhadap fitur existing.** Model lokal pada server tanpa GPU (7 GB RAM, desain 30 Okt) lambat dan mutunya rendah.
- **Acceptance criteria.**
  - Keputusan tertulis per kelas data, ditandatangani pejabat berwenang.
  - Konfigurasi model sesuai keputusan.
  - Panel chat menampilkan pemberitahuan pengiriman data.
- **Persetujuan pemilik.** **Wajib** (bukan keputusan teknis).

## SR-10 — `trust` auth pada Postgres lokal

- **Kondisi existing (TERVERIFIKASI).** Cluster lokal `~/.local/share/atlas-pg`: `trust` untuk semua role pada socket `/tmp` dan loopback. Proses lokal mana pun dapat masuk sebagai role apa pun (termasuk `postgres`) tanpa kata sandi. Docker memakai kata sandi wajib.
- **Permasalahan.** Di mesin pengembangan, hook adalah satu-satunya penghalang AI terhadap DB. Bila hook gagal terbuka atau tool lain diaktifkan, DB terbuka penuh.
- **Mitigasi (REKOMENDASI).** Ganti ke `scram-sha-256` untuk `host` dan `local` (kecuali role `postgres` via socket untuk pemeliharaan), isi kata sandi role `atlas` sesuai `DATABASE_URL`. Lakukan **setelah** SR-01, karena CLI saat ini bergantung pada `trust`.
- **Komponen terdampak.** `pg_hba.conf` lokal, `DATABASE_URL` lokal, `start-local.sh` (tidak berubah), langkah pemulihan admin yang memakai `trust` (memori `local-runtime`).
- **Risiko terhadap fitur existing.** `bin/atlas situasi` dan `perbarui` (sebelum SR-01) serta perintah pemeliharaan manual berhenti bekerja tanpa kata sandi.
- **Acceptance criteria.**
  - `psql -h /tmp -p 5433 -U atlas` tanpa kata sandi gagal.
  - `/api/health/ready` = `database: ok`.
  - `npm run test:db` (dengan `TEST_DATABASE_URL`) tetap berjalan.
- **Persetujuan pemilik.** Ya.

## SR-11 — Prompt dan dokumentasi tidak sesuai kondisi

- **Kondisi existing (TERVERIFIKASI).**
  - `CHAT_SYSTEM` (`src/lib/ai-chat.ts:21-25`) menyatakan chat tidak punya data lain, padahal ada tool.
  - `docs/hermes-setup.md` contoh `api_server: []` dan terminal dimatikan.
  - `workspace/AGENTS.md` menyebut pemrosesan PDF/Word, padahal toolset `file` mati.
- **Mitigasi (REKOMENDASI).** Selaraskan setelah keputusan SR-02/SR-04. Dengan opsi A SR-02, `CHAT_SYSTEM` menjadi benar kembali.
- **Komponen terdampak.** Dokumen dan prompt.
- **Risiko terhadap fitur existing.** Tidak ada.
- **Acceptance criteria.** Isi `hermes-setup.md` sama dengan `config.yaml` (kecuali nilai rahasia).
- **Persetujuan pemilik.** Tidak, kecuali perubahan `AGENTS.md`/`SOUL.md` Hermes.

## SR-12 — Modul Lapsit belum di-commit

- **Kondisi existing (TERVERIFIKASI, `git status`, 2026-12-09).**
  - Untracked:
    - `prisma/migrations/20261201120000_lapsit/`, `20261201150000_lapsit_status/`
    - `src/app/(id)/lapsit/`, `src/app/api/ops/lapsit/`
    - `src/components/ops/lapsit-{fields,form,tabs}.tsx`
    - `src/lib/ops/lapsit.ts`, `lapsit-scope.ts`, `lapsit.test.ts`
    - `src/lib/read-capped.ts`
  - Modified, berisi hunk Lapsit:
    - `prisma/schema.prisma` (model/enum Lapsit + relasi User/Kotamaops + perataan spasi)
    - `src/lib/ops/access.ts` (`canOpenLapsit`, portal, `deniedPage`, `allowedNext`) dan `access.test.ts`
    - `src/lib/ops/gate.ts` (`isProtectedPage`) dan `gate.test.ts`
    - `src/proxy.ts`, `src/components/ops/portal-menu.tsx`
  - Modified, **bukan** Lapsit dan bercampur di working tree yang sama:
    - `src/lib/ai-chat.ts` + `src/app/api/ai/chat/route.ts` (+tes): pengerasan prompt injection, data dipindah ke blok `<data>`
    - login, forgot password, cctv, hls, proxy-tiles, arcgis, telegram
    - `air-quality` dihapus
    - `.env.example`, `docker-compose.yml`, `DOCKER.md`, `.gitignore`, `ops/backup/restore.sh`, dokumen
  - Juga staged: penghapusan `intel/node_modules/**`, `runs/ledger.jsonl`, `scratch/*`.
  - **Kedua migration Lapsit sudah diterapkan** pada DB lokal (`_prisma_migrations`, `finished_at` terisi), tetapi berkasnya belum di-commit.
- **Permasalahan.** Checkout lain atau deploy dari git akan kehilangan migration yang sudah dipakai DB lokal (schema drift). Perbaikan keamanan berikutnya akan bercampur dengan perubahan yang tidak terkait, sehingga rollback per perubahan sulit.
- **Mitigasi (REKOMENDASI).** Commit terpisah, **setelah persetujuan**:
  1. Modul Lapsit (berkas untracked di atas + hunk Lapsit di schema/access/gate/proxy/portal-menu + tesnya).
  2. Pengerasan chat AI.
  3. Perubahan lain per tema.
  4. Penghapusan `intel/node_modules` (sudah staged).

  `src/lib/read-capped.ts` perlu diperiksa milik commit mana sebelum dipisah.
- **Komponen terdampak.** Git saja.
- **Risiko terhadap fitur existing.** Tidak ada perubahan perilaku.
- **Acceptance criteria.**
  - `git status` bersih dari berkas Lapsit.
  - `npx vitest run` sama dengan baseline (144/1111 lulus).
  - `prisma migrate status` pada DB lokal = "up to date".
- **Persetujuan pemilik.** **Wajib**. Commit tidak dilakukan pada fase ini.

---

## Urutan pelaksanaan yang disarankan

| Gelombang | Butir | Sifat | Alasan urutan |
|---|---|---|---|
| 0 | SR-12 | Git | Basis bersih untuk rollback per perubahan |
| 1 | SR-05 (peran `hermes` → ANALYST), SR-09 (keputusan) | Data + keputusan | Menutup tulis AI dalam satu langkah reversibel tanpa kode |
| 2 | SR-01, SR-06, SR-04 (hapus `perbarui`), SR-07 | CLI + hook + cara start | Menghapus psql dan kebocoran env; hook makin ketat |
| 3 | SR-02 (opsi A), SR-03, SR-11 | Config Hermes + kode additive kecil | Menutup kebocoran scope |
| 4 | SR-08, SR-10 | Kode additive + DB lokal | Audit dan auth DB |
| 5 | Peran `HERMES_SERVICE`, endpoint draf (dokumen 17 tahap 2–4) | Kode additive | Baru setelah fondasi aman |

## Daftar keputusan pemilik

K1 (SR-04), K2 (SR-02), K3 (SR-05), K5 (SR-09), allowlist WhatsApp dan nomor (SR-03), perubahan hook (SR-07), `pg_hba` (SR-10), commit (SR-12).
