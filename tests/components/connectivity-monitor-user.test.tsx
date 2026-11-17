import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, waitFor, act } from "@testing-library/react"

const mocks = vi.hoisted(() => ({
  drainOfflineQueue: vi.fn(async () => ({ retried: 0, dropped: 0, remaining: 0, foreign: 0 })),
  getQueueSummary: vi.fn(async () => ({ own: 0, foreign: 0, total: 0 })),
}))

vi.mock("@/services/offline-queue", () => mocks)
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }))

import { ConnectivityMonitor } from "@/components/connectivity-monitor"
import { useAuthStore } from "@/stores/auth-store"
import { useConnectivityStore } from "@/stores/connectivity-store"

function signIn(id: string | null) {
  act(() => {
    useAuthStore.setState({
      user: id ? ({ id } as never) : null,
      status: id ? "authenticated" : "unauthenticated",
      lastRestoredAt: null,
    })
  })
}

/**
 * ConnectivityMonitor hidup di Providers dan tidak di-mount ulang saat user
 * berganti. Antrean sekarang per user, jadi pergantian user adalah saat
 * antrean pemilik baru bisa dikirim — tanpa menunggu koneksi putus-sambung.
 */
describe("ConnectivityMonitor — pergantian user", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true })
    useAuthStore.setState({ user: { id: "B" } as never, status: "authenticated", lastRestoredAt: null })
    useConnectivityStore.setState({ pendingMutationCount: 0, foreignMutationCount: 0 })
  })

  it("mengirim antrean saat user lain login", async () => {
    render(<ConnectivityMonitor />)
    await waitFor(() => expect(mocks.drainOfflineQueue).toHaveBeenCalledTimes(1))

    signIn(null)
    signIn("A")

    await waitFor(() => expect(mocks.drainOfflineQueue).toHaveBeenCalledTimes(2))
  })

  it("tidak mengirim apa pun saat logout, tapi memperbarui hitungan", async () => {
    render(<ConnectivityMonitor />)
    await waitFor(() => expect(mocks.drainOfflineQueue).toHaveBeenCalledTimes(1))
    mocks.getQueueSummary.mockResolvedValue({ own: 0, foreign: 2, total: 2 })

    signIn(null)

    await waitFor(() => expect(useConnectivityStore.getState().foreignMutationCount).toBe(2))
    expect(mocks.drainOfflineQueue).toHaveBeenCalledTimes(1)
  })

  it("memisahkan hitungan milik sendiri dan milik user lain", async () => {
    mocks.getQueueSummary.mockResolvedValue({ own: 1, foreign: 4, total: 5 })
    mocks.drainOfflineQueue.mockResolvedValueOnce({ retried: 0, dropped: 0, remaining: 1, foreign: 4 })

    render(<ConnectivityMonitor />)

    await waitFor(() => {
      expect(useConnectivityStore.getState().pendingMutationCount).toBe(1)
      expect(useConnectivityStore.getState().foreignMutationCount).toBe(4)
    })
  })
})
