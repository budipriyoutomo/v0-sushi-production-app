import { describe, it, expect, beforeEach, vi } from "vitest"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock("@/lib/api/client", () => ({ default: { get: mocks.get } }))

import { closingReportService } from "@/lib/api/services/closing-report"

const params = { outletId: "outlet-1", startDate: "2026-01-01", endDate: "2026-12-31", status: "submitted" as const }

/**
 * `GET /closing-reports` dipaginasi. Layar Closing Reports Summary dulu hanya
 * membaca halaman pertama (15 laporan), jadi rentang panjang terpotong diam-diam.
 */
describe("closingReportService.getAllInRange", () => {
  beforeEach(() => vi.clearAllMocks())

  it("satu halaman → satu request", async () => {
    mocks.get.mockResolvedValue({ data: { data: [{ id: "a" }], meta: { last_page: 1 } } })

    const result = await closingReportService.getAllInRange(params)

    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(mocks.get).toHaveBeenCalledWith("/closing-reports", {
      params: { ...params, per_page: 100, page: 1 },
    })
    expect(result).toEqual([{ id: "a" }])
  })

  it("mengambil semua halaman dan menggabungkannya berurutan", async () => {
    mocks.get.mockImplementation(async (_url: string, config: { params: { page: number } }) => ({
      data: { data: [{ id: `p${config.params.page}` }], meta: { last_page: 3 } },
    }))

    const result = await closingReportService.getAllInRange(params)

    expect(mocks.get).toHaveBeenCalledTimes(3)
    expect(result.map((r) => r.id)).toEqual(["p1", "p2", "p3"])
  })

  it("respons tanpa meta dianggap satu halaman", async () => {
    mocks.get.mockResolvedValue({ data: { data: [{ id: "a" }] } })

    await closingReportService.getAllInRange(params)

    expect(mocks.get).toHaveBeenCalledTimes(1)
  })
})

describe("closingReportService.exportExcel", () => {
  beforeEach(() => vi.clearAllMocks())

  it("mengunduh blob dengan nama dari Content-Disposition", async () => {
    const blob = new Blob(["x"])
    mocks.get.mockResolvedValue({
      data: blob,
      headers: { "content-disposition": 'attachment; filename="closing-report-bdg-2026-01-01_2026-12-31.xlsx"' },
    })

    const file = await closingReportService.exportExcel(params)

    expect(mocks.get).toHaveBeenCalledWith("/closing-reports/export", { params, responseType: "blob" })
    expect(file).toEqual({ blob, filename: "closing-report-bdg-2026-01-01_2026-12-31.xlsx" })
  })

  it("memakai nama cadangan kalau header disaring proxy", async () => {
    mocks.get.mockResolvedValue({ data: new Blob(["x"]), headers: {} })

    const file = await closingReportService.exportExcel(params)

    expect(file.filename).toBe("closing-report-2026-01-01_2026-12-31.xlsx")
  })
})
