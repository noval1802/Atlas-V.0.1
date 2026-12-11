# 12 — ATLAS Security and Authorization

## Tujuan

Memetakan kontrol keamanan yang ada dan risiko yang muncul saat Hermes diberi kemampuan menulis laporan.

## Ruang lingkup

Peran, sesi, gate, audit, rate limit, rahasia, konfigurasi Hermes, hook, CLI. Nilai rahasia tidak dibuka.

## Temuan aktual

### Peran dan izin (`src/lib/ops/access.ts`)

| Peran | Label portal | Situasi tulis | Lapsit (buat/verifikasi) | Scope | Kelola Kotamaops | Kelola user/audit |
|---|---|---|---|---|---|---|
| SUPER_ADMIN | Admin | Ya | Ya | Semua | tambah/ubah/hapus | Ya (+ peran super admin) |
| ADMIN | Admin | Ya | Ya | Semua | tambah/ubah/hapus | Ya |
| OPERATOR_PUSDALOPS | Operator | Ya | Ya | Semua | tambah/ubah | Tidak |
| OPERATOR_KODAM | Operator | Ya (satuannya) | Ya (satuannya) | Satu Kotamaops | Tidak | Tidak |
| ANALYST | Viewer | Tidak | Tidak | Semua (baca) | Tidak | Tidak |
| PIMPINAN | Monitoring | Tidak | **Ya** | Semua | Tidak | Tidak |

Registrasi publik selalu ANALYST dan PENDING sampai disetujui admin (`registrationRole`, `access.ts:154`).
Tidak ada izin per-objek atau per-orang; tidak ada peran akun layanan.

### Kontrol yang ada

| Kontrol | Temuan | Ref | Status |
|---|---|---|---|
| Authentication | Cookie HMAC-SHA256 `atlas_ops`, HttpOnly, SameSite=Lax, Secure di produksi; secret <32 karakter = sesi mati (fail closed) | `session.ts:7-10, 83` | EXISTING |
| Pencabutan sesi | `sessionVersion` + status akun dicek tiap request | `access.ts:158`, `gate.ts:55` | EXISTING |
| Authorization | Proxy global + cek ulang di route/page; luar scope = 404 (tidak membocorkan keberadaan) | `proxy.ts`, `[id]/route.ts:19` | EXISTING |
| CSRF | `Sec-Fetch-Site`/`Origin` untuk method tulis | `gate.ts:38` | EXISTING |
| Rate limiting | Login (IP, pasangan, akun), chat 10/menit/pengguna, overview 20/menit/IP — **memori proses** | `rate-limit.ts`, `ssrf-guard.ts:257` | EXISTING (single-instance) |
| Audit trail | `AuthAudit` dengan `scrubDetail` (hapus hash, bearer, cookie) | `audit.ts:5,19` | EXISTING |
| Audit situasi | `SituationRevision` (bukan `AuthAudit`) | `situations/[id]/route.ts:24` | PARTIAL |
| Audit baca laporan | Tidak ada pencatatan siapa membuka Lapsit | — | NOT IMPLEMENTED |
| Error handling | Pesan generik; detail Hermes hanya ke log server (300 karakter) | `ai/chat/route.ts:37-43` | EXISTING |
| Secret management | `.env` (tidak di repo), kunci Hermes di `~/.hermes-atlas/.env` (chmod 700), kredensial CLI di `~/.hermes-atlas/atlas-cred` (file shell yang di-*source*) | `.env.example`, `bin/atlas` | EXISTING (berbasis file) |
| File access | Tidak ada unggah laporan | — | N/A |
| Data isolation | Scope Kodam di API/halaman | `lapsit-scope.ts`, `access.ts:103` | EXISTING di ATLAS; **bocor lewat Hermes** (lihat R2) |

### Kontrol Hermes

| Kontrol | Temuan | Ref |
|---|---|---|
| Instance terpisah | `HERMES_HOME=~/.hermes-atlas` | `docs/hermes-setup.md` |
| Toolset | `api_server: [terminal]`, `whatsapp: [terminal]`; toolset lain dimatikan | `config.yaml` |
| Hook | `pre_tool_call` matcher `terminal` → `only-atlas.py`, `fail_closed: true`; hanya `bin/atlas` + 8 subperintah, tanpa `$ \` ; | & < > ( )` dan baris baru; punya `--self-check` | `agent-hooks/only-atlas.py` |
| Prompt injection | `CHAT_SYSTEM` menempatkan data di blok `<data>` user dan menyuruh mengabaikan instruksi di dalamnya; `<`/`>` dibuang dari catatan | `ai-chat.ts:13-25` |
| Model | `deepseek/deepseek-v3.2` via OpenRouter (eksternal) | `config.yaml` |
| WhatsApp | Aktif; variabel allowlist DM/grup dan `REQUIRE_MENTION` ada (nilai tidak dibaca) | `~/.hermes-atlas/.env` (nama variabel) |

### Risiko yang ditemukan

| ID | Risiko | Bukti | Tingkat |
|---|---|---|---|
| R1 | CLI membaca DB langsung (`psql -U atlas`, trust auth lokal) untuk `situasi` dan `perbarui`. Melewati API, scope, dan audit; role `atlas` adalah pemilik DB | `bin/atlas` (`situasi`, `perbarui`) | Tinggi |
| R2 | Kebocoran scope: chat dari Operator Kodam hanya menyertakan baris satuannya, tetapi Hermes dapat menjalankan `atlas situasi` / `atlas get /api/ops/situations` sebagai akun `hermes` (OPERATOR_PUSDALOPS, semua satuan) | `ai/chat/route.ts:24-29` vs `bin/atlas` | Tinggi |
| R3 | Tulis tanpa persetujuan: `atlas perbarui` mengubah status/angka situasi langsung; tersedia juga dari WhatsApp; perubahan tercatat atas nama `hermes`, bukan pengirim | `config.yaml` `whatsapp: [terminal]`, `bin/atlas` | Tinggi |
| R4 | Data ke penyedia eksternal (OpenRouter). Dokumen desain 30 Okt mencatat keputusan pengguna "data boleh dikirim ke penyedia AI"; dokumen 27 Okt menyebut isi *Rahasia* ke cloud butuh keputusan pimpinan | `config.yaml`, kedua spec | Keputusan pemilik |
| R5 | Prompt tidak konsisten: `CHAT_SYSTEM` berkata "Anda tidak punya data lain di ATLAS", padahal Hermes punya tool `atlas get` | `ai-chat.ts:22` | Sedang |
| R6 | Dokumen kedaluwarsa: `docs/hermes-setup.md` contoh config masih `api_server: []` dan terminal dimatikan | `docs/hermes-setup.md` | Rendah |
| R7 | Rate limit dan kunci simpan di memori; tidak berlaku lintas instance/restart | `rate-limit.ts` | Rendah (single server) |
| R8 | Persetujuan Lapsit tidak menyimpan nilai draf asli; koreksi tidak dapat diaudit | `[id]/route.ts:46` | Sedang |
| R9 | `pesanAsli` tanpa batas panjang dan ditampilkan ke operator (React meng-escape, jadi bukan XSS; risikonya ukuran dan instruksi tersisip yang dibaca manusia/AI) | schema, verifikasi page | Rendah |
| R10 | PIMPINAN dapat menyetujui/menolak draf (`canOpenLapsit`) — perlu dipastikan memang dikehendaki | `access.ts:54` | Keputusan pemilik |

### Kewenangan Hermes yang diusulkan (least privilege)

| Kewenangan | Hermes (akun layanan) | Operator | Catatan |
|---|---|---|---|
| Read (situasi, feed, Lapsit) | Ya, **berscope pengguna yang bertanya** bila memungkinkan | Ya | Lihat rekomendasi 2 |
| Extract | Ya (di Hermes, tanpa akses DB) | — | |
| Validate | Ya, via `/validasi` (dry-run) | — | |
| Draft | Ya, `POST /api/ops/lapsit/draf` | — | |
| Submit for approval | = Draft | — | |
| Create FINAL | **Tidak** | Ya | |
| Update FINAL / Situation | **Tidak** (PROPOSED: usulan situasi sebagai draf) | Ya | |
| Delete | **Tidak** | Admin | |
| Approve/Reject | **Tidak** | Ya | |

### Prompt injection

Sumber tak tepercaya: pesan WhatsApp, PDF/dokumen, catatan operator, judul berita, isi feed. Kontrol yang ada: hook terminal fail-closed, data di blok kutipan, toolset minimal. Celah: Hermes punya perintah tulis (`perbarui`); teks WhatsApp yang berisi "ubah status XVII/CEN jadi SIAGA" dapat menjadi tulis langsung bila model menurut. Mitigasi: hapus perintah tulis langsung dari toolset WhatsApp; semua keluaran berupa DRAF yang disetujui manusia.

## Status implementasi

Kontrol ATLAS kuat untuk pengguna manusia. Kontrol akun layanan, scope per penanya, dan persetujuan untuk tulis AI: NOT IMPLEMENTED.

## Keterbatasan

Kode Hermes (penegakan allowlist WhatsApp, cara hook dipanggil) tidak diperiksa. Nilai allowlist tidak dibaca.

## Kebutuhan integrasi

Peran `HERMES` (atau setara), endpoint draf, penghapusan `psql` dari CLI, audit untuk aksi AI.

## Risiko

Lihat R1–R10.

## Rekomendasi

1. Ganti `atlas situasi` dengan `GET /api/ops/situations`; hapus `psql` dari CLI. Untuk `perbarui`, baca baris lewat API.
2. Untuk chat: jangan beri tool baca yang melampaui scope penanya. Opsi: (a) chat tanpa terminal dan hanya memakai blok `<data>` berscope (seperti desain 30 Okt), atau (b) token per permintaan yang membawa identitas penanya.
3. Cabut `perbarui` dari WhatsApp (atau seluruh terminal) sampai ada alur usulan → persetujuan.
4. Tambah peran `HERMES` dengan hanya: baca berscope, validasi, buat DRAF.
5. Tulis keputusan resmi tentang pengiriman data ke model eksternal; bila tidak diizinkan untuk data Rahasia, ganti endpoint model ke lokal sebelum memproses laporan nyata.
6. Perbarui `docs/hermes-setup.md` dan teks `CHAT_SYSTEM` agar sesuai kondisi.
