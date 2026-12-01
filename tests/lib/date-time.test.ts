import { describe, expect, it } from "vitest"
import { formatServerDateTime, formatServerTime, parseServerDateTime } from "@/lib/date-time"

// Test berjalan di Asia/Jakarta (vitest.config.mts).
describe("lib/date-time", () => {
  it("menampilkan waktu ISO UTC sebagai jam WIB", () => {
    // Waste dicatat 10:11 WIB, dulu tampil 03:11:54.
    expect(formatServerTime("2026-11-27T03:11:54+00:00")).toBe("10:11:54")
    expect(formatServerTime("2026-11-27T03:11:54.000000Z")).toBe("10:11:54")
  })

  it("menganggap string tanpa offset sebagai UTC, bukan jam lokal", () => {
    // Bentuk lama `toDateTimeString()` dari Sales Draft.
    expect(formatServerDateTime("2026-11-27 03:38:08")).toBe("27/11/2026 10:38")
    expect(parseServerDateTime("2026-11-27 03:38:08")?.toISOString()).toBe("2026-11-27T03:38:08.000Z")
  })

  it("tetap menghormati offset non-UTC", () => {
    expect(formatServerTime("2026-11-27T10:11:54+07:00")).toBe("10:11:54")
  })

  it("mengembalikan nilai apa adanya kalau tidak bisa diurai", () => {
    expect(formatServerTime("bukan waktu")).toBe("bukan waktu")
    expect(formatServerTime(null)).toBe("-")
    expect(formatServerDateTime("")).toBe("-")
  })
})
