# ATLAS Phase 2 — Implementation Impact

Tanggal: 2026-12-09. PLAN ONLY.

Kelas: **NO CHANGE**, **CONFIG** (konfigurasi atau data), **ADDITIVE**, **REFACTOR**, **BREAKING**.

## 1. Dampak per butir

| ID | Komponen yang diubah | Di repo? | Kelas | Dampak ke pengguna | Dampak ke Hermes | Restart dibutuhkan |
|---|---|---|---|---|---|---|
| SR-01 | `~/.hermes-atlas/bin/atlas` | Tidak | REFACTOR | Tidak ada | `situasi` lewat API; gagal bila ATLAS mati | Tidak |
| SR-02 (A) | `config.yaml` (`api_server: []`); `ai-chat.ts`, `ai/chat/route.ts` (+ blok feed publik) | Sebagian | CONFIG + ADDITIVE | Chat tidak lagi menjalankan tool; jawaban feed dari data yang disisipkan | Chat tanpa terminal | Gateway Hermes; Next (dev reload) |
| SR-03 | `~/.hermes-atlas/.env` (allowlist) | Tidak | CONFIG | Nomor di luar daftar tidak dilayani | — | Gateway |
| SR-04 cepat | Baris `User` `hermes` → ANALYST | DB (data) | CONFIG | Tidak ada | `perbarui` 403 | Tidak |
| SR-04 rapi | `bin/atlas`, `only-atlas.py` | Tidak | REFACTOR | Update situasi via WA/chat hilang | `perbarui` tidak ada | Tidak (hook dibaca per panggilan; diverifikasi saat uji) |
| SR-05 sementara | = SR-04 cepat | DB | CONFIG | — | `get /api/ops/kotamaops` 403 | Tidak |
| SR-05 target | `schema.prisma` (enum), migration, `access.ts`, UI `/pengguna`, tes | Ya | ADDITIVE | Peran baru tampil di manajemen pengguna | Akun layanan khusus | Next + migrate |
| SR-06 | `bin/atlas` (jq `env -i`); cara start gateway | Tidak | REFACTOR + CONFIG | Tidak ada | Filter `env` tidak berguna | Gateway (start bersih) |
| SR-07 | `only-atlas.py` | Tidak | REFACTOR | Tidak ada | Subperintah berkurang | Tidak |
| SR-08 | `situations/[id]/route.ts`, `ai/chat/route.ts`, tes | Ya | ADDITIVE | Halaman audit admin lebih ramai | — | Next |
| SR-09 | `config.yaml` (`model`), teks panel chat | Sebagian | CONFIG (+ teks) | Pemberitahuan pengiriman data; kualitas/kecepatan bisa berubah bila model lokal | Model berganti | Gateway |
| SR-10 | `pg_hba.conf` lokal, kata sandi role, `DATABASE_URL` lokal | Tidak | CONFIG | Tidak ada (lokal) | — | Postgres lokal reload; Next |
| SR-11 | `docs/hermes-setup.md`, `CHAT_SYSTEM`, `workspace/AGENTS.md` | Sebagian | CONFIG/dokumen | Tidak ada | Instruksi lebih akurat | Tidak / gateway |
| SR-12 | Git | Ya | NO CHANGE (perilaku) | Tidak ada | — | Tidak |

Tidak ada butir yang **BREAKING** terhadap API atau data. Perubahan perilaku yang **dirasakan** pengguna:
1. Hermes (chat/WhatsApp) tidak lagi bisa memperbarui situasi (SR-04).
2. Chat tidak lagi bisa menjalankan tool (SR-02 opsi A).
3. Nomor WhatsApp di luar allowlist tidak dilayani (SR-03).

## 2. Dampak per area

| Area | Dampak |
|---|---|
| Database | Hanya baris `User.role` (sementara); enum baru (target, additive); tidak ada perubahan kolom lama |
| Backend | Audit tambahan, blok feed publik di chat, peran baru: additive |
| Frontend | Label peran baru di `/pengguna`; pemberitahuan data di panel chat |
| API | Kontrak tidak berubah; respons 403 baru hanya untuk akun AI |
| Authentication | Tidak berubah. Rotasi kata sandi akun `hermes` |
| Authorization | Lebih ketat untuk akun AI saja |
| Audit | Lebih banyak baris |
| Performance | Audit per simpan situasi (satu INSERT); blok feed chat menambah token prompt |
| Hermes | Toolset dan subperintah berkurang; environment bersih |
| Security hook | Lebih ketat; `fail_closed` tetap |
| ATLAS CLI | Tanpa psql; jq dengan env kosong |
| Deployment | Gateway perlu dijalankan sebagai layanan berenv bersih; Docker tidak berubah |
| Dokumentasi/memori | `docs/hermes-setup.md`; catatan memori lokal tentang `trust` auth perlu diperbarui setelah SR-10 |

## 3. Ketergantungan

- SR-10 setelah SR-01 (CLI bergantung pada `trust`).
- SR-07 (hapus `perbarui`) setelah keputusan SR-04.
- SR-02 opsi A sebaiknya bersama SR-11 (teks prompt).
- SR-05 target setelah SR-12 (commit Lapsit) agar perubahan `access.ts` tidak bercampur.

## 4. Estimasi luas perubahan (indikatif)

| Butir | Berkas | Baris kode (perkiraan) |
|---|---|---|
| SR-01 + SR-06 + SR-07 | 2 (di luar repo) | ±30 |
| SR-02 opsi A | 2 + tes | ±60 |
| SR-05 target | 4–6 + migration + tes | ±80 |
| SR-08 | 2 + tes | ±30 |

Perkiraan, bukan komitmen.

## 5. Risiko implementasi

| Risiko | Mitigasi |
|---|---|
| Hermes memberi jawaban "gagal" lebih sering setelah izin dipersempit | Perbarui AGENTS.md: jelaskan keterbatasan dengan jujur |
| Operator kehilangan update situasi via WhatsApp | Umumkan sebelum perubahan; jalur `/operator` tetap |
| Perubahan config Hermes tertimpa saat upgrade Hermes | Uji ST-05, ST-18 setelah setiap upgrade |
| Rotasi kredensial `hermes` lupa diperbarui di `atlas-cred` | Langkah rollback dan checklist |
