import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToString } from "react-dom/server"

/**
 * Node 21+ punya `navigator` global, tapi tanpa `onLine` (undefined). State
 * awal lama `typeof navigator === "undefined" ? true : navigator.onLine`
 * jadi falsy saat SSR, jadi HTML dari server sudah berisi banner "Offline. 0
 * pending changes...". Di client React 19 me-render ulang karena mismatch,
 * tapi melewati node tak dikenal di <body>. Banner server tertinggal sebagai
 * DOM yatim yang tidak bisa dihilangkan event `online` mana pun.
 */
describe("connectivity-store saat SSR", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  async function freshModules() {
    vi.resetModules()
    const store = await import("@/stores/connectivity-store")
    const banner = await import("@/components/offline-banner")
    return { ...store, ...banner }
  }

  it("menganggap online kalau navigator tidak punya onLine (Node)", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(undefined as unknown as boolean)

    const { useConnectivityStore } = await freshModules()

    expect(useConnectivityStore.getState().isOnline).toBe(true)
  })

  it("HTML server tidak berisi banner offline", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(undefined as unknown as boolean)

    const { OfflineBanner } = await freshModules()

    expect(renderToString(<OfflineBanner />)).toBe("")
  })

  it("state awal sama di server dan client walau perangkat sedang offline", async () => {
    // Nilai sebenarnya diisi ConnectivityMonitor saat mount. Kalau state awal
    // mengikuti navigator, HTML server dan render pertama client berbeda.
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false)

    const { useConnectivityStore } = await freshModules()

    expect(useConnectivityStore.getState().isOnline).toBe(true)
  })
})
