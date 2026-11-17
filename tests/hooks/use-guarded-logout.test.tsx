import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const mocks = vi.hoisted(() => ({
  logout: vi.fn(async () => {}),
  getQueueSummary: vi.fn(),
  after: vi.fn(),
}))

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ logout: mocks.logout }) }))
vi.mock("@/services/offline-queue", () => ({ getQueueSummary: mocks.getQueueSummary }))

import { useGuardedLogout } from "@/hooks/use-guarded-logout"

function LogoutButton() {
  const { requestLogout, confirmDialog } = useGuardedLogout(mocks.after)

  return (
    <>
      <button onClick={() => void requestLogout()}>Logout</button>
      {confirmDialog}
    </>
  )
}

/**
 * Logout dengan antrean yang belum terkirim tidak menghapusnya — antrean
 * disimpan per user dan dikirim saat pemiliknya login lagi. Tapi operator perlu
 * tahu sebelum pergi: kalau ia tidak kembali ke tablet ini, aksinya tertahan.
 */
describe("useGuardedLogout", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("langsung logout kalau tidak ada antrean milik user ini", async () => {
    mocks.getQueueSummary.mockResolvedValue({ own: 0, foreign: 3, total: 3 })
    const user = userEvent.setup()
    render(<LogoutButton />)

    await user.click(screen.getByRole("button", { name: "Logout" }))

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1))
    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("meminta konfirmasi kalau masih ada antrean milik user ini", async () => {
    mocks.getQueueSummary.mockResolvedValue({ own: 2, foreign: 0, total: 2 })
    const user = userEvent.setup()
    render(<LogoutButton />)

    await user.click(screen.getByRole("button", { name: "Logout" }))

    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveTextContent("Masih ada 2 aksi belum terkirim")
    expect(mocks.logout).not.toHaveBeenCalled()
  })

  it("logout setelah dikonfirmasi", async () => {
    mocks.getQueueSummary.mockResolvedValue({ own: 2, foreign: 0, total: 2 })
    const user = userEvent.setup()
    render(<LogoutButton />)

    await user.click(screen.getByRole("button", { name: "Logout" }))
    await user.click(await screen.findByRole("button", { name: "Logout tetap" }))

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1))
    expect(mocks.after).toHaveBeenCalledTimes(1)
  })

  it("batal berarti tetap login", async () => {
    mocks.getQueueSummary.mockResolvedValue({ own: 1, foreign: 0, total: 1 })
    const user = userEvent.setup()
    render(<LogoutButton />)

    await user.click(screen.getByRole("button", { name: "Logout" }))
    await user.click(await screen.findByRole("button", { name: "Batal" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
  })

  it("antrean yang tidak terbaca tidak menghalangi logout", async () => {
    mocks.getQueueSummary.mockRejectedValue(new Error("IndexedDB blocked"))
    const user = userEvent.setup()
    render(<LogoutButton />)

    await user.click(screen.getByRole("button", { name: "Logout" }))

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1))
  })
})
