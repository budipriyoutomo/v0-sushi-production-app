import "fake-indexeddb/auto"
import { describe, it, expect, vi } from "vitest"
import { openDB } from "idb"

vi.mock("@/lib/api/client", () => ({ default: { request: vi.fn() } }))

/**
 * Tablet yang sudah terpasang punya DB versi 1 berisi item tanpa `userId`.
 * Upgrade ke versi 2 tidak boleh menghapus antrean itu — piringnya sudah
 * ditandai dapur — melainkan menandainya milik "unknown".
 *
 * File terpisah: modul antrean menyimpan koneksi DB-nya, jadi DB versi 1 harus
 * sudah ada SEBELUM modul pertama kali membukanya.
 */
describe("upgrade DB antrean offline ke versi 2", () => {
  it("mempertahankan item lama dan menandainya tanpa pemilik", async () => {
    const v1 = await openDB("maharasa-offline-queue", 1, {
      upgrade(d) {
        const store = d.createObjectStore("requests", { keyPath: "id" })
        store.createIndex("by-created-at", "createdAt")
      },
    })
    await v1.put("requests", {
      id: "old-1", method: "post", url: "/production/mark-waste", data: { itemIds: ["x"] },
      headers: {}, createdAt: 1, attempts: 0,
    })
    v1.close()

    const { getQueueSummary, OFFLINE_QUEUE_DB_VERSION, UNKNOWN_QUEUE_USER } = await import("@/services/offline-queue")

    // Tanpa user login: item tanpa pemilik bukan milik siapa pun → foreign.
    expect(await getQueueSummary()).toEqual({ own: 0, foreign: 1, total: 1 })

    const v2 = await openDB("maharasa-offline-queue", OFFLINE_QUEUE_DB_VERSION)
    const item = await v2.get("requests", "old-1")
    v2.close()

    expect(OFFLINE_QUEUE_DB_VERSION).toBe(2)
    expect(item).toMatchObject({ id: "old-1", userId: UNKNOWN_QUEUE_USER, url: "/production/mark-waste" })
  })
})
