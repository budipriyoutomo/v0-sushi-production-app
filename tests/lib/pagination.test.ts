import { describe, it, expect } from "vitest"
import { paginate, pageWindow } from "@/lib/pagination"

const rows = Array.from({ length: 120 }, (_, i) => i + 1)

describe("paginate", () => {
  it("memotong daftar ke halaman yang diminta", () => {
    const slice = paginate(rows, 2, 50)

    expect(slice.items[0]).toBe(51)
    expect(slice.items).toHaveLength(50)
    expect(slice).toMatchObject({ page: 2, totalPages: 3, totalItems: 120, from: 51, to: 100 })
  })

  it("halaman terakhir bisa lebih pendek", () => {
    expect(paginate(rows, 3, 50)).toMatchObject({ from: 101, to: 120, totalPages: 3 })
  })

  it("menjepit halaman di luar jangkauan, bukan menampilkan halaman kosong", () => {
    // Daftar menyusut (ganti tampilan) sementara state masih di halaman 9.
    expect(paginate(rows, 9, 50).page).toBe(3)
    expect(paginate(rows, 0, 50).page).toBe(1)
  })

  it("daftar kosong = satu halaman tanpa baris", () => {
    expect(paginate([], 1, 50)).toMatchObject({ items: [], page: 1, totalPages: 1, from: 0, to: 0 })
  })
})

describe("pageWindow", () => {
  it("menampilkan semua halaman kalau sedikit", () => {
    expect(pageWindow(2, 3)).toEqual([1, 2, 3])
  })

  it("menyisipkan elipsis di celah", () => {
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10])
    expect(pageWindow(1, 10)).toEqual([1, 2, null, 10])
  })
})
