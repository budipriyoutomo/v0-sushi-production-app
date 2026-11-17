import { describe, it, expect, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"

import { OfflineBanner } from "@/components/offline-banner"
import { useConnectivityStore } from "@/stores/connectivity-store"
import { useOperationalUiStore } from "@/stores/operational-ui-store"

/**
 * Antrean milik user lain tidak dikirim (lihat services/offline-queue.ts) —
 * diam-diam menahannya sama buruknya dengan diam-diam membuangnya. Banner
 * memberi tahu bahwa ada aksi yang menunggu pemiliknya login.
 */
describe("OfflineBanner — antrean milik user lain", () => {
  beforeEach(() => {
    useOperationalUiStore.setState({ isRetryingQueue: false } as never)
    useConnectivityStore.setState({ isOnline: true, pendingMutationCount: 0, foreignMutationCount: 0 })
  })

  it("tersembunyi kalau tidak ada apa pun", () => {
    const { container } = render(<OfflineBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it("memberi tahu antrean milik user lain walau online dan antrean sendiri kosong", () => {
    useConnectivityStore.setState({ foreignMutationCount: 3 })

    render(<OfflineBanner />)

    expect(screen.getByText(/Ada 3 aksi tertunda milik user lain/)).toBeInTheDocument()
  })

  it("antrean sendiri tetap tampil seperti sebelumnya", () => {
    useConnectivityStore.setState({ pendingMutationCount: 2, foreignMutationCount: 1 })

    render(<OfflineBanner />)

    expect(screen.getByText(/2 pending changes waiting to sync/)).toBeInTheDocument()
    expect(screen.getByText(/Ada 1 aksi tertunda milik user lain/)).toBeInTheDocument()
  })
})
