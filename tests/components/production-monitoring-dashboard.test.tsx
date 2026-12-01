import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

/**
 * Daily Summary (/report/daily-summary).
 *
 * - Kartu "Total Production / Released" dulu berisi jumlah sold (TSDEMO:
 *   produksi 30, tampil 22, Waste Ratio 36,4% padahal Waste Management 26,67%).
 * - Tab "Belt & Plate Analytics" dan "Product Performance" selalu kosong
 *   karena backend tidak mengirim datanya. Disembunyikan sampai datanya ada.
 */

const mocks = vi.hoisted(() => ({
  summary: {} as Record<string, unknown>,
}))

vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: "outlet-1", isLoading: false }),
}))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { outlet: ["outlet-1"] } }) }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/lib/api", () => ({
  reportsService: { getDailySummary: vi.fn(async () => mocks.summary) },
}))
// Recharts butuh ukuran layout yang tidak ada di jsdom.
vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  return {
    ResponsiveContainer: Stub, BarChart: Stub, LineChart: Stub, Bar: Stub, Line: Stub,
    XAxis: Stub, YAxis: Stub, CartesianGrid: Stub, Tooltip: Stub, Legend: Stub,
  }
})

import { ProductionMonitoringDashboard } from "@/components/production-monitoring-dashboard"

const TSDEMO = {
  date: "2026-11-27",
  outletId: "outlet-1",
  outletName: "TSDEMO",
  totalPOS: 22,
  totalProduction: 30,
  totalWaste: 8,
  totalAdjustment: 0,
  totalCompensation: 0,
  totalSelisih: 0,
  items: [],
}

async function loadSummary() {
  render(<ProductionMonitoringDashboard />)
  await userEvent.click(screen.getByRole("button", { name: "Get Data" }))
  await screen.findByText("Total Production / Released")
}

describe("ProductionMonitoringDashboard (Daily Summary)", () => {
  beforeEach(() => {
    mocks.summary = { ...TSDEMO }
  })

  it("menghitung Waste Ratio dari total produksi, bukan dari sold", async () => {
    await loadSummary()

    expect(screen.getByText("30")).toBeInTheDocument()
    expect(screen.getByText("Waste Ratio: 26.7%")).toBeInTheDocument()
  })

  it("menyembunyikan tab analitik yang datanya tidak dikirim backend", async () => {
    await loadSummary()

    expect(screen.queryByRole("button", { name: "Belt & Plate Analytics" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Product Performance" })).not.toBeInTheDocument()
    expect(screen.queryByText(/analytics array present/)).not.toBeInTheDocument()
  })

  it("menampilkan tab analitik kalau datanya ada", async () => {
    mocks.summary = {
      ...TSDEMO,
      colorPlatePerformance: [
        { color: "blue", price: 10000, released: 10, sold: 8, expired: 2, revenue: 80000 },
      ],
    }

    await loadSummary()

    expect(screen.getByRole("button", { name: "Belt & Plate Analytics" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Product Performance" })).not.toBeInTheDocument()
  })
})
