import { it, expect, vi } from "vitest"

const mocks = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock("@/lib/api/client", () => ({ default: { post: mocks.post } }))

import { closingCorrectionService } from "@/lib/api/services/closing-correction"

it("koreksi closing tidak masuk antrean offline", async () => {
  mocks.post.mockResolvedValue({ data: { data: { date: "2026-10-17" } } })
  const payload = { outletId: "o", date: "2026-10-17", reason: "Konfirmasi outlet", items: [] }

  await closingCorrectionService.apply(payload)

  expect(mocks.post).toHaveBeenCalledWith("/closing-reports/corrections", payload, { skipOfflineQueue: true })
})
