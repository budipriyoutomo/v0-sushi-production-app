/**
 * Cache API milik service worker (`next.config.mjs` → `runtimeCaching`).
 *
 * Respons GET `/api/*` disimpan NetworkFirst dengan kunci **URL saja** — token
 * tidak ikut jadi kunci. Di tablet dapur yang dipakai bergantian, user
 * berikutnya bisa disajikan respons user sebelumnya begitu jaringan melewati
 * timeout 3 detik atau offline. Karena itu cache ini dibuang di setiap batas
 * sesi: login (`hooks/use-auth.tsx`) dan `clearSession()` (`stores/auth-store.ts`,
 * dipanggil logout, interceptor 401, dan restore yang ditolak server).
 *
 * Nama harus sama dengan `cacheName` di next.config.mjs.
 */
export const API_CACHE_NAME = "api-runtime-cache"

/**
 * Tidak pernah melempar: kegagalan menghapus cache (browser tanpa Cache
 * Storage, mode privat, SecurityError) tidak boleh menggagalkan login/logout.
 */
export async function clearApiCaches(): Promise<void> {
  if (typeof caches === "undefined" || !caches) return

  try {
    await caches.delete(API_CACHE_NAME)
  } catch {
    // Sengaja ditelan — lihat komentar di atas.
  }
}
