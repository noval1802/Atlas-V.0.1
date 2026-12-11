# ATLAS — WhatsApp Attachment Capability (Hermes Gateway)

Tanggal: 2026-12-09. READ-ONLY. Sumber: kode Hermes `ae2a81ccc0`. Tidak ada uji langsung lewat WhatsApp.

## Tujuan

Menjelaskan apa yang terjadi pada lampiran PDF yang dikirim ke nomor WhatsApp yang ditautkan ke Hermes ATLAS.

## 1. Penerimaan PDF

| Langkah | Kode | Status |
|---|---|---|
| Bridge Node (Baileys) menerima pesan `documentMessage` | `scripts/whatsapp-bridge/bridge_helpers.js:483-491` | EXISTING |
| Unduh isi lewat `downloadMediaMessage(..., 'buffer')` | `bridge.js:814` | EXISTING |
| Batas ukuran di bridge | Tidak ditemukan batas pada unduhan bridge. Batas umum gateway `DEFAULT_INBOUND_MEDIA_MAX_BYTES = 128 MiB` (`gateway/platforms/base.py:509`), tetapi penerapannya pada jalur WhatsApp tidak ditelusuri | UNKNOWN |
| Gagal unduh: dicatat, dan agen diberi catatan "could not be downloaded", tidak hilang diam-diam | `bridge_helpers.js:430-451` | EXISTING |
| Akses yang diizinkan | Allowlist DM/grup (`allowlist.js`; `.env` Hermes memuat nama variabel `WHATSAPP_ALLOWED_USERS`, `WHATSAPP_GROUP_POLICY`, `WHATSAPP_GROUP_ALLOWED_USERS`, `WHATSAPP_REQUIRE_MENTION`; nilai tidak dibaca) | EXISTING; isi UNKNOWN |
| Status koneksi saat ini | Log: 56× connected, 44× disconnected sepanjang riwayat | EXISTING (pernah aktif) |

## 2. Penyimpanan sementara

| Aspek | Temuan | Ref |
|---|---|---|
| Direktori | `HERMES_DOCUMENT_CACHE_DIR`, diset adapter ke cache profil, yaitu `~/.hermes-atlas/cache/documents` | `plugins/platforms/whatsapp/adapter.py:854-856` |
| Nama berkas | `doc_<12 hex acak>_<nama asli disanitasi [a-zA-Z0-9._-]>`; ekstensi dari mime (`application/pdf` → `.pdf`) | `bridge_helpers.js:274-300` |
| Izin | Direktori dibuat `0700` (`_secure_media_cache_dir`); terverifikasi `700 wizard` | `gateway/platforms/base.py:574`; `stat` |
| Path traversal | Adapter hanya menerima path absolut di dalam direktori cache | `adapter.py:1416-1421` (`_is_allowed_bridge_path`) |
| Enkripsi saat diam | Tidak ada; berkas disimpan polos | — |
| Retensi | `cleanup_document_cache` menghapus berkas lebih tua dari 24 jam (`MEDIA_CACHE_MAX_AGE_HOURS = 24`, `agent/provider_media.py:25`) lewat housekeeping (`gateway/run_housekeeping_disk.py:23-33`). `native-inputs` disapu terpisah (`gateway/session_ingress_media.py:502`) | EXISTING |
| Kondisi aktual | `cache/documents/native-inputs/<sha256>/…` berisi 104 berkas dari 2026-11-23, belum terhapus | TERVERIFIKASI (hitungan saja) |

## 3. Metadata

| Field | Diteruskan bridge ke Hermes? | Ref |
|---|---|---|
| `messageId`, `chatId`, `isGroup`, `chatName` | Ya | `bridge_helpers.js:565-570` |
| `senderId`, `senderName` (pushName) | Ya | idem |
| `timestamp` (`messageTimestamp`) | Ya | `:594` |
| `mime` (`mimetype`) | Ya | `:489` |
| `fileName` | Ya | `:490` |
| `body` = caption | Ya | `:485` |
| Pesan yang dikutip (`quoted*`) | Ya | `:578-588` |
| `fileSha256`, `fileEncSha256` | **Tidak** (ada di proto `IDocumentMessage`) | `WAProto/index.d.ts` |
| `fileLength` | **Tidak** (ada di proto) | idem |
| `pageCount` | **Tidak** (ada di proto) | idem |
| `title` | **Tidak** (ada di proto) | idem |

Konsekuensi: checksum dan jumlah halaman harus dihitung ulang dari berkas, atau bridge diubah. Bridge milik Hermes; mengubahnya berarti mengubah kode pihak ketiga.

## 4. Apa yang sampai ke model

| Jenis berkas | Perlakuan | Ref | Status di profil ATLAS |
|---|---|---|---|
| Teks (`.txt`, `.md`, `.csv`, `.json`, … ≤100 KB) | Isi **disisipkan** ke prompt | `adapter.py:613-614, 1425-1446` | EXISTING: isi langsung ke model |
| PDF / DOCX / biner | Isi **tidak** disisipkan. Prompt berisi: nama berkas + path + instruksi agar agen mengekstrak sendiri "dengan terminal tool atau skill ocr-and-documents" | `gateway/run.py:2513-2518` | Agen **tidak dapat** mengekstrak: terminal dikunci hook ke `bin/atlas`, `file` dan `skills` mati, skill OCR tidak terpasang, tidak ada pustaka PDF di interpreter Hermes |
| *Native admission* | Gateway punya penyimpanan `native-inputs` berbasis SHA-256 untuk meneruskan berkas apa adanya ke penyedia yang mendukung input berkas ("owner-only native admission") | `gateway/session_ingress_media.py:1-6, 101-112` | **UNKNOWN**: belum dipastikan apakah PDF WhatsApp diteruskan apa adanya ke OpenRouter pada konfigurasi ini |

Yang **pasti** terkirim ke model untuk PDF: nama berkas, caption, nama pengirim, dan path cache. Nama berkas dokumen dinas bisa sudah mengandung informasi sensitif (perihal, satuan).

## 5. Perilaku yang terlihat oleh grup

| Perilaku | Default/kode | Relevansi |
|---|---|---|
| Tanda baca (read receipt) | `send_read_receipts` default **false** | `adapter.py:678` |
| Status "mengetik" | `sendPresenceUpdate('composing')` saat membalas | `bridge.js:1166` |
| Membalas di grup | Ya, bila grup diizinkan dan (opsional) disebut | `allowlist.js`, `WHATSAPP_REQUIRE_MENTION` |

Desain 27 Okt bagian 7a melarang nomor dinas berinteraksi di grup dan melarang gateway Hermes ditautkan ke nomor itu. Gateway Hermes **bukan** penangkap hanya-baca.

## 6. Kesimpulan kemampuan

| Kemampuan | Status |
|---|---|
| Menerima dan menyimpan PDF | EXISTING (kode) |
| Metadata dasar | EXISTING |
| Checksum/ukuran/jumlah halaman dari WhatsApp | NOT IMPLEMENTED (tersedia di protokol) |
| Membaca isi PDF di profil ATLAS | NOT IMPLEMENTED (diblokir kebijakan; aman) |
| Pemeriksaan keterbacaan | NOT IMPLEMENTED |
| Penerimaan hanya-baca tanpa interaksi grup | NOT IMPLEMENTED |
| Jaminan PDF tidak dikirim ke model | **UNKNOWN** (jalur native admission) |

## 7. Rekomendasi (PROPOSED)

1. Jangan menjadikan WhatsApp Gateway Hermes jalur penerimaan dokumen ATLAS.
2. Sampai keputusan D2: pemilik memastikan allowlist dan memberi tahu pengguna agar tidak mengirim dokumen dinas ke nomor Hermes.
3. Telusuri dan uji jalur *native admission* dengan PDF sintetis di instance Hermes **uji** (bukan ATLAS) yang diarahkan ke endpoint model tiruan lokal. Tujuannya membuktikan apakah byte PDF dikirim ke penyedia.
4. Penerimaan dokumen dari grup memakai penangkap hanya-baca terpisah (desain 27 Okt) yang mengirim ke API ATLAS, bukan ke Hermes.
