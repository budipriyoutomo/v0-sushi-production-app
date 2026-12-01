/**
 * Urutan dan indeks huruf untuk daftar menu di layar dapur.
 *
 * Backend tidak mengurutkan daftar menu kecuali diminta, jadi tanpa ini urutan
 * kartu mengikuti apa pun yang dikembalikan PostgreSQL — dan bisa bergeser
 * setelah sebuah menu di-update. Staf dapur menghafal posisi kartu; posisi
 * yang melompat sama saja dengan menyembunyikan menunya.
 */

/** Wadah untuk nama yang tidak diawali huruf (angka, simbol, kosong). */
export const NON_LETTER_KEY = "#"

const collator = new Intl.Collator("id", { sensitivity: "base", numeric: true })

/**
 * A→Z, tanpa membedakan huruf besar-kecil, dan angka diurutkan sebagai angka
 * ("Roll 2" sebelum "Roll 10"). Tidak mengubah array masukan.
 */
export function sortByMenuName<T extends { menuname: string }>(menus: readonly T[]): T[] {
  return [...menus].sort((a, b) => collator.compare(a.menuname.trim(), b.menuname.trim()))
}

/**
 * Huruf indeks sebuah nama: huruf pertama A–Z dalam kapital, atau `#` kalau
 * nama diawali angka/simbol. Aksen dilepas dulu supaya "Éclair" masuk ke E.
 */
export function indexKeyOf(name: string): string {
  const first = name.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase()
  return /^[A-Z]$/.test(first) ? first : NON_LETTER_KEY
}

/**
 * Huruf yang benar-benar punya menu, dalam urutan tampil (`#` paling depan,
 * mengikuti posisi angka di hasil `sortByMenuName`). Hanya huruf yang berisi
 * yang ditampilkan: di layar sentuh, setiap huruf kosong adalah target yang
 * memakan ruang dan tidak melakukan apa-apa.
 */
export function indexKeysOf(menus: readonly { menuname: string }[]): string[] {
  const keys = new Set(menus.map((m) => indexKeyOf(m.menuname)))
  return [...keys].sort((a, b) => {
    if (a === NON_LETTER_KEY) return -1
    if (b === NON_LETTER_KEY) return 1
    return a.localeCompare(b)
  })
}
