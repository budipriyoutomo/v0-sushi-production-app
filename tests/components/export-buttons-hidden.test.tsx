import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"

/**
 * Tombol export yang tidak menghasilkan berkas apa pun dibuang:
 * - Daily Summary: "Export Data" tanpa onClick.
 * Tombol yang tidak bekerja membuat operator mengira laporannya sudah diunduh.
 *
 * Closing Reports Summary kini punya export Excel sungguhan (dirakit server) —
 * diuji di closing-reports-page.test.tsx, termasuk bahwa PDF tetap tidak ada.
 */

vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: "", isLoading: false }),
}))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: null }) }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/lib/api", () => ({
  reportsService: { getDailySummary: vi.fn() },
  getApiError: () => ({ message: "" }),
}))

import { ProductionMonitoringDashboard } from "@/components/production-monitoring-dashboard"

describe("tombol export yang belum berfungsi", () => {
  it("Daily Summary tidak menampilkan tombol Export Data", () => {
    render(<ProductionMonitoringDashboard />)

    expect(screen.queryByRole("button", { name: /export/i })).not.toBeInTheDocument()
  })
})
