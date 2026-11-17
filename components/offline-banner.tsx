"use client"

import { useConnectivityStore } from "@/stores/connectivity-store"
import { useOperationalUiStore } from "@/stores/operational-ui-store"

export function OfflineBanner() {
  const isOnline = useConnectivityStore((state) => state.isOnline)
  const pendingMutationCount = useConnectivityStore((state) => state.pendingMutationCount)
  const foreignMutationCount = useConnectivityStore((state) => state.foreignMutationCount)
  const isRetryingQueue = useOperationalUiStore((state) => state.isRetryingQueue)

  const showOwnStatus = !isOnline || pendingMutationCount > 0 || isRetryingQueue

  if (!showOwnStatus && foreignMutationCount === 0) return null

  return (
    <div className="fixed inset-x-0 top-0 z-[90] border-b bg-background px-4 py-2 text-center text-sm font-medium shadow-sm">
      {showOwnStatus && (
        <p>
          {!isOnline
            ? `Offline. ${pendingMutationCount} pending change${pendingMutationCount === 1 ? "" : "s"} will retry automatically.`
            : isRetryingQueue
              ? "Connection restored. Retrying pending changes..."
              : `${pendingMutationCount} pending change${pendingMutationCount === 1 ? "" : "s"} waiting to sync.`}
        </p>
      )}
      {/* Antrean user lain tidak dikirim atas nama user ini (services/offline-queue.ts).
          Ditahan diam-diam sama buruknya dengan dibuang diam-diam. */}
      {foreignMutationCount > 0 && (
        <p className="text-muted-foreground">
          Ada {foreignMutationCount} aksi tertunda milik user lain — dikirim saat user itu login lagi di tablet ini.
        </p>
      )}
    </div>
  )
}
