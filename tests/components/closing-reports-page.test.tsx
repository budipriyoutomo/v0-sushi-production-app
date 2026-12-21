import { describe, it, expect, beforeEach, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { SWRConfig } from "swr"
import React from "react"

/**
 * Closing Reports Summary (`/report/closing-reports`).
 *
 * Dulu layar ini hanya menampilkan 15 laporan pertama: `GET /closing-reports`
 * dipaginasi dan `meta`-nya diabaikan, tanpa pagination apa pun di layar.
 * Sekarang semua laporan rentang dimuat, tabel dipaginasi di layar, total
 * kartu ringkasan dihitung dari seluruh rentang, dan ada export Excel.
 */

const mocks = vi.hoisted(() => ({
  getAllInRange: vi.fn(),
  exportExcel: vi.fn(),
  toast: vi.fn(),
}))

vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: "outlet-1", isLoading: false }),
}))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock("@/lib/api", () => ({
  closingReportService: { getAllInRange: mocks.getAllInRange, exportExcel: mocks.exportExcel },
  getApiError: (e: Error) => ({ message: e.message }),
}))

import ClosingReportsPage from "@/app/report/closing-reports/page"

function report(day: number) {
  const date = `2026-11-${String(day).padStart(2, "0")}`
  return {
    id: `r-${day}`,
    date,
    entries: [
      { plateColorCode: "Merah", plateColorName: "Merah", sellingPrice: 15000, produced: 10, sold: 7, waste: 3, posSold: 8, adjustment: 1, compensation: 2 },
      { plateColorCode: "Biru", plateColorName: "Biru", sellingPrice: 20000, produced: 5, sold: 5, waste: 0, posSold: 5, adjustment: 0, compensation: 0 },
    ],
    menuEntries: [],
  }
}

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ClosingReportsPage />
    </SWRConfig>
  )
}

async function loadCustomRange() {
  fireEvent.click(screen.getByRole("button", { name: "Custom Range" }))
  fireEvent.change(screen.getByLabelText("Start Date"), { target: { value: "2026-11-01" } })
  fireEvent.change(screen.getByLabelText("End Date"), { target: { value: "2026-11-30" } })
  fireEvent.click(screen.getByRole("button", { name: /get data/i }))
}

describe("ClosingReportsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // 30 laporan × 2 warna = 60 baris — dulu terpotong ke 15 laporan.
    mocks.getAllInRange.mockResolvedValue(Array.from({ length: 30 }, (_, i) => report(30 - i)))
  })

  it("tidak memuat apa pun sebelum Get Data, dan export belum bisa dipakai", async () => {
    renderPage()

    await new Promise((r) => setTimeout(r, 20))

    expect(mocks.getAllInRange).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /export excel/i })).toBeDisabled()
    expect(screen.queryByRole("button", { name: /pdf/i })).not.toBeInTheDocument()
  })

  it("memuat seluruh rentang lalu memaginasi tabel", async () => {
    renderPage()
    await loadCustomRange()

    await waitFor(() => expect(screen.getByText("60 items from 30 report(s)")).toBeInTheDocument())

    expect(mocks.getAllInRange).toHaveBeenCalledWith({
      outletId: "outlet-1",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      status: "submitted",
    })

    const nav = screen.getByRole("navigation", { name: "Pagination" })
    expect(within(nav).getByText("Showing 1–50 of 60 rows")).toBeInTheDocument()
    // Header 2 baris + 50 baris data.
    expect(screen.getAllByRole("row")).toHaveLength(52)

    fireEvent.click(within(nav).getByRole("button", { name: "Page 2" }))

    expect(within(nav).getByText("Showing 51–60 of 60 rows")).toBeInTheDocument()
    expect(screen.getAllByRole("row")).toHaveLength(12)
  })

  it("total kartu ringkasan dari seluruh rentang, bukan halaman yang tampil", async () => {
    renderPage()
    await loadCustomRange()

    await waitFor(() => expect(screen.getByText("Total Produced")).toBeInTheDocument())

    // 30 × (10 + 5)
    expect(screen.getByText("450")).toBeInTheDocument()
    // 30 × 2 × 15000
    expect(screen.getByText(`Rp ${(900000).toLocaleString("id-ID")}`)).toBeInTheDocument()
  })

  it("export Excel memakai rentang yang sedang dimuat", async () => {
    mocks.exportExcel.mockResolvedValue({ blob: new Blob(["x"]), filename: "closing.xlsx" })
    const createObjectURL = vi.fn(() => "blob:x")
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})

    renderPage()
    await loadCustomRange()
    await waitFor(() => expect(screen.getByRole("button", { name: /export excel/i })).toBeEnabled())

    fireEvent.click(screen.getByRole("button", { name: /export excel/i }))

    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(mocks.exportExcel).toHaveBeenCalledWith({
      outletId: "outlet-1",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      status: "submitted",
    })
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:x")

    click.mockRestore()
  })

  it("export gagal memunculkan toast", async () => {
    mocks.exportExcel.mockRejectedValue(new Error("Rentang export maksimal 366 hari."))

    renderPage()
    await loadCustomRange()
    await waitFor(() => expect(screen.getByRole("button", { name: /export excel/i })).toBeEnabled())

    fireEvent.click(screen.getByRole("button", { name: /export excel/i }))

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Export gagal", description: "Rentang export maksimal 366 hari." })
      )
    )
  })

  it("rentang terbalik ditolak tanpa request", async () => {
    renderPage()
    fireEvent.click(screen.getByRole("button", { name: "Custom Range" }))
    fireEvent.change(screen.getByLabelText("Start Date"), { target: { value: "2026-11-30" } })
    fireEvent.change(screen.getByLabelText("End Date"), { target: { value: "2026-11-01" } })
    fireEvent.click(screen.getByRole("button", { name: /get data/i }))

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Please select a valid date range" }))
    expect(mocks.getAllInRange).not.toHaveBeenCalled()
  })
})
