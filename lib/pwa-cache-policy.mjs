/**
 * GET `/api/*` mana yang boleh disimpan service worker (`api-runtime-cache`).
 *
 * File `.mjs` karena dipakai dua sisi: `next.config.mjs` (sebagai `urlPattern`)
 * dan test vitest. **Fungsi ini harus mandiri** — workbox menyalin source-nya
 * apa adanya ke `public/sw.js`, jadi variabel atau import di luar badan fungsi
 * tidak ada di sana dan rute cache mati diam-diam.
 *
 * Yang dikecualikan:
 * - `/auth/me`, `/users` — identitas & akses user. Cache dikunci URL, bukan
 *   token; di tablet bersama itu berarti user berikutnya bisa menerima data
 *   user sebelumnya.
 * - `/sales`, `/closing-reports`, `/reports/pos-data` — angka rekonsiliasi dan
 *   laporan yang ditandatangani. Lebih baik gagal terlihat daripada basi
 *   diam-diam (alasan yang sama dengan pengecualian pos-data sebelumnya).
 *
 * @param {{ url: URL }} context
 * @returns {boolean}
 */
export function isCacheableApiRequest({ url }) {
  const isApi = url.pathname.startsWith("/api/") || url.href.includes("/api/")
  if (!isApi) return false

  return !/\/api\/(auth\/me|users|sales|closing-reports|reports\/pos-data)(\/|$|\?)/.test(url.pathname)
}
