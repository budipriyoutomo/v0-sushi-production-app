import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const mocks = vi.hoisted(() => ({
  produceItem: vi.fn(),
  toast: vi.fn(),
  selectedOutletId: "outlet-1",
  menus: [] as Array<Record<string, unknown>>,
  plateColors: [{ id: "color-1", platename: "Merah", price: 20000, colorHex: "#E53935" }] as Array<Record<string, unknown>>,
}))

vi.mock("@/lib/api", () => ({
  getApiError: (e: unknown) => ({ message: e instanceof Error ? e.message : String(e), status: 500 }),
}))
vi.mock("@/hooks/use-production", () => ({
  useConveyorGroups: () => ({ produceItem: mocks.produceItem }),
}))
vi.mock("@/hooks/use-menus", () => ({
  useMenus: () => ({ menus: mocks.menus, isLoading: false }),
}))
vi.mock("@/hooks/use-plate-colors", () => ({
  usePlateColorsSortedByPrice: () => ({
    plateColors: mocks.plateColors,
    isLoading: false,
  }),
}))
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}))
vi.mock("@/lib/outlet-context", () => ({
  useOutlet: () => ({ selectedOutletId: mocks.selectedOutletId }),
}))
vi.mock("next/image", () => ({ default: () => null }))
vi.mock("@/components/outlet-selector", () => ({ OutletSelector: () => null }))
vi.mock("@/components/plate-color-badge", () => ({ PlateColorBadge: () => null, PlateColor: {} }))

import { ProduceScreen } from "@/components/produce-screen"
import { useProducePrefsStore } from "@/stores/produce-prefs-store"

// Store ini hidup di modul, jadi riwayat dan filter dari test sebelumnya akan
// terbawa ke test berikutnya tanpa ini.
beforeEach(() => {
  localStorage.clear()
  useProducePrefsStore.setState({ recentMenuIdsByOutlet: {}, colorFilterByOutlet: {} })
})

const SALMON = {
  id: "menu-1",
  menuname: "Salmon",
  image: null,
  plateColorId: "color-1",
  plateColorName: "Merah",
  price: 20000,
  shelfLife: 60,
}

describe("ProduceScreen — tanpa outlet terpilih", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.selectedOutletId = ""
    // Hook sudah gagal-tertutup, jadi daftar menunya memang kosong di sini.
    mocks.menus = []
  })

  it("menjelaskan keadaannya, bukan menampilkan grid kosong", () => {
    render(<ProduceScreen />)

    expect(screen.getByText(/belum ada outlet terpilih/i)).toBeInTheDocument()
  })

  it("tidak menawarkan satu pun tombol produksi", () => {
    render(<ProduceScreen />)

    // Tanpa outlet tidak ada brand, jadi tidak ada menu yang boleh diproduksi.
    expect(screen.queryByRole("button", { name: /make/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /all colors/i })).not.toBeInTheDocument()
  })
})

describe("ProduceScreen — produce double-submit guard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.selectedOutletId = "outlet-1"
    mocks.menus = [SALMON]
    mocks.plateColors = [{ id: "color-1", platename: "Merah", price: 20000, colorHex: "#E53935" }]
  })

  it("produces once with the chosen quantity", async () => {
    mocks.produceItem.mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(<ProduceScreen />)

    await user.click(screen.getByRole("button", { name: /make/i }))
    // Confirm in the quantity calculator dialog (default quantity = 1).
    await user.click(screen.getByRole("button", { name: /produce 1x/i }))

    await waitFor(() => {
      expect(mocks.produceItem).toHaveBeenCalledTimes(1)
      expect(mocks.produceItem).toHaveBeenCalledWith("menu-1", 1)
    })
  })

  it("disables the Make button while a production is in flight", async () => {
    // Keep produceItem pending so the in-flight state persists.
    let resolveProduce: () => void = () => {}
    mocks.produceItem.mockImplementation(
      () => new Promise<void>((resolve) => { resolveProduce = resolve })
    )

    const user = userEvent.setup()
    render(<ProduceScreen />)

    const makeButton = screen.getByRole("button", { name: /make/i })
    await user.click(makeButton)
    await user.click(screen.getByRole("button", { name: /produce 1x/i }))

    // The calculator closed and the grid's Make button is now disabled,
    // so a second production cannot be started while the first is in flight.
    await waitFor(() => {
      expect(mocks.produceItem).toHaveBeenCalledTimes(1)
      expect(screen.getByRole("button", { name: /producing|make/i })).toBeDisabled()
    })

    resolveProduce()
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /make/i })).not.toBeDisabled()
    )
  })
})

const menu = (id: string, menuname: string, plateColorId = "color-1") => ({
  ...SALMON,
  id,
  menuname,
  plateColorId,
})

/** Nama menu di grid, urut tampil — diambil dari label tombol kartu. */
const cardNames = () =>
  screen
    .getAllByRole("button", { name: /^make /i })
    .map((b) => b.getAttribute("aria-label")!.replace(/^Make /, ""))

describe("ProduceScreen — mencari menu dengan sentuhan", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.selectedOutletId = "outlet-1"
    mocks.plateColors = [
      { id: "color-1", platename: "Merah", price: 20000, colorHex: "#E53935" },
      { id: "color-2", platename: "Biru", price: 15000, colorHex: null },
      { id: "color-3", platename: "Lama", price: 10000, colorHex: "#000000", isActive: false },
    ]
  })

  it("menampilkan menu urut A→Z, apa pun urutan dari backend", () => {
    mocks.menus = [menu("m1", "tuna"), menu("m2", "Ebi"), menu("m3", "Salmon"), menu("m4", "aburi")]
    render(<ProduceScreen />)

    expect(cardNames()).toEqual(["aburi", "Ebi", "Salmon", "tuna"])
  })

  it("seluruh kartu adalah tombol produksi", async () => {
    mocks.menus = [menu("m1", "Salmon")]
    const user = userEvent.setup()
    render(<ProduceScreen />)

    // Menyentuh nama menu (bukan tombol kecil) sudah membuka kalkulator.
    await user.click(screen.getByText("Salmon"))

    expect(screen.getByRole("button", { name: /produce 1x/i })).toBeInTheDocument()
  })

  it("filter warna tetap A→Z dan memakai bulatan warna dari master", async () => {
    mocks.menus = [menu("m1", "Tuna", "color-2"), menu("m2", "Salmon", "color-1"), menu("m3", "Ebi", "color-2")]
    const user = userEvent.setup()
    render(<ProduceScreen />)

    const merah = screen.getByRole("button", { name: /merah/i })
    expect(merah).toHaveTextContent("(1)")
    expect(within(merah).getByTestId("plate-swatch")).toHaveStyle({ backgroundColor: "#E53935" })
    // Tanpa color_hex tidak ada warna tebakan — bulatan netral.
    expect(within(screen.getByRole("button", { name: /biru/i })).getByTestId("plate-swatch")).not.toHaveAttribute("style")
    // Plate color nonaktif tidak ditawarkan.
    expect(screen.queryByRole("button", { name: /lama/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /biru/i }))

    expect(cardNames()).toEqual(["Ebi", "Tuna"])
  })

  it("indeks huruf hanya berisi huruf yang punya menu, dan ikut menyempit saat difilter", async () => {
    mocks.menus = [menu("m1", "Tuna", "color-2"), menu("m2", "Salmon", "color-1"), menu("m3", "Ebi", "color-2"), menu("m4", "3 Kinds", "color-1")]
    const user = userEvent.setup()
    render(<ProduceScreen />)

    const index = () => screen.getByRole("navigation", { name: /indeks huruf/i })
    expect(within(index()).getAllByRole("button").map((b) => b.textContent)).toEqual(["#", "E", "S", "T"])

    await user.click(screen.getByRole("button", { name: /biru/i }))

    expect(within(index()).getAllByRole("button").map((b) => b.textContent)).toEqual(["E", "T"])
  })

  it("menyentuh huruf menggulir ke menu pertama berawalan huruf itu", async () => {
    mocks.menus = [menu("m1", "Tuna"), menu("m2", "Salmon"), menu("m3", "Sake"), menu("m4", "Ebi")]
    const scrolled: string[] = []
    const spy = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      scrolled.push(this.getAttribute("aria-label") ?? "")
    })
    const user = userEvent.setup()
    render(<ProduceScreen />)

    await user.click(screen.getByRole("button", { name: /lompat ke huruf s/i }))

    // "Sake" mendahului "Salmon" secara alfabet, jadi itulah tujuannya.
    expect(scrolled).toEqual(["Make Sake"])
    expect(screen.getByRole("button", { name: /lompat ke huruf s/i })).toHaveAttribute("aria-pressed", "true")
    spy.mockRestore()
  })

  it("tidak menampilkan indeks kalau hanya ada satu huruf", () => {
    mocks.menus = [menu("m1", "Salmon"), menu("m2", "Sake")]
    render(<ProduceScreen />)

    expect(screen.queryByRole("navigation", { name: /indeks huruf/i })).not.toBeInTheDocument()
  })
})

describe("ProduceScreen — terakhir dibuat & filter yang diingat", () => {
  const recentNames = () =>
    within(screen.getByRole("region", { name: /recently made/i }))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label")!.replace(/^Recent /, ""))

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.selectedOutletId = "outlet-1"
    mocks.plateColors = [
      { id: "color-1", platename: "Merah", price: 20000, colorHex: "#E53935" },
      { id: "color-2", platename: "Biru", price: 15000, colorHex: "#1E88E5" },
    ]
    mocks.menus = [menu("m1", "Salmon", "color-1"), menu("m2", "Tuna", "color-2"), menu("m3", "Ebi", "color-2")]
  })

  it("tidak menampilkan bagian riwayat sebelum ada yang dibuat", () => {
    render(<ProduceScreen />)

    expect(screen.queryByRole("region", { name: /recently made/i })).not.toBeInTheDocument()
  })

  it("menu yang baru dibuat muncul di riwayat, dan bisa dibuat lagi dari sana", async () => {
    mocks.produceItem.mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(<ProduceScreen />)

    await user.click(screen.getByRole("button", { name: "Make Tuna" }))
    await user.click(screen.getByRole("button", { name: /produce 1x/i }))

    await waitFor(() => expect(recentNames()).toEqual(["Tuna"]))

    await user.click(screen.getByRole("button", { name: "Recent Tuna" }))
    await user.click(screen.getByRole("button", { name: /produce 1x/i }))

    await waitFor(() => expect(mocks.produceItem).toHaveBeenCalledTimes(2))
    expect(mocks.produceItem).toHaveBeenLastCalledWith("m2", 1)
  })

  it("mencatat riwayat meski request gagal — piringnya tetap dibuat", async () => {
    mocks.produceItem.mockRejectedValue(new Error("Network Error"))
    const user = userEvent.setup()
    render(<ProduceScreen />)

    await user.click(screen.getByRole("button", { name: "Make Salmon" }))
    await user.click(screen.getByRole("button", { name: /produce 1x/i }))

    await waitFor(() => expect(recentNames()).toEqual(["Salmon"]))
  })

  it("terbaru di depan, dan id yang tidak ada di daftar menu outlet ini dilewati", () => {
    useProducePrefsStore.setState({ recentMenuIdsByOutlet: { "outlet-1": ["m3", "dihapus", "m1"] } })
    render(<ProduceScreen />)

    expect(recentNames()).toEqual(["Ebi", "Salmon"])
  })

  it("riwayat outlet lain tidak ikut tampil", () => {
    useProducePrefsStore.setState({ recentMenuIdsByOutlet: { "outlet-2": ["m1"] } })
    render(<ProduceScreen />)

    expect(screen.queryByRole("region", { name: /recently made/i })).not.toBeInTheDocument()
  })

  it("riwayat mengikuti filter warna", async () => {
    useProducePrefsStore.setState({ recentMenuIdsByOutlet: { "outlet-1": ["m1", "m2"] } })
    const user = userEvent.setup()
    render(<ProduceScreen />)

    await user.click(screen.getByRole("button", { name: /biru/i }))

    expect(recentNames()).toEqual(["Tuna"])
  })

  it("filter warna tetap terpilih setelah layar ditinggal lalu dibuka lagi", async () => {
    const user = userEvent.setup()
    const { unmount } = render(<ProduceScreen />)
    await user.click(screen.getByRole("button", { name: /biru/i }))
    unmount()

    render(<ProduceScreen />)

    expect(cardNames()).toEqual(["Ebi", "Tuna"])
  })

  it("filter yang diingat untuk warna yang sudah tidak ditawarkan diabaikan", () => {
    useProducePrefsStore.setState({ colorFilterByOutlet: { "outlet-1": "warna-lama" } })
    render(<ProduceScreen />)

    expect(cardNames()).toEqual(["Ebi", "Salmon", "Tuna"])
  })
})
