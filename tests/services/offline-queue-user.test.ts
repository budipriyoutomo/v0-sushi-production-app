import "fake-indexeddb/auto"
import { describe, it, expect, beforeEach, vi } from "vitest"
import { openDB } from "idb"

const { mockClient } = vi.hoisted(() => ({
  mockClient: { request: vi.fn() },
}))
vi.mock("@/lib/api/client", () => ({ default: mockClient }))

import {
  enqueueOfflineRequest,
  drainOfflineQueue,
  getQueueSummary,
  OFFLINE_QUEUE_DB_VERSION,
  UNKNOWN_QUEUE_USER,
} from "@/services/offline-queue"
import { useAuthStore } from "@/stores/auth-store"

/**
 * Antrean dikirim ulang lewat `apiClient`, yang memakai token user yang SEDANG
 * login — bukan yang mengantre. Di tablet bersama, aksi user A yang diantre
 * offline lalu dikirim setelah user B login tercatat atas nama B (userstamps),
 * atau ditolak 403 karena outletnya bukan milik B lalu dibuang diam-diam.
 */

const transientError = { isAxiosError: true, code: "ERR_NETWORK", message: "Network Error" }

function signIn(id: string | null) {
  useAuthStore.setState({
    user: id ? ({ id, name: `User ${id}`, role: "kitchen", outlet: ["BDG"], module_app: ["kitchen"] } as never) : null,
    status: id ? "authenticated" : "unauthenticated",
    lastRestoredAt: null,
  })
}

async function stored() {
  const db = await openDB("maharasa-offline-queue", OFFLINE_QUEUE_DB_VERSION)
  const all = await db.getAll("requests")
  db.close()
  return all
}

async function resetDb() {
  const db = await openDB("maharasa-offline-queue", OFFLINE_QUEUE_DB_VERSION, {
    upgrade(d) {
      if (!d.objectStoreNames.contains("requests")) {
        const store = d.createObjectStore("requests", { keyPath: "id" })
        store.createIndex("by-created-at", "createdAt")
      }
    },
  })
  await db.clear("requests")
  db.close()
}

describe("offline queue per user", () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await resetDb()
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true })
    mockClient.request.mockResolvedValue({ data: {} })
  })

  it("mencatat pemilik saat mengantre", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 1 } })

    const [item] = await stored()
    expect(item.userId).toBe("A")
  })

  it("tidak mengirim antrean user lain, dan tidak membuangnya", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 1 } })

    signIn("B")
    const result = await drainOfflineQueue()

    expect(mockClient.request).not.toHaveBeenCalled()
    expect(result).toMatchObject({ retried: 0, dropped: 0, remaining: 0, foreign: 1 })
    expect(await stored()).toHaveLength(1)
  })

  it("mengirimnya begitu pemiliknya login lagi", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 1 } })
    signIn("B")
    await drainOfflineQueue()

    signIn("A")
    const result = await drainOfflineQueue()

    expect(mockClient.request).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ retried: 1, remaining: 0, foreign: 0 })
    expect(await stored()).toHaveLength(0)
  })

  it("antrean user lain tidak menghalangi antrean sendiri", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 1 } })
    signIn("B")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 2 } })

    const result = await drainOfflineQueue()

    expect(mockClient.request).toHaveBeenCalledTimes(1)
    expect(mockClient.request.mock.calls[0][0].data).toEqual({ q: 2 })
    expect(result).toMatchObject({ retried: 1, remaining: 0, foreign: 1 })
  })

  it("tanpa user login tidak ada yang dikirim — 401 akan membuangnya", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/production/produce", data: { q: 1 } })

    signIn(null)
    await drainOfflineQueue()

    expect(mockClient.request).not.toHaveBeenCalled()
    expect(await stored()).toHaveLength(1)
  })

  it("error transien di antrean sendiri tetap menghentikan drain", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/a", data: { q: 1 } })
    await enqueueOfflineRequest({ method: "post", url: "/b", data: { q: 2 } })
    mockClient.request.mockRejectedValueOnce(transientError)

    const result = await drainOfflineQueue()

    expect(mockClient.request).toHaveBeenCalledTimes(1)
    expect(result.remaining).toBe(2)
  })

  it("item lama tanpa pemilik dikirim oleh user yang login (masa transisi)", async () => {
    // Bentuk item sebelum DB versi 2: tanpa userId. Diberi UNKNOWN_QUEUE_USER
    // oleh upgrade; dikirim user mana pun supaya antrean lama tidak hilang.
    const db = await openDB("maharasa-offline-queue", OFFLINE_QUEUE_DB_VERSION)
    await db.put("requests", {
      id: "legacy-1", method: "post", url: "/production/produce", data: { q: 1 },
      headers: {}, createdAt: 1, attempts: 0, userId: UNKNOWN_QUEUE_USER,
    })
    db.close()

    signIn("B")
    const result = await drainOfflineQueue()

    expect(mockClient.request).toHaveBeenCalledTimes(1)
    expect(result.retried).toBe(1)
  })

  it("ringkasan memisahkan milik sendiri dan milik user lain", async () => {
    signIn("A")
    await enqueueOfflineRequest({ method: "post", url: "/a", data: { q: 1 } })
    await enqueueOfflineRequest({ method: "post", url: "/b", data: { q: 2 } })
    signIn("B")
    await enqueueOfflineRequest({ method: "post", url: "/c", data: { q: 3 } })

    expect(await getQueueSummary()).toEqual({ own: 1, foreign: 2, total: 3 })
    signIn("A")
    expect(await getQueueSummary()).toEqual({ own: 2, foreign: 1, total: 3 })
  })
})
