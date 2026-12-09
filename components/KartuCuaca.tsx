import { ambilCuaca } from "@/lib/eksternal/cuaca";

/**
 * Server Component asinkron untuk menampilkan suhu terkini di sekitar kampus.
 * Tidak di-cache agar selalu membaca kondisi cuaca terbaru pada setiap permintaan.
 */
export default async function KartuCuaca() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"
      >
        Data suhu kampus belum tersedia. Katalog tetap dapat digunakan.
      </p>
    );
  }

  const jam = cuaca.waktu.length >= 16 ? cuaca.waktu.slice(11, 16) : cuaca.waktu;

  return (
    <p className="rounded-xl border border-card-border bg-card px-4 py-3 text-xs text-slate-700 shadow-2xs">
      Suhu di sekitar kampus: <strong>{cuaca.suhuC} °C</strong> (data pukul{" "}
      {jam} WIB, sumber Open-Meteo)
    </p>
  );
}
