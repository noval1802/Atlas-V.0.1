// Choice lists for the Lapsit form. The page renders them and the API checks posted values against them.

export const JENIS_KEJADIAN = [
  "Kontak Tembak",
  "Penembakan Anggota TNI",
  "Penyerahan Senmuhandak",
  "Penemuan Senmuhandak",
  "Laka Latihan Anggota TNI",
  "Meninggal Dalam Tugas",
  "Penyerangan Anggota TNI",
  "Penusukan Anggota TNI",
  "Laka Lalin Anggota TNI",
  "Bunuh Diri Anggota TNI",
  "Kecelakaan Kerja Anggota TNI",
  "Pelanggaran Anggota TNI",
  "Penangkapan Anggota TNI",
  "Penyalahgunaan Narkoba",
  "Laporan Lintas Batas",
  "Laporan Lintas Laut",
  "Laporan Radar",
  "Bencana Alam",
  "Karhutla",
] as const;

// shortcut: example lists, not official ones; replace with the user's lists when they send them.
export const MOTIF = [
  "Belum diketahui",
  "Ekonomi",
  "Dendam pribadi",
  "Masalah keluarga",
  "Asmara",
  "Kelalaian",
  "Kriminal",
  "Separatisme",
  "Faktor alam",
  "Lainnya",
] as const;
export const JENIS_KERUGIAN = ["Personel", "Senjata", "Amunisi", "Kendaraan", "Bangunan", "Lainnya"] as const;
export const SATUAN_KERUGIAN = ["Orang", "Pucuk", "Butir", "Unit", "Buah"] as const;
export const KONDISI_KERUGIAN = [
  "Gugur/Tewas",
  "Luka berat",
  "Luka ringan",
  "Hilang",
  "Tertangkap",
  "Rusak berat",
  "Rusak ringan",
  "Dirampas",
] as const;

export const ID_CHOICES = [
  { value: "", label: "Tidak ada" },
  { value: "TNI", label: "TNI" },
  { value: "POLRI", label: "POLRI" },
  { value: "Masyarakat", label: "Masyarakat" },
] as const;

export const LOSS_SIDES = ["kita", "musuh", "lain"] as const;
export type LossSide = (typeof LOSS_SIDES)[number];

const ZONE_OFFSET = { WIB: "+07:00", WITA: "+08:00", WIT: "+09:00" } as const;
type Zone = keyof typeof ZONE_OFFSET;
const ZONE_TZ: Record<Zone, string> = { WIB: "Asia/Jakarta", WITA: "Asia/Makassar", WIT: "Asia/Jayapura" };

/** A stored UTC instant shown the way the operator typed it, e.g. "01/12/2026 14.30 WIT". */
export function formatInZone(instant: Date, zone: string): string {
  const z = (zone in ZONE_TZ ? zone : "WIB") as Zone;
  const text = new Intl.DateTimeFormat("id-ID", { timeZone: ZONE_TZ[z], dateStyle: "short", timeStyle: "short" }).format(instant);
  return `${text} ${z}`;
}

export type LossEntry = {
  nama: string;
  id: string;
  jenis: string;
  kondisi: string;
  jumlah: number | null;
  satuan: string;
  keterangan: string;
};

export type LapsitInput = {
  clientKey: string;
  kotamaopsId: string;
  waktuPembuatan: Date;
  zonaPembuatan: Zone;
  waktuKejadian: Date;
  zonaKejadian: Zone;
  tempat: string;
  jenisKejadian: string;
  motif: string;
  ketPelaku: string;
  sasaran: string;
  kronologis: string;
  tindakan: string;
  situasiAkhir: string;
  kerugian: Record<LossSide, LossEntry>;
};

type Result = { ok: true; value: LapsitInput } | { ok: false; error: string };

class Invalid extends Error {}

/** Reads and checks a posted Lapsit form. Times come in as the operator's local zone and leave as UTC instants. */
export function parseLapsit(form: FormData): Result {
  const text = (name: string, max: number, required = false, label = name) => {
    const raw = form.get(name);
    const value = typeof raw === "string" ? raw.trim() : "";
    if (required && !value) throw new Invalid(`${label} wajib diisi.`);
    if (value.length > max) throw new Invalid(`${label} terlalu panjang (maks ${max} karakter).`);
    return value;
  };
  const choice = (name: string, list: readonly string[], required: boolean, label: string) => {
    const value = text(name, 200, required, label);
    if (value && !list.includes(value)) throw new Invalid(`${label} tidak dikenal.`);
    return value;
  };
  const zone = (name: string): Zone => {
    const value = text(name, 10);
    if (!(value in ZONE_OFFSET)) throw new Invalid("Zona waktu tidak dikenal.");
    return value as Zone;
  };
  const time = (name: string, z: Zone, label: string) => {
    const instant = localToInstant(text(name, 16, true, label), z);
    if (!instant) throw new Invalid(`${label} tidak valid.`);
    return instant;
  };

  try {
    const clientKey = text("client_key", 64, true, "Kunci formulir");
    if (!/^[A-Za-z0-9-]{8,64}$/.test(clientKey)) throw new Invalid("Kunci formulir tidak valid.");
    const zonaPembuatan = zone("zona_pembuatan");
    const zonaKejadian = zone("zona_kejadian");
    const kerugian = {} as Record<LossSide, LossEntry>;
    for (const side of LOSS_SIDES) {
      const jumlahRaw = text(`kerugian_jumlah_${side}`, 10);
      if (jumlahRaw && !/^\d{1,7}$/.test(jumlahRaw)) throw new Invalid("Jumlah harus angka bulat 0 atau lebih.");
      kerugian[side] = {
        nama: text(`kerugian_${side}`, 4000, false, "Nama Pers / Mat"),
        id: choice(
          `kerugian_id_${side}`,
          ID_CHOICES.map((c) => c.value),
          false,
          "ID",
        ),
        jenis: choice(`kerugian_jenis_${side}`, JENIS_KERUGIAN, false, "Jenis"),
        kondisi: choice(`kerugian_kondisi_${side}`, KONDISI_KERUGIAN, false, "Kondisi"),
        jumlah: jumlahRaw ? Number(jumlahRaw) : null,
        satuan: choice(`kerugian_satuan_${side}`, SATUAN_KERUGIAN, false, "Sat"),
        keterangan: text(`kerugian_keterangan_${side}`, 2000, false, "Keterangan"),
      };
    }
    return {
      ok: true,
      value: {
        clientKey,
        kotamaopsId: text("kotamaops", 64, true, "Kotamaops"),
        waktuPembuatan: time("waktu_pembuatan", zonaPembuatan, "Waktu pembuatan"),
        zonaPembuatan,
        waktuKejadian: time("waktu_kejadian", zonaKejadian, "Waktu kejadian"),
        zonaKejadian,
        tempat: text("tempat", 200, true, "Tempat"),
        jenisKejadian: choice("jenis_kejadian", JENIS_KEJADIAN, true, "Jenis kejadian"),
        motif: choice("motif", MOTIF, true, "Motif"),
        ketPelaku: text("ket_pelaku", 2000, false, "Ket. pelaku"),
        sasaran: text("sasaran", 2000, false, "Sasaran"),
        kronologis: text("kronologis", 8000, false, "Kronologis"),
        tindakan: text("tindakan", 4000, false, "Tindakan yang diambil"),
        situasiAkhir: text("situasi_akhir", 2000, false, "Situasi akhir"),
        kerugian,
      },
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}

/** Form values as the inputs hold them: local "YYYY-MM-DDTHH:mm" times and strings throughout. */
export type LossValues = { nama: string; id: string; jenis: string; kondisi: string; jumlah: string; satuan: string; keterangan: string };
export type LapsitValues = {
  waktuPembuatan: string;
  zonaPembuatan: string;
  waktuKejadian: string;
  zonaKejadian: string;
  kotamaopsId: string;
  tempat: string;
  jenisKejadian: string;
  motif: string;
  ketPelaku: string;
  sasaran: string;
  kronologis: string;
  tindakan: string;
  situasiAkhir: string;
  kerugian: Record<LossSide, LossValues>;
};

export const ZONES = Object.keys(ZONE_OFFSET) as Zone[];

/** "YYYY-MM-DDTHH:mm" read in `zone` as a UTC instant, or null when it is not a real time. */
export function localToInstant(value: string, zone: string): Date | null {
  if (!(zone in ZONE_OFFSET) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const instant = new Date(`${value}:00${ZONE_OFFSET[zone as Zone]}`);
  // Date rolls 30 Feb into March and 24:00 into tomorrow; only a value that reads back unchanged is a real time.
  return Number.isNaN(instant.getTime()) || toLocalInput(instant, zone) !== value ? null : instant;
}

/** A UTC instant as the "YYYY-MM-DDTHH:mm" an <input type="datetime-local"> shows in `zone`. */
export function toLocalInput(instant: Date, zone: string): string {
  const z = (zone in ZONE_TZ ? zone : "WIB") as Zone;
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE_TZ[z], ...options }).format(instant);
  return `${part({ year: "numeric", month: "2-digit", day: "2-digit" })}T${part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
}

const blankLoss = (): LossValues => ({ nama: "", id: "", jenis: "", kondisi: "", jumlah: "", satuan: "", keterangan: "" });

/** A new form: made now (WIB), everything else for the operator to fill. */
export function blankValues(now = new Date()): LapsitValues {
  return {
    waktuPembuatan: toLocalInput(now, "WIB"),
    zonaPembuatan: "WIB",
    waktuKejadian: "",
    zonaKejadian: "WIB",
    kotamaopsId: "",
    tempat: "",
    jenisKejadian: "",
    motif: "",
    ketPelaku: "",
    sasaran: "",
    kronologis: "",
    tindakan: "",
    situasiAkhir: "",
    kerugian: { kita: blankLoss(), musuh: blankLoss(), lain: blankLoss() },
  };
}

type StoredLapsit = {
  waktuPembuatan: Date;
  zonaPembuatan: string;
  waktuKejadian: Date;
  zonaKejadian: string;
  kotamaopsId: string | null;
  tempat: string;
  jenisKejadian: string;
  motif: string;
  ketPelaku: string;
  sasaran: string;
  kronologis: string;
  tindakan: string;
  situasiAkhir: string;
  kerugian: unknown;
};

/** A saved row back into form values, times in the zone they were entered in. */
export function valuesFromLapsit(row: StoredLapsit): LapsitValues {
  const stored = (row.kerugian ?? {}) as Partial<Record<LossSide, Partial<LossEntry>>>;
  const loss = (side: LossSide): LossValues => {
    const entry = stored[side] ?? {};
    return {
      nama: entry.nama ?? "",
      id: entry.id ?? "",
      jenis: entry.jenis ?? "",
      kondisi: entry.kondisi ?? "",
      jumlah: entry.jumlah == null ? "" : String(entry.jumlah),
      satuan: entry.satuan ?? "",
      keterangan: entry.keterangan ?? "",
    };
  };
  return {
    waktuPembuatan: toLocalInput(row.waktuPembuatan, row.zonaPembuatan),
    zonaPembuatan: row.zonaPembuatan,
    waktuKejadian: toLocalInput(row.waktuKejadian, row.zonaKejadian),
    zonaKejadian: row.zonaKejadian,
    kotamaopsId: row.kotamaopsId ?? "",
    tempat: row.tempat,
    jenisKejadian: row.jenisKejadian,
    motif: row.motif,
    ketPelaku: row.ketPelaku,
    sasaran: row.sasaran,
    kronologis: row.kronologis,
    tindakan: row.tindakan,
    situasiAkhir: row.situasiAkhir,
    kerugian: { kita: loss("kita"), musuh: loss("musuh"), lain: loss("lain") },
  };
}
