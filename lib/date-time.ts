/**
 * Waktu dari backend → jam dinding di layar.
 *
 * Server menyimpan dan menghitung dalam UTC (`config/app.php`). Dulu beberapa
 * resource memformat jamnya di server (`WasteResource.time` = "03:11:54"),
 * jadi waste yang dicatat 10:11 WIB tampil 03:11. Sekarang server mengirim
 * titik waktu, dan jam dindingnya baru dibentuk di sini dengan zona waktu
 * perangkat. Tablet outlet memakai zona setempat, sama seperti
 * `minutesOfDay()` di `lib/time-slot.ts`.
 */

const NAIVE_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/

/**
 * Urai string waktu dari server. String tanpa offset ("2026-11-27 03:38:08",
 * bentuk lama `toDateTimeString()`) dianggap UTC karena memang begitu server
 * menyimpannya. `new Date()` akan membacanya sebagai jam lokal, dan itu
 * meleset 7 jam.
 */
export function parseServerDateTime(value: string | null | undefined): Date | null {
  if (!value) return null

  const naive = NAIVE_DATE_TIME.exec(value.trim())
  const date = new Date(naive ? `${naive[1]}T${naive[2]}Z` : value)

  return Number.isNaN(date.getTime()) ? null : date
}

/** "10:11:54". Kalau tidak bisa diurai, nilainya dikembalikan apa adanya. */
export function formatServerTime(value: string | null | undefined): string {
  const date = parseServerDateTime(value)
  if (!date) return value || '-'

  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).replace(/\./g, ':')
}

/** "27/11/2026 10:38". Kalau tidak bisa diurai, nilainya dikembalikan apa adanya. */
export function formatServerDateTime(value: string | null | undefined): string {
  const date = parseServerDateTime(value)
  if (!date) return value || '-'

  const pad = (n: number) => String(n).padStart(2, '0')

  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`
}
