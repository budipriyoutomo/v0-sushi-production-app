import { describe, it, expect, beforeEach } from "vitest"
import { RECENT_MENU_LIMIT, useProducePrefsStore } from "@/stores/produce-prefs-store"
import { useAuthStore } from "@/stores/auth-store"

const store = () => useProducePrefsStore.getState()

describe("useProducePrefsStore", () => {
  beforeEach(() => {
    localStorage.clear()
    useProducePrefsStore.setState({ recentMenuIdsByOutlet: {}, colorFilterByOutlet: {} })
  })

  describe("riwayat menu", () => {
    it("menaruh menu terbaru di depan tanpa duplikat", () => {
      store().pushRecentMenu("o1", "a")
      store().pushRecentMenu("o1", "b")
      store().pushRecentMenu("o1", "a")

      expect(store().recentMenuIdsByOutlet.o1).toEqual(["a", "b"])
    })

    it(`hanya mengingat ${RECENT_MENU_LIMIT} menu terakhir`, () => {
      for (let i = 0; i < RECENT_MENU_LIMIT + 3; i++) store().pushRecentMenu("o1", `m${i}`)

      const recent = store().recentMenuIdsByOutlet.o1
      expect(recent).toHaveLength(RECENT_MENU_LIMIT)
      expect(recent[0]).toBe(`m${RECENT_MENU_LIMIT + 2}`)
    })

    it("terpisah per outlet — menu menempel ke brand", () => {
      store().pushRecentMenu("o1", "a")
      store().pushRecentMenu("o2", "b")

      expect(store().recentMenuIdsByOutlet).toEqual({ o1: ["a"], o2: ["b"] })
    })

    it("mengabaikan outlet kosong", () => {
      store().pushRecentMenu("", "a")

      expect(store().recentMenuIdsByOutlet).toEqual({})
    })

    it("di-persist ke localStorage, filter warna tidak", () => {
      store().pushRecentMenu("o1", "a")
      store().setColorFilter("o1", "color-1")

      const persisted = JSON.parse(localStorage.getItem("maharasa-produce-recent") ?? "{}")
      expect(persisted.state).toEqual({ recentMenuIdsByOutlet: { o1: ["a"] } })
    })
  })

  describe("filter warna", () => {
    it("diingat per outlet", () => {
      store().setColorFilter("o1", "color-1")
      store().setColorFilter("o2", null)

      expect(store().colorFilterByOutlet).toEqual({ o1: "color-1", o2: null })
    })

    it("dibuang saat sesi berakhir, riwayat menu tetap", () => {
      store().pushRecentMenu("o1", "a")
      store().setColorFilter("o1", "color-1")

      useAuthStore.getState().clearSession()

      expect(store().colorFilterByOutlet).toEqual({})
      expect(store().recentMenuIdsByOutlet.o1).toEqual(["a"])
    })
  })
})
