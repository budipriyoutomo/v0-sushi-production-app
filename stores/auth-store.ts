"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { User } from "@/lib/types"
import { clearApiCaches } from "@/lib/pwa-cache"
import { useProducePrefsStore } from "@/stores/produce-prefs-store"

export type AuthStatus = "loading" | "authenticated" | "unauthenticated"

interface AuthState {
  user: User | null
  status: AuthStatus
  lastRestoredAt: number | null
  setSession: (user: User | null, status: AuthStatus) => void
  setStatus: (status: AuthStatus) => void
  clearSession: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      status: "loading",
      lastRestoredAt: null,
      setSession: (user, status) => set({ user, status, lastRestoredAt: Date.now() }),
      setStatus: (status) => set({ status }),
      // Satu titik untuk semua sesi yang berakhir: logout, interceptor 401
      // (`endSession()` di lib/api/client.ts), dan restore yang ditolak server.
      // Cache API service worker dikunci URL, bukan token — tanpa ini user
      // berikutnya di tablet yang sama bisa disajikan data sesi ini. Tidak
      // ditunggu (aksi store sinkron); login menunggunya sendiri.
      clearSession: () => {
        set({ user: null, status: "unauthenticated", lastRestoredAt: null })
        void clearApiCaches()
        // Filter warna layar produce adalah pilihan sesi ini, bukan milik
        // orang berikutnya di tablet yang sama.
        useProducePrefsStore.getState().clearSessionPrefs()
      },
    }),
    {
      name: "maharasa-auth-session",
      partialize: (state) => ({
        user: state.user,
        status: state.status === "authenticated" ? state.status : "unauthenticated",
        lastRestoredAt: state.lastRestoredAt,
      }),
    }
  )
)
