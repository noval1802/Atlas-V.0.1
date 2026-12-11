# ATLAS — Document Intake Integration Discovery

Tanggal: 2026-12-09. Sifat: READ-ONLY DISCOVERY. Tidak ada kode, konfigurasi, hook, atau data yang diubah.
Basis: kode Hermes di `/home/wizard/hermes` (commit `ae2a81ccc0`, 16 Nov 2026), instance `~/.hermes-atlas`, repository ATLAS, dan uji PDF **sintetis** di scratchpad sesi. Tidak ada pesan WhatsApp yang dikirim, dan tidak ada dokumen yang dikirim ke model.

Dokumen terkait:
- `ATLAS_WHATSAPP_ATTACHMENT_CAPABILITY.md`
- `ATLAS_DOCUMENT_STORAGE_SECURITY.md`
- `ATLAS_DOCUMENT_REVIEW_WORKFLOW.md`
- `ATLAS_DOCUMENT_INTAKE_TEST_PLAN.md`
- Fase sebelumnya: `../12_…`, `../phase-2-security/SECURITY_REMEDIATION_PLAN.md`

## Legenda

EXISTING · PARTIAL · NOT IMPLEMENTED · UNKNOWN · PROPOSED

## Ringkasan jawaban 12 pertanyaan

| # | Pertanyaan | Status | Inti temuan | Rinci |
|---|---|---|---|---|
| 1 | WhatsApp Gateway menerima PDF? | **EXISTING (kode)** / UNKNOWN (live) | Bridge Baileys mengunduh `documentMessage` dan menyimpannya sebagai berkas. Belum diuji langsung | WHATSAPP §1 |
| 2 | Penyimpanan sementara | EXISTING | `~/.hermes-atlas/cache/documents/doc_<12hex>_<nama>.pdf`, direktori `0700` | WHATSAPP §2 |
| 3 | Metadata lampiran | PARTIAL | Diteruskan: id pesan, chat, pengirim, waktu, mime, nama berkas, caption. **Tidak** diteruskan: `fileSha256`, `fileLength`, `pageCount`, `title` (tersedia di protokol) | WHATSAPP §3 |
| 4 | Pembacaan PDF dan keterbacaan halaman | **NOT IMPLEMENTED** di profil ATLAS | Hermes tidak menyisipkan isi PDF; agen diminta mengekstrak sendiri dengan terminal atau skill OCR. Terminal ATLAS dikunci hook ke `bin/atlas`, toolset `file`/`skills` mati, skill OCR tidak terpasang, tidak ada pustaka PDF di Python Hermes maupun npm ATLAS. Hanya Ghostscript 10.07.1 yang tersedia di server | WHATSAPP §4 |
| 5 | Deteksi rusak/terenkripsi/kosong/tidak lengkap | NOT IMPLEMENTED; **dapat dibuat** dengan Ghostscript | Uji sintetis: semua kasus dapat dibedakan dari pesan Ghostscript. Kode keluar **selalu 0**, jadi tidak bisa diandalkan | STORAGE §5, TEST_PLAN |
| 6 | Duplikasi checksum | PARTIAL (Hermes) / NOT IMPLEMENTED (ATLAS) | Hermes menyimpan *native inputs* per SHA-256 untuk keperluannya sendiri. ATLAS tidak punya checksum dokumen. SHA-256 sintetis terbukti mendeteksi salinan berganti nama | STORAGE §6 |
| 7 | Halaman Document Inbox | NOT IMPLEMENTED / PROPOSED | Pola halaman verifikasi Lapsit (form + panel "Pesan asli") dapat dipakai ulang | REVIEW_WORKFLOW |
| 8 | Penyimpanan asli berkontrol akses | NOT IMPLEMENTED / PROPOSED | Pola yang ada: logo Kotamaops di `.cache/kotamaops-logo`, dibatasi ukuran dan sniff tipe, disajikan lewat route. Belum ada kontrol per dokumen | STORAGE §2 |
| 9 | Audit penerimaan/akses/arsip | NOT IMPLEMENTED | `AuthAudit` ada dan dapat dipakai, tetapi tidak ada aksi dokumen. Log Hermes mencatat path cache | STORAGE §7 |
| 10 | Retensi/penghapusan | PARTIAL (Hermes) / NOT IMPLEMENTED (ATLAS) | Hermes: cache dokumen dibersihkan setelah 24 jam, tetapi berkas di `native-inputs` dari 2026-11-23 **masih ada** (16 hari). ATLAS: tidak ada kebijakan | STORAGE §8 |
| 11 | Risiko ke model eksternal | **TINGGI** | Model `deepseek-v3.2` via OpenRouter. Ada bukti dokumen operasional pernah diproses lewat WhatsApp (lihat Temuan kritis) | STORAGE §9 |
| 12 | Dampak ke Hermes, WhatsApp, aplikasi | Lihat tabel dampak | Jalur aman tidak memerlukan terminal tambahan bagi Hermes | §Dampak |

## Temuan kritis (TERVERIFIKASI)

1. **Dokumen operasional pernah diproses lewat WhatsApp.**
   - Bukti: ada skill `~/.hermes-atlas/skills/productivity/process-operational-document/SKILL.md` yang dibuat otomatis oleh Hermes (`author: Hermes`). Teksnya menyebut skill ini berasal dari percakapan operator dengan ATLAS pada 21–22 November 2026 tentang PDF rencana operasional/pengamanan yang diterima via WhatsApp.
   - Isi dokumen tidak dibuka pada discovery ini.
   - Implikasi: substansi dokumen operasional kemungkinan besar sudah melewati model eksternal pada saat itu. Ini **ASUMSI kuat**; log percakapan tidak dibuka.
   - Skill itu juga menginstruksikan akses baca-tulis ke cache dokumen. Instruksi tersebut bertentangan dengan kebijakan saat ini.
2. **Sisa berkas dokumen di cache Hermes tidak terhapus.**
   - `~/.hermes-atlas/cache/documents/native-inputs/<sha256>/extract_claude/` berisi 104 berkas hasil ekstraksi sebuah dokumen PPTX bertanggal 2026-11-23.
   - Berkas ini melewati batas 24 jam pembersihan cache.
   - Nama dan isi berkas tidak dibuka; yang dihitung hanya ekstensi dan tanggal.
3. **Status saat ini: PDF yang dikirim lewat WhatsApp akan tersimpan di cache tetapi tidak dapat dibaca agen.** Terminal dikunci hook, `file` mati, dan OCR tidak ada. Berkas PDF tetap tertinggal di disk dan nama berkasnya masuk ke prompt model.

## Arsitektur yang diusulkan (PROPOSED)

```mermaid
flowchart LR
  WA[WhatsApp / unggah operator] --> CAP[Penerima dokumen<br/>hanya-baca, terpisah dari Hermes]
  OP[Operator unggah di ATLAS] --> API
  CAP --> API[POST /api/ops/dokumen<br/>sesi/akun layanan, batas ukuran]
  API --> CHK[Pemeriksaan deterministik di server<br/>magic, ukuran, SHA-256, enkripsi,<br/>halaman, teks per halaman]
  CHK --> ST[(Penyimpanan dokumen<br/>direktori privat + tabel Dokumen)]
  ST --> INBOX[/dokumen: Document Inbox<br/>operator memeriksa/]
  INBOX -->|disetujui untuk diproses| EXT[Ekstraksi teks lokal]
  EXT -->|hanya bila keputusan K5 mengizinkan kelas data ini| H[Hermes: usulan draf]
  H --> DRAF[(Lapsit DRAF)]
  INBOX --> ARS[Arsip / hapus sesuai retensi]
```

Prinsip:
- Dokumen masuk ke ATLAS lebih dulu, bukan ke model.
- Pemeriksaan teknis dikerjakan kode di server, bukan model.
- Pengiriman isi ke model adalah langkah terpisah, butuh persetujuan, dan dibatasi kelas data.

## Dampak

| Komponen | Dampak usulan | Kelas |
|---|---|---|
| Hermes config | Tidak ada toolset baru. Disarankan: WhatsApp gateway tidak menerima dokumen untuk ATLAS, atau berhenti memakai jalur WhatsApp Hermes untuk dokumen | CONFIG |
| Security hook | Tidak berubah. Pembacaan PDF **tidak** dilakukan lewat terminal Hermes | NO CHANGE |
| WhatsApp Gateway | Bila dipertahankan untuk tanya-jawab: allowlist, tanpa dokumen. Penerimaan dokumen lewat penangkap terpisah (desain 27 Okt) | CONFIG / ADDITIVE (layanan baru) |
| ATLAS DB | Tabel `Dokumen` (+ audit) | ADDITIVE |
| ATLAS API/UI | Endpoint unggah, inbox, unduh berkontrol | ADDITIVE |
| Server | Ghostscript sudah ada. OCR butuh dependensi baru (keputusan) | CONFIG / dependensi |
| Fitur existing | Tidak terdampak | NO CHANGE |

## Keputusan pemilik yang dibutuhkan

| ID | Keputusan |
|---|---|
| D1 | Apa yang dilakukan terhadap skill `process-operational-document` dan sisa cache `native-inputs` (tinjau, arsipkan, hapus)? Termasuk apakah kejadian 21–22 Nov perlu dilaporkan sebagai insiden pengiriman data |
| D2 | Apakah WhatsApp Gateway Hermes boleh tetap menerima dokumen, atau dokumen hanya masuk lewat ATLAS/penangkap terpisah |
| D3 | Kelas data dokumen yang boleh dikirim ke model eksternal (lanjutan K5) |
| D4 | Retensi dokumen asli, hasil ekstraksi, dan dokumen ditolak |
| D5 | Siapa yang boleh membuka/mengunduh dokumen asli (per peran atau per orang; desain 27 Okt: per orang) |
| D6 | OCR lokal (dependensi baru) untuk PDF hasil pindaian |
| D7 | Batas ukuran berkas dan jumlah halaman |

## Keterbatasan

- Perilaku WhatsApp hanya dibaca dari kode; tidak ada uji langsung karena akan mengirim data ke model eksternal.
- Jalur *native admission* Hermes (pengiriman berkas langsung ke penyedia yang mendukung input berkas) tidak ditelusuri tuntas; statusnya **UNKNOWN** untuk konfigurasi ATLAS.
- Isi skill otomatis dan isi cache tidak dibuka, demi kerahasiaan.
