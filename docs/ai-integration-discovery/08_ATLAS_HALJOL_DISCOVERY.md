# 08 — ATLAS Hal Menonjol (Haljol) Discovery

## Tujuan

Memeriksa apakah ATLAS memiliki fitur Haljol dan bagaimana AI dapat membantu tanpa membuat kriteria sendiri.

## Ruang lingkup

Seluruh `src/`, `prisma/`, `docs/`, dan konfigurasi/skill Hermes.

## Temuan aktual

Pencarian `haljol`, `menonjol`, `hal menonjol`:

- `src/`, `prisma/`: **tidak ada hasil** (tidak ada kode).
- `docs/superpowers/specs/2026-10-27-agent-lapsit-design.md` (konsep, *belum disetujui untuk dibangun*): menyebut bahwa laporan WhatsApp Kodam memuat bagian **"Haljol (hal menonjol)" di bagian atas, sering berisi "Nihil"** (bagian 4.1), dan bahwa lapsit harian untuk Panglima TNI memuat Lampiran 2 **"Kejadian Menonjol"** (DN: operasi TNI, bencana alam, maritim, udara, lain-lain; LN: Sops/PMPP) (bagian 5). Catatan penting di sana: "Nihil" adalah informasi, bukan data kosong.
- `~/.hermes-atlas/skills/atlas/executive-integrated-report/SKILL.md`: memakai istilah "fakta menonjol" sebagai kolom tabel rekap, tanpa kriteria.

Tidak ada satu pun sumber yang memuat **kriteria** penetapan Haljol. Yang terdokumentasi hanya bahwa Haljol adalah bagian dari format laporan yang diisi oleh satuan pelapor sendiri.

| Aspek | Status | Catatan |
|---|---|---|
| Definisi Haljol di aplikasi | NOT IMPLEMENTED | — |
| Tabel/field | NOT IMPLEMENTED | `Lapsit` tidak punya penanda menonjol |
| Kategori | NOT IMPLEMENTED | — |
| Kriteria resmi di kode | NOT IMPLEMENTED | — |
| Kriteria resmi di dokumentasi | NOT IMPLEMENTED | Tidak ditemukan di `docs/` |
| Rule/ambang | NOT IMPLEMENTED | — |
| Penandaan, status, riwayat | NOT IMPLEMENTED | — |
| Pihak berwenang | UNKNOWN | Tidak ada peran khusus |
| API | NOT IMPLEMENTED | — |
| Tampilan dashboard | NOT IMPLEMENTED | Dashboard tidak membaca Lapsit |

### Mekanisme serupa yang ada (bukan Haljol)

| Mekanisme | Fungsi | Penetapan | Ref |
|---|---|---|---|
| `Situation.status` KONDUSIF/WASPADA/SIAGA | Status per Kotamaops | Manual oleh operator (atau Hermes lewat `atlas perbarui`) | `schema.prisma:26`, `access.ts:208` |
| Skor risiko berita | Kata kunci → skor untuk feed berita | Heuristik kode | `src/app/api/news/route.ts` (`scoreRisk`) |
| Severity alert langsung | Urutan dari tingkat sumber asal | Dari sumber (BMKG dll.) | `src/lib/live-alerts.ts` |

Tidak satu pun dari ini merupakan kriteria Haljol resmi.

### Alur saat ini

Menurut dokumen konsep 27 Okt 2026: satuan (Kodam) menulis Haljol di laporannya sendiri; operator Pusdalops menyalin dan menyusun manual menjadi Lapsit harian (periode 09.00–09.00) untuk Panglima. Seluruh proses ini terjadi **di luar ATLAS**; tidak ada jejaknya di sistem.

Implikasi untuk AI: tugas pertama yang aman adalah **mengekstrak bagian Haljol sebagaimana ditulis satuan** (termasuk "Nihil") dengan rujukan ke pesan asal, bukan menilai sendiri apa yang menonjol.

## Peran AI yang diperbolehkan (PROPOSED)

AI **tidak** membuat kriteria, ambang, penilaian ancaman, atau peringkat. Setelah pejabat berwenang menetapkan kriteria tertulis:

1. Kriteria disimpan sebagai data berversi (mis. tabel `HaljolKriteria {kode, uraian, berlaku_sejak, ditetapkan_oleh}` atau file referensi skill yang di-review).
2. AI mengekstrak fakta dari Lapsit FINAL/DRAF.
3. AI mencocokkan fakta ke kriteria **dengan kutipan**: `{kriteria_kode, fakta, kutipan_sumber, lapsit_id}`.
4. Keluaran berstatus `USULAN`; penetapan oleh pengguna berwenang; penetapan dan perubahan tercatat di audit.
5. Bila tidak ada kriteria yang cocok atau kriteria belum ditetapkan, AI menyatakan demikian, tidak menebak.

Kontrak keluaran usulan (sintetis):

```json
{
  "lapsit_id": "clxSINTETIS01",
  "kriteria_versi": "BELUM-DITETAPKAN",
  "usulan": [],
  "catatan": "Kriteria Haljol resmi belum tersedia di ATLAS; tidak ada usulan yang dibuat."
}
```

## Status implementasi

NOT IMPLEMENTED seluruhnya.

## Keterbatasan

Kriteria resmi tidak tersedia di repository; dokumen ini tidak menetapkan satu pun.

## Kebutuhan integrasi

Keputusan pemilik sistem: definisi Haljol, kriteria tertulis, siapa yang menetapkan, dan di mana tampil.

## Risiko

AI yang "menilai menonjol" tanpa kriteria resmi menghasilkan penilaian yang tidak dapat dipertanggungjawabkan.

## Rekomendasi

Tunda fitur Haljol sampai kriteria resmi diserahkan. Sementara itu, bangun fondasi yang netral: draf Lapsit, ringkasan berbasis fakta, dan audit.
