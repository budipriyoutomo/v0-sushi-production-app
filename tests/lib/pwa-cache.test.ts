import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"

import { clearApiCaches, API_CACHE_NAME } from "@/lib/pwa-cache"
import { isCacheableApiRequest } from "@/lib/pwa-cache-policy.mjs"

/**
 * Service worker menyimpan GET `/api/*` (NetworkFirst, timeout 3 dtk) dengan
 * kunci URL saja — token tidak ikut menjadi kunci. Di tablet yang dipakai
 * bergantian, user berikutnya bisa disajikan respons user sebelumnya saat
 * jaringan lambat atau offline.
 */
describe("clearApiCaches", () => {
  const cachesDelete = vi.fn(async () => true)

  beforeEach(() => {
    cachesDelete.mockClear()
    vi.stubGlobal("caches", { delete: cachesDelete })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("menghapus cache API milik service worker", async () => {
    await clearApiCaches()

    expect(cachesDelete).toHaveBeenCalledWith(API_CACHE_NAME)
    expect(API_CACHE_NAME).toBe("api-runtime-cache")
  })

  it("tidak melempar kalau browser tidak punya Cache Storage", async () => {
    vi.stubGlobal("caches", undefined)

    await expect(clearApiCaches()).resolves.toBeUndefined()
  })

  it("tidak menggagalkan login/logout kalau penghapusan ditolak browser", async () => {
    cachesDelete.mockRejectedValueOnce(new Error("SecurityError"))

    await expect(clearApiCaches()).resolves.toBeUndefined()
  })
})

describe("isCacheableApiRequest", () => {
  const at = (path: string) => isCacheableApiRequest({ url: new URL(`https://api.example.com${path}`) })

  it("tetap meng-cache data operasional dapur", () => {
    expect(at("/api/production/conveyor-grouped?outletId=x")).toBe(true)
    expect(at("/api/master/menu?outlet_id=x")).toBe(true)
  })

  it.each([
    ["/api/auth/me", "identitas user — paling berbahaya kalau tertukar"],
    ["/api/users", "daftar user + akses"],
    ["/api/users/12", "detail user"],
    ["/api/sales?outlet_id=x", "angka rekonsiliasi"],
    ["/api/sales/by-date?outlet_id=x&date=2026-11-17", "angka rekonsiliasi"],
    ["/api/closing-reports?outletId=x", "laporan yang ditandatangani"],
    ["/api/closing-reports/data?outletId=x&date=2026-11-17", "laporan yang ditandatangani"],
    ["/api/reports/pos-data?outletId=x", "pengecualian lama, tetap berlaku"],
  ])("tidak meng-cache %s (%s)", (path) => {
    expect(at(path)).toBe(false)
  })

  it("bukan urusannya kalau bukan /api/", () => {
    expect(at("/kitchen/conveyor")).toBe(false)
  })
})
