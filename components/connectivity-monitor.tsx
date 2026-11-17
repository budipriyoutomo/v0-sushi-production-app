"use client"

import { useEffect, useRef } from "react"
import { drainOfflineQueue, getQueueSummary } from "@/services/offline-queue"
import { logOperationalError } from "@/services/error-logger"
import { useAuthStore } from "@/stores/auth-store"
import { useConnectivityStore } from "@/stores/connectivity-store"
import { useOperationalUiStore } from "@/stores/operational-ui-store"
import { toast } from "@/hooks/use-toast"

export function ConnectivityMonitor() {
  const hasMounted = useRef(false)

  useEffect(() => {
    let isDisposed = false

    // Antrean per user: "pending" hanya milik user yang login, sisanya milik
    // user lain yang menunggu pemiliknya (services/offline-queue.ts).
    async function refreshQueueCount() {
      const summary = await getQueueSummary()
      if (!isDisposed) {
        useConnectivityStore.getState().setPendingMutationCount(summary.own)
        useConnectivityStore.getState().setForeignMutationCount(summary.foreign)
      }
    }

    async function retryQueue() {
      if (!navigator.onLine) return

      useOperationalUiStore.getState().setQueueRetrying(true)

      try {
        const result = await drainOfflineQueue()
        useConnectivityStore.getState().setPendingMutationCount(result.remaining)
        useConnectivityStore.getState().setForeignMutationCount(result.foreign)
        useOperationalUiStore.getState().markQueueDrained()

        if (result.retried > 0) {
          toast({
            title: "Pending changes synced",
            description: `${result.retried} queued operation${result.retried === 1 ? "" : "s"} completed.`,
          })
        }

        if (result.dropped > 0) {
          toast({
            title: "Some changes could not be synced",
            description: `${result.dropped} queued operation${result.dropped === 1 ? "" : "s"} were rejected and discarded.`,
            variant: "destructive",
          })
        }
      } catch (error) {
        useOperationalUiStore.getState().setQueueRetrying(false)
        logOperationalError({
          level: "warning",
          message: "Queue drain failed",
          error,
        })
      }
    }

    function handleOnline() {
      useConnectivityStore.getState().setOnline(true)
      if (hasMounted.current) {
        toast({ title: "Connection restored", description: "Retrying pending kitchen changes." })
      }
      void retryQueue()
    }

    function handleOffline() {
      useConnectivityStore.getState().setOnline(false)
      if (hasMounted.current) {
        toast({
          title: "Offline mode",
          description: "The app will keep the screen available and retry writes later.",
          variant: "destructive",
        })
      }
      void refreshQueueCount()
    }

    useConnectivityStore.getState().setOnline(navigator.onLine)
    void refreshQueueCount()
    if (navigator.onLine) void retryQueue()

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    const interval = window.setInterval(refreshQueueCount, 15000)
    hasMounted.current = true

    // Komponen ini hidup di Providers dan tidak di-mount ulang saat user
    // berganti. Pergantian user adalah saat antrean milik user baru boleh
    // dikirim — tanpa ini antreannya menunggu koneksi putus-sambung dulu.
    // Saat logout (user null) hanya hitungannya yang diperbarui.
    let lastUserId = useAuthStore.getState().user?.id ?? null
    const unsubscribeAuth = useAuthStore.subscribe((state) => {
      const userId = state.user?.id ?? null
      if (userId === lastUserId) return
      lastUserId = userId

      if (userId !== null && navigator.onLine) {
        void retryQueue()
      } else {
        void refreshQueueCount()
      }
    })

    return () => {
      isDisposed = true
      unsubscribeAuth()
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
      window.clearInterval(interval)
    }
  }, [])

  return null
}
