import {
  ID_CHOICES,
  JENIS_KEJADIAN,
  JENIS_KERUGIAN,
  KONDISI_KERUGIAN,
  type LapsitValues,
  type LossSide as Side,
  type LossValues,
  MOTIF,
  SATUAN_KERUGIAN,
} from "@/lib/ops/lapsit";

// Same field look as the Kotamaops form.
const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
const label = "text-sm text-[var(--text-secondary)]";
const control =
  "mt-1 block min-h-11 w-full rounded border border-[var(--control-border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";

function ZoneSelect({ name, value }: { name: string; value: string }) {
  return (
    <label className={label}>
      Zona waktu
      <select name={name} defaultValue={value} className={control}>
        <option value="WIB">WIB</option>
        <option value="WITA">WITA</option>
        <option value="WIT">WIT</option>
      </select>
    </label>
  );
}

/** Every Lapsit input, filled from `values`. Used blank by Buat Lapsit and prefilled by Verifikasi. */
export function LapsitFields({ units, values }: { units: { id: string; code: string; name: string }[]; values: LapsitValues }) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="waktu-tempat-judul" className={panel}>
          <h2 id="waktu-tempat-judul" className="text-sm font-semibold text-[var(--text-heading)]">
            Waktu/Tempat
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Kapan laporan dibuat, kapan kejadiannya, satuan pelapor, dan tempat kejadian.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_8rem]">
            <label className={label}>
              Waktu pembuatan
              <input name="waktu_pembuatan" type="datetime-local" required defaultValue={values.waktuPembuatan} className={control} />
            </label>
            <ZoneSelect name="zona_pembuatan" value={values.zonaPembuatan} />
            {/* Left empty on purpose: the incident time is usually earlier than now and must be entered, not assumed. */}
            <label className={label}>
              Waktu kejadian
              <input name="waktu_kejadian" type="datetime-local" required defaultValue={values.waktuKejadian} className={control} />
            </label>
            <ZoneSelect name="zona_kejadian" value={values.zonaKejadian} />
            <label className={`${label} sm:col-span-2`}>
              Kotamaops
              <select name="kotamaops" required defaultValue={values.kotamaopsId || (units.length === 1 ? units[0].id : "")} className={control}>
                {units.length !== 1 && (
                  <option value="" disabled>
                    {units.length ? "Pilih Kotamaops" : "Belum ada Kotamaops untuk akun ini"}
                  </option>
                )}
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.code} · {unit.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${label} sm:col-span-2`}>
              Tempat
              <input
                name="tempat"
                defaultValue={values.tempat}
                required
                maxLength={200}
                autoComplete="off"
                placeholder="Desa/kelurahan, kecamatan, kabupaten/kota, provinsi"
                className={control}
              />
            </label>
          </div>
        </section>

        <section aria-labelledby="kejadian-judul" className={panel}>
          <h2 id="kejadian-judul" className="text-sm font-semibold text-[var(--text-heading)]">
            Kejadian
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Apa yang terjadi.</p>
          <div className="mt-4 grid gap-3">
            <label className={label}>
              Jenis kejadian
              <select name="jenis_kejadian" required defaultValue={values.jenisKejadian} className={control}>
                <option value="" disabled>
                  Pilih jenis kejadian
                </option>
                {JENIS_KEJADIAN.map((jenis) => (
                  <option key={jenis} value={jenis}>
                    {jenis}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Motif
              <select name="motif" required defaultValue={values.motif} className={control}>
                <option value="" disabled>
                  Pilih motif
                </option>
                {MOTIF.map((motif) => (
                  <option key={motif} value={motif}>
                    {motif}
                  </option>
                ))}
              </select>
            </label>
            {/* Optional: a natural disaster or a radar report has no perpetrator. */}
            <label className={label}>
              Ket. pelaku
              <textarea
                name="ket_pelaku"
                defaultValue={values.ketPelaku}
                rows={3}
                maxLength={2000}
                placeholder="Identitas, jumlah, atau ciri pelaku. Kosongkan bila tidak ada pelaku."
                className={`${control} resize-y`}
              />
            </label>
            {/* Optional for the same reason: not every report has a target. */}
            <label className={label}>
              Sasaran
              <textarea
                name="sasaran"
                defaultValue={values.sasaran}
                rows={3}
                maxLength={2000}
                placeholder="Orang, satuan, atau objek yang menjadi sasaran. Kosongkan bila tidak ada."
                className={`${control} resize-y`}
              />
            </label>
          </div>
        </section>
      </div>

      {/* Optional: the narrative a Haljol report carries; a short manual report may have none. */}
      <section aria-labelledby="kronologi-judul" className={`${panel} mt-4 grid gap-4`}>
        <h2 id="kronologi-judul" className="text-sm font-semibold text-[var(--text-heading)]">
          Kronologi
        </h2>
        <label className={label}>
          Kronologis
          <textarea
            name="kronologis"
            defaultValue={values.kronologis}
            rows={6}
            maxLength={8000}
            placeholder="Urutan kejadian dari awal sampai akhir."
            className={`${control} resize-y`}
          />
        </label>
        <label className={label}>
          Tindakan yang diambil
          <textarea
            name="tindakan"
            defaultValue={values.tindakan}
            rows={3}
            maxLength={4000}
            placeholder="Langkah satuan setelah kejadian."
            className={`${control} resize-y`}
          />
        </label>
        <label className={label}>
          Situasi akhir
          <textarea
            name="situasi_akhir"
            defaultValue={values.situasiAkhir}
            rows={2}
            maxLength={2000}
            placeholder="Keadaan terakhir saat laporan dibuat."
            className={`${control} resize-y`}
          />
        </label>
      </section>

      <section aria-labelledby="kerugian-judul" className={`${panel} mt-4`}>
        <h2 id="kerugian-judul" className="text-sm font-semibold text-[var(--text-heading)]">
          Kerugian Personel / Material
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Kosongkan bagian yang tidak ada kerugiannya.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <LossSide side="kita" title="Pihak kita" loss={values.kerugian.kita} />
          <LossSide side="musuh" title="Pihak musuh" loss={values.kerugian.musuh} />
          <LossSide side="lain" title="Lain-Lain" loss={values.kerugian.lain} />
        </div>
      </section>
    </>
  );
}

/** One side of the loss box: personnel and materiel in one optional field. */
function LossSide({ side, title, loss }: { side: Side; title: string; loss: LossValues }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-[var(--border-secondary)] p-3">
      <legend className="px-1 text-sm font-semibold text-[var(--text-heading)]">{title}</legend>
      <label className={label}>
        Nama Pers / Mat
        <textarea
          name={`kerugian_${side}`}
          defaultValue={loss.nama}
          rows={4}
          maxLength={4000}
          placeholder="Nama personel beserta keadaannya (gugur/tewas, luka, hilang, tertangkap), lalu material (senjata, amunisi, kendaraan, bangunan)"
          className={`${control} resize-y`}
        />
      </label>
      {/* Optional like the rest of the box: blank when this side has no loss. */}
      <fieldset className={label}>
        <legend>ID</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">
          {ID_CHOICES.map((choice) => (
            <label key={choice.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--text-heading)]">
              <input
                type="radio"
                name={`kerugian_id_${side}`}
                value={choice.value}
                defaultChecked={choice.value === loss.id}
                className="h-4 w-4 accent-[var(--gold-primary)]"
              />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>
        Jenis
        <select name={`kerugian_jenis_${side}`} defaultValue={loss.jenis} className={control}>
          <option value="">Tidak ada</option>
          {JENIS_KERUGIAN.map((jenis) => (
            <option key={jenis} value={jenis}>
              {jenis}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Kondisi
        <select name={`kerugian_kondisi_${side}`} defaultValue={loss.kondisi} className={control}>
          <option value="">Tidak ada</option>
          {KONDISI_KERUGIAN.map((kondisi) => (
            <option key={kondisi} value={kondisi}>
              {kondisi}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <label className={label}>
          Jumlah
          <input name={`kerugian_jumlah_${side}`} defaultValue={loss.jumlah} type="number" min={0} step={1} inputMode="numeric" className={control} />
        </label>
        <label className={label}>
          Sat
          <select name={`kerugian_satuan_${side}`} defaultValue={loss.satuan} className={control}>
            <option value="">-</option>
            {SATUAN_KERUGIAN.map((satuan) => (
              <option key={satuan} value={satuan}>
                {satuan}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={label}>
        Keterangan
        <textarea name={`kerugian_keterangan_${side}`} defaultValue={loss.keterangan} rows={3} maxLength={2000} className={`${control} resize-y`} />
      </label>
    </fieldset>
  );
}
