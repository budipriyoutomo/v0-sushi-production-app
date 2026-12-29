import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

/**
 * Layar admin "Koreksi Closing". Yang dijaga: tidak bisa mengirim selama masih
 * selisih atau tanpa alasan, ada konfirmasi sebelum ke BI, hanya menu yang
 * berubah yang dikirim, dan hasil kirim dikatakan apa adanya.
 */

const mocks = vi.hoisted(() => ({
  problems: vi.fn(),
  detail: vi.fn(),
  apply: vi.fn(),
  toast: vi.fn(),
  outletId: "outlet-1",
}))

vi.mock("@/lib/api", () => ({
  closingCorrectionService: { problems: mocks.problems, detail: mocks.detail, apply: mocks.apply },
  getApiError: (e: unknown) => ({ message: e instanceof Error ? e.message : String(e), status: 422 }),
}))
vi.mock("@/lib/outlet-context", () => ({ useOutlet: () => ({ selectedOutletId: mocks.outletId }) }))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock("@/hooks/use-menus", () => ({
  useMenus: () => ({ menus: [{ id: "tuna", menuname: "Tuna", plateColorId: "black" }] }),
}))

import { SWRConfig } from "swr"
import { ClosingCorrectionAdmin } from "@/components/closing-correction-admin"

const menu = (menuId: string, menuName: string, sold: number) => ({
  menuId, menuName, produced: sold, sold, waste: 0, adjustment: 0, compensation: 0,
})

function detail(publishStatus?: string) {
  return {
    closingReportId: "r1",
    date: "2026-10-17",
    colors: [
      {
        plateColorId: "gold", plateColorName: "Gold", posSold: 71, sold: 77, waste: 0, selisih: -6,
        recordedAdjustment: -6, recordedCompensation: 0,
        menus: [menu("salmon", "Salmon", 70), menu("ebi", "Ebi", 7)],
      },
      {
        plateColorId: "black", plateColorName: "Black", posSold: 1, sold: 0, waste: 0, selisih: 1,
        recordedAdjustment: 0, recordedCompensation: 0, menus: [],
      },
    ],
    history: publishStatus
      ? [{ id: "c1", sequence: 1, reason: "x", messageId: "r1.k1", publishStatus, createdByName: "Admin", createdAt: null, changes: [] }]
      : [],
  }
}

describe("ClosingCorrectionAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.outletId = "outlet-1"
    mocks.problems.mockResolvedValue([
      { closingReportId: "r1", date: "2026-10-17", colors: [{ plateColorId: "gold", plateColorName: "Gold", selisih: -6, unexplained: true }] },
    ])
    mocks.detail.mockResolvedValue(detail())
  })

  function renderScreen() {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ClosingCorrectionAdmin />
      </SWRConfig>
    )
  }

  async function openAndFill() {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole("button", { name: "Koreksi" }))
    await user.type(await screen.findByLabelText("adjustment Salmon"), "-6")
    await user.selectOptions(screen.getByLabelText("Tambah menu Black"), "tuna")
    await user.type(screen.getByLabelText("adjustment Tuna"), "1")
    return user
  }

  const submit = () => screen.getByRole("button", { name: /simpan dan kirim ke bi/i })

  it("tidak mengambil data tanpa outlet", () => {
    mocks.outletId = ""
    renderScreen()

    expect(screen.getByText(/pilih outlet/i)).toBeInTheDocument()
    expect(mocks.problems).not.toHaveBeenCalled()
  })

  it("menunjukkan penyesuaian yang belum pernah sampai ke BI, dan mengunci saat selisih", async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole("button", { name: "Koreksi" }))

    expect(await screen.findByText(/mencatat adjustment -6/i)).toBeInTheDocument()
    expect(submit()).toBeDisabled()
    expect(screen.getByText("Masih ada selisih: Gold (-6), Black (+1).")).toBeInTheDocument()
  })

  it("mewajibkan alasan", async () => {
    await openAndFill()

    expect(submit()).toBeDisabled()
    expect(screen.getByText(/isi alasan koreksi/i)).toBeInTheDocument()
  })

  it("mengirim hanya menu yang berubah, setelah konfirmasi", async () => {
    mocks.apply.mockResolvedValue(detail("published"))
    const user = await openAndFill()
    await user.type(screen.getByLabelText("Alasan koreksi"), "Konfirmasi outlet")
    await user.click(submit())
    expect(mocks.apply).not.toHaveBeenCalled()

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Ya, kirim" }))

    await waitFor(() =>
      expect(mocks.apply).toHaveBeenCalledWith({
        outletId: "outlet-1",
        date: "2026-10-17",
        reason: "Konfirmasi outlet",
        items: [
          { plateColorId: "gold", menuId: "salmon", adjustment: -6, compensation: 0 },
          { plateColorId: "black", menuId: "tuna", adjustment: 1, compensation: 0 },
        ],
      })
    )
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Koreksi terkirim ke BI" }))
    )
  })

  it("mengatakan kalau koreksi tersimpan tapi belum terkirim", async () => {
    mocks.apply.mockResolvedValue(detail("failed"))
    const user = await openAndFill()
    await user.type(screen.getByLabelText("Alasan koreksi"), "Konfirmasi outlet")
    await user.click(submit())
    await user.click(screen.getByRole("button", { name: "Ya, kirim" }))

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Koreksi tersimpan, belum terkirim" }))
    )
  })
})
