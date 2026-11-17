"use client"

import { create } from "zustand"

interface ConnectivityState {
  isOnline: boolean
  lastOnlineAt: number | null
  lastOfflineAt: number | null
  /** Antrean milik user yang sedang login. */
  pendingMutationCount: number
  /** Antrean milik user lain — disimpan, dikirim saat pemiliknya login lagi. */
  foreignMutationCount: number
  setOnline: (isOnline: boolean) => void
  setPendingMutationCount: (count: number) => void
  setForeignMutationCount: (count: number) => void
}

export const useConnectivityStore = create<ConnectivityState>((set) => ({
  isOnline: typeof navigator === "undefined" ? true : navigator.onLine,
  lastOnlineAt: null,
  lastOfflineAt: null,
  pendingMutationCount: 0,
  foreignMutationCount: 0,
  setOnline: (isOnline) =>
    set({
      isOnline,
      lastOnlineAt: isOnline ? Date.now() : null,
      lastOfflineAt: isOnline ? null : Date.now(),
    }),
  setPendingMutationCount: (pendingMutationCount) => set({ pendingMutationCount }),
  setForeignMutationCount: (foreignMutationCount) => set({ foreignMutationCount }),
}))
