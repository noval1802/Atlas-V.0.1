# 09 — ATLAS Summary Generation

## Tujuan

Memeriksa fitur ringkasan laporan dan mengusulkan kontrak keluaran ringkasan AI.

## Ruang lingkup

Lapsit, `/api/ai/overview`, chat AI, skill Hermes, dokumen desain di `docs/superpowers/specs/`.

## Temuan aktual

| Komponen | Apa yang dilakukan | Untuk laporan? | Ref | Status |
|---|---|---|---|---|
| Ringkasan Lapsit | — | — | — | NOT IMPLEMENTED |
| `/api/ai/overview` | Ringkasan alert langsung (gempa, cuaca, berita) dengan **heuristik**, tanpa model; komentar: "operational data stays on this server" | Tidak | `src/app/api/ai/overview/route.ts:1-12`, `src/lib/alert-digest.ts` | EXISTING (bukan laporan) |
| Chat AI | Tanya-jawab bebas atas data situasi Kotamaops; tidak disimpan | Tidak menyimpan ringkasan | `src/app/api/ai/chat/route.ts` | EXISTING |
| Skill `executive-integrated-report` | Spesifikasi 2 produk: Laporan Singkat + Laporan Induk Word, 10 fase (inventory → QC), ID `DOC-/FACT-/EVENT-`, status REPORTED/VERIFIED/UNVERIFIED/CONFLICTING/MISSING | Ya, dari dokumen | `~/.hermes-atlas/skills/atlas/executive-integrated-report/SKILL.md` | PARTIAL: hanya teks; `scripts/ templates/ tests/ references/` kosong; toolset `skills` dan `file` dimatikan di `config.yaml` sehingga tidak dapat dipanggil pada profil ATLAS |
| Struktur Lapsit harian (Panglima) | Surat pengantar + Lampiran 1 Situasi Operasi, 2 Kejadian Menonjol, 3 Kesimpulan, 4 Saran; periode 09.00–09.00 | Ya | `docs/superpowers/specs/2026-10-27-agent-lapsit-design.md` bagian 5 | NOT IMPLEMENTED (konsep) |

Aspek yang diminta (struktur, field sumber, template, batas panjang, format, mekanisme, lokasi simpan, API, hubungan sumber, persetujuan, pembaruan saat sumber berubah): **tidak ada** di kode untuk laporan.

### Kebutuhan ringkasan per jenis laporan yang ada

Hanya satu jenis (Lapsit kejadian). Ringkasan yang relevan:
1. Ringkasan satu Lapsit (satu paragraf: waktu+zona, satuan, tempat, jenis, kerugian per pihak, status verifikasi).
2. Rekap periode (09.00–09.00 WIB): jumlah per jenis kejadian dan per Kotamaops, dari Lapsit FINAL saja, dihitung oleh kode.
3. Bahan Lampiran 2 "Kejadian Menonjol" lapsit harian (setelah format resmi diserahkan).

## Kontrak keluaran ringkasan AI (PROPOSED)

Prinsip: angka dihitung kode, model hanya merangkai kalimat; setiap kalimat merujuk ID sumber; status verifikasi ikut.

```json
{
  "jenis": "RINGKASAN_PERIODE",
  "periode": { "mulai": "2026-12-08T09:00+07:00", "selesai": "2026-12-09T09:00+07:00" },
  "dibuat": "2026-12-09T09:05+07:00",
  "model": "<id model>", "versi_prompt": "ringkasan-v1",
  "statistik": {
    "sumber": "kode",
    "total_final": 3,
    "per_jenis": { "Bencana Alam": 2, "Laka Lalin Anggota TNI": 1 },
    "draf_belum_diverifikasi": 1
  },
  "kalimat": [
    {
      "teks": "Pada 08/12/2026 14.30 WITA terjadi banjir di Desa Sintetis, wilayah Kotamaops SINTETIS-1.",
      "sumber": ["lapsit:clxSINTETIS01"],
      "status": "FINAL"
    },
    {
      "teks": "Satu laporan dari pesan WhatsApp masih berstatus draf dan belum diverifikasi operator.",
      "sumber": ["lapsit:clxSINTETIS02"],
      "status": "DRAF"
    }
  ],
  "tidak_tersedia": ["Data korban untuk lapsit:clxSINTETIS01 tidak dilaporkan."],
  "status": "DRAF"
}
```

Validasi deterministik sebelum disimpan/ditampilkan:
- Setiap angka di `kalimat[].teks` harus muncul di sumber yang dirujuk atau di `statistik` (pencocokan kode).
- Setiap `sumber` harus ID yang ada dan berada dalam scope pengguna.
- Kalimat dari Lapsit DRAF wajib ditandai belum diverifikasi.

Penyimpanan (PROPOSED): tabel `AiProduct` (dokumen 02) berstatus DRAF → disetujui pengguna berwenang. Bila Lapsit sumber berubah status (mis. DITOLAK) setelah ringkasan dibuat, ringkasan ditandai `kedaluwarsa` (bandingkan `createdAt` ringkasan dengan `verifiedAt` sumber).

## Status implementasi

NOT IMPLEMENTED untuk laporan. Skill Hermes hanya spesifikasi.

## Keterbatasan

Format resmi lapsit harian dan template belum tersedia (dokumen konsep menyebut perlu salinan template yang disamarkan).

## Kebutuhan integrasi

Endpoint baca Lapsit berscope (belum ada GET), endpoint simpan produk AI, halaman tinjau.

## Risiko

Model mengarang angka; ringkasan dari draf dibaca sebagai fakta; ringkasan basi setelah sumber berubah.

## Rekomendasi

Mulai dari rekap statistik deterministik (tanpa model), lalu tambahkan kalimat model dengan rujukan dan validator angka.
