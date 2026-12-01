import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"

/**
 * Tombol export yang tidak menghasilkan berkas apa pun dibuang:
 * - Closing Reports Summary: "Excel" / "PDF" hanya memunculkan toast
 *   ("Excel export logic would go here").
 * - Daily Summary: "Export Data" tanpa onClick.
 * Tombol yang tidak bekerja membuat operator mengira laporannya sudah diunduh.
 */

vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: "", isLoading: false }),
}))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: null }) }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/lib/api", () => ({
  closingReportService: { getSummary: vi.fn(async () => []) },
  reportsService: { getDailySummary: vi.fn() },
  getApiError: () => ({ message: "" }),
}))

import ClosingReportsPage from "@/app/report/closing-reports/page"
import { ProductionMonitoringDashboard } from "@/components/production-monitoring-dashboard"

describe("tombol export yang belum berfungsi", () => {
  it("Closing Reports Summary tidak menampilkan tombol Excel/PDF", () => {
    render(<ClosingReportsPage />)

    expect(screen.queryByRole("button", { name: /excel/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /pdf/i })).not.toBeInTheDocument()
  })

  it("Daily Summary tidak menampilkan tombol Export Data", () => {
    render(<ProductionMonitoringDashboard />)

    expect(screen.queryByRole("button", { name: /export/i })).not.toBeInTheDocument()
  })
})
