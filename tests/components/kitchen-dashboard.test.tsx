import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen } from "@testing-library/react"

/**
 * Kartu ringkasan Kitchen Dashboard. Target 0 berarti Production Plan belum
 * diisi. Dulu kartu menampilkan "20 / 0 plates" dengan 0.0% merah, seolah
 * dapur gagal mencapai target.
 */

const mocks = vi.hoisted(() => ({
  stats: [] as unknown[],
}))

vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: "outlet-1", isLoading: false }),
}))

vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))

vi.mock("@/hooks/use-production", () => ({
  useProductionStats: () => ({ stats: mocks.stats, isLoading: false }),
}))

vi.mock("@/hooks/use-plate-colors", () => ({
  usePlateColorsSortedByPrice: () => ({ plateColors: [] }),
}))

import { KitchenDashboard } from "@/components/kitchen-dashboard"

function stat(plateColor: string, produced: number, targetToday: number) {
  return { plateColor, produced, targetToday, sold: 0, waste: 0, expiringSoon: 0 }
}

describe("KitchenDashboard — kartu ringkasan", () => {
  beforeEach(() => {
    mocks.stats = []
  })

  it("menampilkan 'Target belum diisi' alih-alih 0.0% saat total target 0", () => {
    mocks.stats = [stat("Blue", 12, 0), stat("Red", 8, 0)]

    render(<KitchenDashboard />)

    expect(screen.getByText("Target belum diisi")).toBeInTheDocument()
    expect(screen.queryByText("0.0%")).not.toBeInTheDocument()
    expect(screen.queryByText("/")).not.toBeInTheDocument()
    expect(screen.getByText("20")).toBeInTheDocument()
  })

  it("tetap menampilkan persentase saat target ada", () => {
    mocks.stats = [stat("Blue", 12, 20), stat("Red", 8, 20)]

    render(<KitchenDashboard />)

    expect(screen.getByText("50.0%")).toBeInTheDocument()
    expect(screen.queryByText("Target belum diisi")).not.toBeInTheDocument()
  })
})
