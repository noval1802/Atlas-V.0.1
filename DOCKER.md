# Deploy ATLAS dengan Docker

ATLAS dibangun sebagai Next.js `standalone` di atas `node:22-alpine`. Proses berjalan sebagai user non-root `nextjs` di port 3000.

> **Penting:** jangan memakai image `ghcr.io/simplifaisoul/osiris`. Itu image proyek asal OSIRIS, bukan ATLAS. Selalu bangun dari repo ini.

## Layanan di `docker-compose.yml`

| Layanan | Port host | Fungsi |
|---|---|---|
| `atlas-cache` | **`8443`** (HTTPS), `8080` | nginx: pintu masuk pengguna. 8080 hanya mengalihkan ke 8443. Juga cache tile peta. |
| `atlas` | `127.0.0.1:3000` | Aplikasi ATLAS. Tidak dibuka ke jaringan; akses lewat nginx. |
| `atlas-migrate` | – | Sekali jalan setiap start: migrasi database lalu seed baris yang belum ada. Aplikasi menunggu sampai selesai. |
| `atlas-postgres` | `127.0.0.1:5433` | Database operasi (PostgreSQL 18, sama dengan dev) |
| `atlas-backup` | – | `pg_dump` harian ke `BACKUP_PATH` (default `./backups`), simpan 14 hari |
| `atlas-intel` | `127.0.0.1:4000` | Layanan entitas internal |

Semua log Docker dibatasi 5 × 10 MB per layanan.

## Pemasangan pertama

```bash
# 1. Konfigurasi
cp .env.example .env
#    isi: ATLAS_POSTGRES_PASSWORD, OPS_SESSION_SECRET, OPS_ADMIN_USERNAME,
#    OPS_ADMIN_PASSWORD, OPS_PUBLIC_URL (lihat tabel di bawah)

# 2. Sertifikat HTTPS sementara (self-signed), sampai CA satuan menerbitkan yang resmi
ops/tls/self-signed.sh <nama-host> [alamat-ip]
#    contoh: ops/tls/self-signed.sh atlas.pusdalops.local 10.10.1.20

# 3. Jalankan
docker compose up -d --build
docker compose ps        # atlas dan atlas-cache harus "healthy"
```

Buka `https://<nama-host>:8443`. Selama memakai sertifikat self-signed, browser akan menampilkan peringatan. Pasang sertifikat CA satuan untuk menghilangkannya (lihat di bawah).

Urutan start diatur otomatis: Postgres sehat → `atlas-migrate` selesai → aplikasi sehat → nginx. Kalau `atlas-migrate` gagal (misalnya belum ada SUPER_ADMIN dan `OPS_ADMIN_PASSWORD` kosong atau ditolak aturan kata sandi), aplikasi tidak dijalankan. Cek dengan `docker compose logs atlas-migrate`.

## Variabel wajib di `.env`

| Variabel | Keterangan |
|---|---|
| `ATLAS_POSTGRES_PASSWORD` | Wajib, compose menolak jalan tanpanya. Gunakan nilai aman-URL: `openssl rand -hex 24`. |
| `OPS_SESSION_SECRET` | Minimal 32 karakter (`openssl rand -hex 32`). Kurang dari itu, login ditolak. |
| `OPS_ADMIN_USERNAME`, `OPS_ADMIN_PASSWORD` | Akun SUPER_ADMIN pertama, dibuat seed hanya bila belum ada SUPER_ADMIN aktif. Sandi minimal 12 karakter, tidak memuat nama pengguna, nama aplikasi, atau nama peran. Mengubah nilai ini **tidak** mengganti sandi akun yang sudah ada (ganti lewat menu Pengguna); setelah admin dibuat, keduanya boleh dikosongkan. |
| `OPS_PUBLIC_URL` | `https://<nama-host>:8443`. Wajib agar email reset sandi terkirim. |
| `TILE_PROXY_PATH` | `/proxy/tiles`, supaya tile peta dilayani dari cache nginx. |

`DATABASE_URL` di `.env` hanya untuk alat di host (`npm run dev`, Prisma). Di dalam stack, compose memakai `atlas-postgres:5432` secara otomatis.

## Sertifikat resmi

Ganti dua file dengan nama yang sama, lalu muat ulang nginx:

```bash
cp sertifikat-dari-CA.crt nginx/certs/atlas.crt
cp kunci-privat.key       nginx/certs/atlas.key
chmod 600 nginx/certs/atlas.key
docker compose exec atlas-cache nginx -s reload
```

`nginx/certs/` tidak pernah masuk git.

## Backup dan restore

- **Jadwal:** `atlas-backup` membuat satu dump per hari: `backups/atlas-<waktu UTC>.dump` (format `pg_dump -Fc`). Dump yang lebih tua dari `BACKUP_RETENTION_DAYS` dihapus otomatis.
- **Naik dari PostgreSQL 16.** Data 18 ada di volume baru `atlas-postgres18-data`; volume lama `atlas-postgres-data` tidak disentuh. Server yang sudah berisi data: buat dump dulu dengan stack lama, lalu restore dump itu ke stack baru dengan cara di bawah.
- **Salin ke mesin lain.** Backup di disk yang sama tidak selamat kalau disk itu rusak.
- **Backup manual sekarang:**
  ```bash
  docker compose run --rm -e BACKUP_ONCE=1 atlas-backup
  ```
- **Restore** (menghapus isi database tujuan). Uji dulu ke database percobaan. Hentikan aplikasi dulu supaya tidak memegang lock; restore berjalan dalam satu transaksi, jadi kalau gagal database kembali ke isi lamanya:
  ```bash
  docker compose stop atlas
  docker compose run --rm --entrypoint sh atlas-backup /ops/restore.sh \
    /backups/atlas-<waktu>.dump \
    "postgresql://atlas:<password>@atlas-postgres:5432/atlas_ops"
  ```
  ```bash
  docker compose start atlas
  ```

## Build lokal vs build distribusi

| | Build lokal (`npm run build` di mesin pengembang) | Build distribusi (image Docker) |
|---|---|---|
| `.env` | **Ikut tersalin** ke `.next/standalone/.env`. Next.js menyalin `.env` yang dibaca saat build, dan ini perilaku bawaan yang tidak bisa dimatikan lewat konfigurasi. | Tidak ada, karena `.dockerignore` mengecualikan semua `.env*` kecuali `.env.example`. |
| Pemeriksaan artefak | `postbuild` menjalankan `tools/check-artifact.mjs --report`: hanya melapor, tidak menggagalkan build. | `tools/check-artifact.mjs` mode ketat di stage builder: **build gagal** bila ada berkas sensitif. |
| Boleh dikirim ke server? | **Tidak.** Jangan menyalin, mengarsip, atau mengunggah `.next/standalone` hasil build lokal. | Ya, setelah image benar-benar dibangun dan pemeriksaan lulus. |

Pemeriksa hanya menilai nama dan path berkas. Isi berkas tidak pernah dibuka, sehingga nilai rahasia tidak bisa tercetak. Untuk memeriksa ulang secara manual: `npm run check:artifact`.

Tiga berkas runtime (`.cache/cctv-catalog.json`, `.cache/nominatim.json`, dan `.env` yang ditulis menu token CCTV) diberi anotasi `/*turbopackIgnore: true*/` di `src/lib/cctv-snapshot.ts`, `src/lib/nominatim.ts`, dan `src/lib/cctv-tokens.ts`. Tanpa anotasi itu, file tracing menyalin seluruh repository, termasuk `.env` dan `docs/`, ke output build.

## Perintah harian

```bash
docker compose ps
docker compose logs -f atlas
docker compose up -d --build   # setelah menarik kode baru; migrasi berjalan otomatis
docker compose down
```

## Jaringan: unduhan besar putus (`ECONNRESET`)

Gejala: `npm ci` saat build putus dengan `ECONNRESET`, atau di aplikasi `/api/fires` menjawab 502 sementara data kecil (gempa, cuaca) normal. Penyebab yang sering: MTU jaringan host lebih kecil dari Docker (1500), misalnya VPN atau WSL dengan MTU 1450. Cek dengan `ip route get 1.1.1.1` lalu `ip link show <dev>`. Samakan MTU Docker dengan host di dua tempat, karena keduanya terpisah:

1. **Build** (`npm ci`): tambahkan kunci `"mtu": 1450` ke `/etc/docker/daemon.json`. Jangan timpa berkasnya; bila sudah berisi pengaturan lain, sisipkan kunci itu saja. Buat berkas baru hanya bila belum ada. Lalu `sudo service docker restart` (atau `sudo systemctl restart docker`).
2. **Aplikasi** (`/api/fires`): jaringan stack tidak ikut pengaturan daemon. Isi `ATLAS_DOCKER_MTU=1450` di `.env`.

Jaringan yang sudah ada tidak berubah MTU-nya, jadi buat ulang stack:

```bash
docker compose down                # data tetap: volume tidak dihapus tanpa -v
docker compose up -d --build
```

Cek: `docker network inspect atlas_default --format '{{index .Options "com.docker.network.driver.mtu"}}'` harus menampilkan 1450.

## Yang belum dikerjakan

Daftar lengkap dan statusnya ada di [`docs/CATATAN_PENGEMBANGAN.md`](docs/CATATAN_PENGEMBANGAN.md).

- Peta dasar, font, dan terrain masih diambil dari layanan luar (CARTO, Google Fonts, AWS).
- Belum ada replika database maupun pemantauan (metrics/alert).

Workflow `.github/workflows/docker-publish.yml` hanya berjalan bila dipicu manual dari tab Actions.
