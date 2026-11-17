import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const { mockAuthService } = vi.hoisted(() => ({
  mockAuthService: {
    login: vi.fn(),
    pinLogin: vi.fn(),
    logout: vi.fn(async () => {}),
    getCurrentUser: vi.fn(),
  },
}))

vi.mock("@/lib/api", () => ({ authService: mockAuthService }))

import { AuthProvider, useAuth } from "@/hooks/use-auth"
import { useAuthStore } from "@/stores/auth-store"

const USER = {
  id: "9",
  name: "Kitchen JWB",
  role: "kitchen",
  departemen: "Operation",
  outlet: ["STJWB"],
  module_app: ["kitchen"],
}

function Buttons() {
  const { login, pinLogin, logout } = useAuth()

  return (
    <>
      <button onClick={() => void login({ email: "a@b.c", password: "secret" })}>masuk email</button>
      <button onClick={() => void pinLogin({ pin: "123456" })}>masuk pin</button>
      <button onClick={() => void logout()}>keluar</button>
    </>
  )
}

/**
 * Cache API service worker dikunci URL, bukan token. Setiap batas sesi harus
 * membuangnya: login (satu-satunya jalur yang pasti dilewati sesi baru — tab
 * ditutup tanpa logout tidak pernah lewat logout), logout, dan sesi yang
 * diakhiri sistem (`clearSession()`, dipanggil interceptor 401 dan restore).
 */
describe("cache API dibuang di setiap batas sesi", () => {
  const cachesDelete = vi.fn(async () => true)

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.stubGlobal("caches", { delete: cachesDelete })
    useAuthStore.setState({ user: null, status: "loading", lastRestoredAt: null })
    mockAuthService.getCurrentUser.mockRejectedValue(new Error("tidak dipakai di test ini"))
    mockAuthService.login.mockResolvedValue({ user: USER, token: "jwt-abc" })
    mockAuthService.pinLogin.mockResolvedValue({ user: USER, token: "jwt-abc" })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function renderButtons() {
    render(
      <AuthProvider>
        <Buttons />
      </AuthProvider>,
    )
  }

  it.each(["masuk email", "masuk pin"])("saat %s, sebelum sesi baru dipasang", async (label) => {
    const user = userEvent.setup()
    // Sesi baru belum boleh terpasang saat cache dihapus: begitu setSession
    // jalan, hook SWR langsung menembak — dan bisa disajikan dari cache lama.
    let authenticatedWhenCleared: boolean | undefined
    cachesDelete.mockImplementation(async () => {
      authenticatedWhenCleared = useAuthStore.getState().user?.id === USER.id
      return true
    })
    renderButtons()

    await user.click(screen.getByRole("button", { name: label }))

    await waitFor(() => expect(useAuthStore.getState().user).toEqual(USER))
    expect(cachesDelete).toHaveBeenCalledWith("api-runtime-cache")
    expect(authenticatedWhenCleared).toBe(false)
  })

  it("saat logout", async () => {
    const user = userEvent.setup()
    useAuthStore.setState({ user: USER, status: "authenticated", lastRestoredAt: null })
    renderButtons()
    cachesDelete.mockClear()

    await user.click(screen.getByRole("button", { name: "keluar" }))

    await waitFor(() => expect(cachesDelete).toHaveBeenCalledWith("api-runtime-cache"))
  })

  it("saat sesi diakhiri sistem lewat clearSession()", async () => {
    useAuthStore.setState({ user: USER, status: "authenticated", lastRestoredAt: null })

    useAuthStore.getState().clearSession()

    await waitFor(() => expect(cachesDelete).toHaveBeenCalledWith("api-runtime-cache"))
  })
})
