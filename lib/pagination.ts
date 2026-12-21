export interface PageSlice<T> {
  /** Baris halaman yang sedang tampil. */
  items: T[]
  /** Halaman yang benar-benar dipakai — sudah dijepit ke 1..totalPages. */
  page: number
  totalPages: number
  totalItems: number
  /** Nomor baris pertama/terakhir (1-based) untuk teks "Showing x–y of z"; 0 kalau kosong. */
  from: number
  to: number
}

/**
 * Potong daftar ke satu halaman. Halaman di luar jangkauan dijepit, bukan
 * menghasilkan halaman kosong: daftar bisa menyusut (ganti tampilan, muat ulang
 * dengan rentang lebih pendek) sementara state halaman masih menunjuk ke belakang.
 */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): PageSlice<T> {
  const size = Math.max(1, Math.floor(pageSize))
  const totalItems = items.length
  const totalPages = Math.max(1, Math.ceil(totalItems / size))
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages)
  const start = (safePage - 1) * size
  const pageItems = items.slice(start, start + size)

  return {
    items: pageItems,
    page: safePage,
    totalPages,
    totalItems,
    from: totalItems === 0 ? 0 : start + 1,
    to: start + pageItems.length,
  }
}

/**
 * Nomor halaman yang ditampilkan sebagai tombol: pertama, terakhir, dan tetangga
 * halaman aktif. `null` = celah (elipsis).
 */
export function pageWindow(page: number, totalPages: number): Array<number | null> {
  const result: Array<number | null> = []

  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) {
      if (result.length > 0 && (result[result.length - 1] ?? 0) < p - 1) result.push(null)
      result.push(p)
    }
  }

  return result
}
