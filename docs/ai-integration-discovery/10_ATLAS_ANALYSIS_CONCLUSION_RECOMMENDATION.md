# 10 — ATLAS Analysis, Conclusion and Recommendation

## Tujuan

Mengidentifikasi fitur analisis, kesimpulan, saran, dan rekomendasi yang ada, serta tempat menyimpan hasil AI sebagai draf.

## Ruang lingkup

Kode ATLAS, skill Hermes, dokumen desain.

## Temuan aktual

| Fitur | Temuan | Ref | Status |
|---|---|---|---|
| Field analisis/kesimpulan/rekomendasi di DB | Tidak ada | `prisma/schema.prisma` | NOT IMPLEMENTED |
| Perhitungan statistik laporan | Tidak ada untuk Lapsit. Dashboard menghitung dari feed (gempa, gunung, dll.), bukan Lapsit | `src/app/(id)/dashboard/stats.ts` | NOT IMPLEMENTED (untuk laporan) |
| Analisis heuristik alert | "Threads, seismic, coverage" dari feed langsung | `src/lib/alert-digest.ts` | EXISTING (bukan laporan) |
| Region dossier | Ringkasan wilayah dari sumber publik | `src/app/api/region-dossier/route.ts` | EXISTING (bukan laporan) |
| Template Kesimpulan & Saran | Lapsit harian: "Kesimpulan: ringkasan butir 2 (mis. rekap gunung per level beserta Kodam)", "Saran: rekomendasi per kejadian". Ditegaskan: **Kesimpulan dan Saran tidak diputuskan agent; agent hanya mengusulkan** | `docs/superpowers/specs/2026-10-27-agent-lapsit-design.md` bagian 2 & 5 | Konsep |
| Skill Hermes | Fase 8 Analysis, tabel "Analisis dan Potensi Perkembangan", label ANALYSIS / RECOMMENDATION | `SKILL.md` | PARTIAL (spesifikasi, tidak dapat dijalankan) |

Field input/output, template, business logic, penyimpanan, hubungan sumber, verifikasi: **tidak ada** di kode.

### Fokus analisis AI yang diperbolehkan

| Fokus | Deterministik (kode) | Model AI |
|---|---|---|
| Kelengkapan informasi | Field wajib/opsional kosong; satuan yang belum melapor (butuh daftar satuan pelapor) | Menjelaskan apa yang kurang |
| Konsistensi data | Waktu kejadian vs pembuatan; jumlah vs satuan; `deployed ≤ personnel` | — |
| Perbedaan antarsumber | Kandidat laporan untuk kejadian sama (dokumen 07) | Menyebut perbedaan dengan kutipan |
| Kronologi terdokumentasi | Urutkan `waktuKejadian` dengan zona asli | Merangkai kalimat |
| Statistik administratif | Hitung per jenis/satuan/periode | — |
| Perubahan status yang dilaporkan | `SituationRevision` (status sebelum/sesudah) | Menarasikan |
| Kendala administratif, kebutuhan klarifikasi, tindak lanjut | — | Usulan, berlabel RECOMMENDATION |

### Pemisahan kelas informasi (wajib di setiap keluaran)

`FAKTA_FINAL` (Lapsit FINAL) · `BELUM_TERVERIFIKASI` (DRAF / pesan mentah) · `ANALISIS` · `KESIMPULAN` · `REKOMENDASI`. Label ini sejalan dengan SOUL.md bagian 5 dan skill fase 6.

### Tempat menyimpan draf hasil AI

Saat ini **tidak ada** field yang cocok. `Situation.note` dan `Lapsit.sasaran/ketPelaku` bukan tempat analisis dan tidak boleh dipakai untuk itu.
PROPOSED: tabel `AiProduct { id, jenis (RINGKASAN|ANALISIS|KESIMPULAN|SARAN|HALJOL_USULAN), periodeMulai, periodeSelesai, isi Json, sumberIds String[], status (DRAF|DISETUJUI|DITOLAK), model, versiPrompt, dibuatOleh, verifierId, verifiedAt, createdAt }` + audit `ai_product_*`.

## Status implementasi

NOT IMPLEMENTED.

## Keterbatasan

Pejabat yang berwenang menyetujui Kesimpulan/Saran belum ditetapkan (dokumen konsep: alur paraf Dantim Siaga → Kabiddalops → Pabut/Paban Siaga → Padis Siaga, *dugaan, belum dikonfirmasi*).

## Kebutuhan integrasi

Daftar satuan pelapor (dokumen konsep: disimpan sebagai data, termasuk non-Kotamaops), tabel produk AI, peran/jabatan penyetuju.

## Risiko

Saran operasional yang tampak otoritatif padahal dibuat model; pencampuran fakta dan analisis.

## Rekomendasi

Batasi AI pada analisis administratif berbasis fakta tersimpan; setiap REKOMENDASI berstatus usulan dan butuh persetujuan; jangan mulai sebelum ringkasan berbasis rujukan (dokumen 09) berjalan.
