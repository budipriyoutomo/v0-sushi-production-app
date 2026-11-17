"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAuth } from "@/hooks/use-auth"
import { getQueueSummary } from "@/services/offline-queue"

/**
 * Logout yang bertanya dulu kalau antrean offline user ini belum terkirim.
 *
 * Antrean tidak hilang saat logout — disimpan per user dan dikirim saat
 * pemiliknya login lagi (services/offline-queue.ts). Tapi kalau operator tidak
 * kembali ke tablet ini, aksinya tertahan; ia perlu tahu sebelum pergi.
 * Sengaja dialog, bukan `window.confirm`: confirm memblokir thread dan di PWA
 * tablet tampil sebagai pop-up sistem yang mudah ditekan tanpa dibaca.
 *
 * `afterLogout` dipanggil setelah logout selesai (navigasi ke halaman login).
 */
export function useGuardedLogout(afterLogout: () => void) {
  const { logout } = useAuth()
  const [pendingOwn, setPendingOwn] = useState<number | null>(null)

  const proceed = async () => {
    setPendingOwn(null)
    try {
      await logout()
    } finally {
      afterLogout()
    }
  }

  const requestLogout = async () => {
    // Antrean yang tidak bisa dibaca (IndexedDB diblokir) tidak boleh
    // mengunci operator di dalam sesi.
    const own = await getQueueSummary()
      .then((summary) => summary.own)
      .catch(() => 0)

    if (own > 0) {
      setPendingOwn(own)
      return
    }

    await proceed()
  }

  const confirmDialog = (
    <Dialog open={pendingOwn !== null} onOpenChange={(open) => !open && setPendingOwn(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Masih ada {pendingOwn} aksi belum terkirim</DialogTitle>
          <DialogDescription>
            Aksi itu tetap tersimpan di tablet ini dan dikirim otomatis saat Anda login lagi di sini. Kalau Anda tidak
            kembali ke tablet ini, aksinya tidak akan sampai ke server.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPendingOwn(null)}>
            Batal
          </Button>
          <Button variant="destructive" onClick={() => void proceed()}>
            Logout tetap
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return { requestLogout, confirmDialog }
}
