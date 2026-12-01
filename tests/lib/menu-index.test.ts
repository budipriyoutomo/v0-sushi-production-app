import { describe, it, expect } from "vitest"
import { NON_LETTER_KEY, indexKeyOf, indexKeysOf, sortByMenuName } from "@/lib/menu-index"

const names = (list: { menuname: string }[]) => list.map((m) => m.menuname)

describe("sortByMenuName", () => {
  it("mengurutkan A→Z tanpa membedakan huruf besar-kecil", () => {
    const sorted = sortByMenuName([{ menuname: "tuna" }, { menuname: "Ebi" }, { menuname: "salmon" }, { menuname: "Aburi" }])

    expect(names(sorted)).toEqual(["Aburi", "Ebi", "salmon", "tuna"])
  })

  it("mengurutkan angka sebagai angka, bukan sebagai teks", () => {
    const sorted = sortByMenuName([{ menuname: "Roll 10" }, { menuname: "Roll 2" }, { menuname: "Roll 1" }])

    expect(names(sorted)).toEqual(["Roll 1", "Roll 2", "Roll 10"])
  })

  it("mengabaikan spasi di awal nama", () => {
    const sorted = sortByMenuName([{ menuname: "Salmon" }, { menuname: "  Ebi" }])

    expect(names(sorted)).toEqual(["  Ebi", "Salmon"])
  })

  it("tidak mengubah array masukan", () => {
    const input = [{ menuname: "B" }, { menuname: "A" }]
    sortByMenuName(input)

    expect(names(input)).toEqual(["B", "A"])
  })
})

describe("indexKeyOf", () => {
  it("memakai huruf pertama dalam kapital", () => {
    expect(indexKeyOf("salmon")).toBe("S")
    expect(indexKeyOf("  tuna")).toBe("T")
  })

  it("melepas aksen supaya masuk ke huruf dasarnya", () => {
    expect(indexKeyOf("Éclair")).toBe("E")
  })

  it("mengumpulkan nama berawalan angka, simbol, atau kosong ke '#'", () => {
    expect(indexKeyOf("3 Kinds Roll")).toBe(NON_LETTER_KEY)
    expect(indexKeyOf("(New) Ebi")).toBe(NON_LETTER_KEY)
    expect(indexKeyOf("")).toBe(NON_LETTER_KEY)
  })
})

describe("indexKeysOf", () => {
  it("hanya berisi huruf yang punya menu, urut, tanpa duplikat, '#' paling depan", () => {
    const keys = indexKeysOf([{ menuname: "Tuna" }, { menuname: "salmon" }, { menuname: "Sake" }, { menuname: "7 Spice" }])

    expect(keys).toEqual([NON_LETTER_KEY, "S", "T"])
  })

  it("kosong untuk daftar kosong", () => {
    expect(indexKeysOf([])).toEqual([])
  })
})
