"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"

/** Berapa menu yang diingat sebagai "terakhir dibuat", per outlet. */
export const RECENT_MENU_LIMIT = 8

interface ProducePrefsState {
  /**
   * Menu terakhir yang diproduksi, terbaru di depan, per outlet.
   *
   * Dikunci outlet, bukan global: menu menempel ke brand, jadi riwayat outlet
   * lain hanya berisi id yang tidak ada di sini. Bukan per user — riwayatnya
   * milik dapur, dan staf bergantian di tablet yang sama membuat menu yang sama.
   * Isinya hanya id menu, tidak ada yang sensitif untuk disisakan di tablet.
   */
  recentMenuIdsByOutlet: Record<string, string[]>
  /**
   * Filter warna terakhir per outlet. Sengaja tidak di-persist: ia hanya
   * menolong selama sesi (berpindah ke conveyor lalu kembali), dan dibuang
   * `clearSessionPrefs()` saat sesi berakhir supaya orang berikutnya tidak
   * mendarat di filter yang bukan pilihannya.
   */
  colorFilterByOutlet: Record<string, string | null>
  pushRecentMenu: (outletId: string, menuId: string) => void
  setColorFilter: (outletId: string, colorId: string | null) => void
  clearSessionPrefs: () => void
}

export const useProducePrefsStore = create<ProducePrefsState>()(
  persist(
    (set) => ({
      recentMenuIdsByOutlet: {},
      colorFilterByOutlet: {},
      pushRecentMenu: (outletId, menuId) => {
        if (!outletId || !menuId) return
        set((state) => {
          const current = state.recentMenuIdsByOutlet[outletId] ?? []
          const next = [menuId, ...current.filter((id) => id !== menuId)].slice(0, RECENT_MENU_LIMIT)
          return { recentMenuIdsByOutlet: { ...state.recentMenuIdsByOutlet, [outletId]: next } }
        })
      },
      setColorFilter: (outletId, colorId) => {
        if (!outletId) return
        set((state) => ({ colorFilterByOutlet: { ...state.colorFilterByOutlet, [outletId]: colorId } }))
      },
      clearSessionPrefs: () => set({ colorFilterByOutlet: {} }),
    }),
    {
      name: "maharasa-produce-recent",
      partialize: (state) => ({ recentMenuIdsByOutlet: state.recentMenuIdsByOutlet }),
    }
  )
)
