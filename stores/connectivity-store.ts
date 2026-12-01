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
  // Selalu `true` di awal, di server maupun client. Nilai sebenarnya diisi
  // ConnectivityMonitor saat mount. Jangan baca `navigator.onLine` di sini:
  // Node 21+ punya `navigator` global tanpa `onLine` (undefined), jadi HTML SSR
  // berisi banner "Offline". React 19 tidak membuang node <body> yang tidak
  // dikenalnya saat hydration gagal, sehingga banner itu tertinggal permanen
  // walau online. State awal yang mengikuti perangkat juga membuat HTML server
  // dan render pertama client berbeda.
  isOnline: true,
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
