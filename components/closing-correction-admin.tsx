"use client"

import { useState } from "react"
import { Loader2, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { OutletSelector } from "@/components/outlet-selector"
import { useClosingCorrection } from "@/hooks/use-closing-correction"
import { useMenus } from "@/hooks/use-menus"
import { useToast } from "@/hooks/use-toast"
import { useOutlet } from "@/lib/outlet-context"
import { formatServerDateTime } from "@/lib/date-time"
import {
  getApiError,
  type ClosingCorrectionColor,
  type ClosingCorrectionDetail,
  type ClosingCorrectionPayload,
  type ClosingCorrectionRecord,
} from "@/lib/api"

const MIN_REASON = 10

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value)
}

function daysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString().split("T")[0]
}

function selisihOf(color: ClosingCorrectionColor): number {
  return color.menus.reduce((left, menu) => left - menu.adjustment - menu.compensation, color.posSold - color.sold)
}

/**
 * Layar admin "Koreksi Closing": membetulkan adjustment/compensation closing
 * yang sudah disubmit, lalu mengirimnya ulang ke BI sebagai pengganti.
 */
export function ClosingCorrectionAdmin() {
  const { selectedOutletId } = useOutlet()
  const [startDate, setStartDate] = useState(() => daysAgo(92))
  const [endDate, setEndDate] = useState(() => daysAgo(0))
  // Tanggal terpilih melekat ke outletnya — ganti outlet, pilihannya gugur.
  const [selection, setSelection] = useState<{ outletId: string; date: string } | null>(null)
  const date = selection && selection.outletId === selectedOutletId ? selection.date : null

  const { problems, isLoadingProblems, problemsError, detail, isLoadingDetail, detailError, apply, isApplying } =
    useClosingCorrection(selectedOutletId, { startDate, endDate }, date)

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Koreksi Closing</h1>
          <p className="text-muted-foreground mt-1">
            Closing yang sudah disubmit tetapi belum cocok dengan POS. Koreksi langsung dikirim ulang ke BI.
          </p>
        </div>
        <OutletSelector />
      </div>

      {!selectedOutletId ? (
        <Card>
          <CardContent className="pt-6 text-muted-foreground">Pilih outlet terlebih dahulu.</CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="space-y-4">
            <CardTitle className="text-lg">Closing yang perlu dikoreksi</CardTitle>
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1">
                <Label htmlFor="correction-start">Dari</Label>
                <Input id="correction-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="correction-end">Sampai</Label>
                <Input id="correction-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {isLoadingProblems ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-label="Memuat" />
            ) : problemsError ? (
              <p className="text-destructive">{getApiError(problemsError).message}</p>
            ) : problems.length === 0 ? (
              <p className="text-muted-foreground">Tidak ada closing yang selisih di rentang ini.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Selisih (POS − closing)</TableHead>
                    <TableHead className="w-28" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {problems.map((row) => (
                    <TableRow key={row.closingReportId}>
                      <TableCell className="font-medium">{row.date}</TableCell>
                      <TableCell>
                        {row.colors.map((c) => `${c.plateColorName ?? "?"} ${signed(c.selisih)}`).join(", ")}
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant={row.date === date ? "default" : "outline"}
                          onClick={() => setSelection({ outletId: selectedOutletId, date: row.date })}
                        >
                          Koreksi
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {date && isLoadingDetail && <Loader2 className="w-5 h-5 animate-spin" aria-label="Memuat rincian" />}
      {date && detailError && <p className="text-destructive">{getApiError(detailError).message}</p>}
      {date && detail && (
        <CorrectionForm
          // Setelah tersimpan, form dibangun ulang dari angka server.
          key={`${detail.closingReportId}-${detail.history.length}`}
          outletId={selectedOutletId}
          detail={detail}
          apply={apply}
          isApplying={isApplying}
        />
      )}
    </div>
  )
}

function CorrectionForm({
  outletId,
  detail,
  apply,
  isApplying,
}: {
  outletId: string
  detail: ClosingCorrectionDetail
  apply: (payload: ClosingCorrectionPayload) => Promise<ClosingCorrectionDetail>
  isApplying: boolean
}) {
  const { toast } = useToast()
  const { menus } = useMenus(outletId)
  const [colors, setColors] = useState(detail.colors)
  const [reason, setReason] = useState("")
  const [confirming, setConfirming] = useState(false)

  const original = new Map(
    detail.colors.flatMap((c) => c.menus.map((m) => [`${c.plateColorId}|${m.menuId}`, m] as const))
  )
  const changes = colors.flatMap((c) =>
    c.menus
      .filter((m) => {
        const before = original.get(`${c.plateColorId}|${m.menuId}`)
        return m.adjustment !== (before?.adjustment ?? 0) || m.compensation !== (before?.compensation ?? 0)
      })
      .map((m) => ({ color: c, menu: m }))
  )
  const unbalanced = colors.filter((c) => selisihOf(c) !== 0)
  const usedMenuIds = new Set(colors.flatMap((c) => c.menus.map((m) => m.menuId)))

  const blocker =
    unbalanced.length > 0
      ? `Masih ada selisih: ${unbalanced.map((c) => `${c.plateColorName} (${signed(selisihOf(c))})`).join(", ")}.`
      : changes.length === 0
        ? "Belum ada nilai yang diubah."
        : reason.trim().length < MIN_REASON
          ? `Isi alasan koreksi, minimal ${MIN_REASON} karakter.`
          : null

  const setValue = (colorId: string, menuId: string, field: "adjustment" | "compensation", value: number) =>
    setColors((prev) =>
      prev.map((c) =>
        c.plateColorId !== colorId
          ? c
          : { ...c, menus: c.menus.map((m) => (m.menuId === menuId ? { ...m, [field]: value } : m)) }
      )
    )

  const addMenu = (colorId: string, menuId: string) => {
    const menu = menus.find((m) => m.id === menuId)
    if (!menu) return
    setColors((prev) =>
      prev.map((c) =>
        c.plateColorId !== colorId
          ? c
          : {
              ...c,
              menus: [
                ...c.menus,
                { menuId, menuName: menu.menuname, produced: 0, sold: 0, waste: 0, adjustment: 0, compensation: 0 },
              ],
            }
      )
    )
  }

  const handleApply = async () => {
    try {
      const result = await apply({
        outletId,
        date: detail.date,
        reason: reason.trim(),
        items: changes.map(({ color, menu }) => ({
          plateColorId: color.plateColorId,
          menuId: menu.menuId,
          adjustment: menu.adjustment,
          compensation: menu.compensation,
        })),
      })
      const sent = result.history[0]?.publishStatus === "published"
      toast({
        title: sent ? "Koreksi terkirim ke BI" : "Koreksi tersimpan, belum terkirim",
        description: sent ? `Closing ${detail.date}` : "Akan dicoba ulang otomatis. Pantau di Kirim Ulang BI.",
        ...(sent ? {} : { variant: "destructive" as const }),
      })
    } catch (e) {
      toast({ title: "Koreksi ditolak", description: getApiError(e).message, variant: "destructive" })
    } finally {
      setConfirming(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Closing {detail.date}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {colors.map((color) => {
          const selisih = selisihOf(color)
          const recorded = detail.colors.find((c) => c.plateColorId === color.plateColorId)
          const sentAdjustment = recorded?.menus.reduce((sum, m) => sum + m.adjustment, 0)
          const sentCompensation = recorded?.menus.reduce((sum, m) => sum + m.compensation, 0)
          const neverSent =
            color.recordedAdjustment !== sentAdjustment || color.recordedCompensation !== sentCompensation
          const addable = menus.filter((m) => m.plateColorId === color.plateColorId && !usedMenuIds.has(m.id))

          return (
            <section key={color.plateColorId} aria-label={color.plateColorName} className="rounded-lg border p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <h2 className="font-semibold">{color.plateColorName}</h2>
                <span className="text-sm">POS {color.posSold}</span>
                <span className="text-sm">Sold {color.sold}</span>
                <span className={`text-sm font-semibold ${selisih === 0 ? "text-green-700" : "text-destructive"}`}>
                  Selisih {signed(selisih)}
                </span>
              </div>
              {neverSent && (
                <p className="text-sm text-amber-700">
                  Sales Input mencatat adjustment {signed(color.recordedAdjustment)}, compensation{" "}
                  {signed(color.recordedCompensation)} tanpa rincian menu, jadi belum pernah sampai ke BI.
                </p>
              )}
              {color.menus.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Menu</TableHead>
                      <TableHead className="text-right">Sold</TableHead>
                      <TableHead className="text-right">Waste</TableHead>
                      <TableHead className="w-32 text-center">Adjustment</TableHead>
                      <TableHead className="w-32 text-center">Compensation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {color.menus.map((menu) => (
                      <TableRow key={menu.menuId}>
                        <TableCell>{menu.menuName}</TableCell>
                        <TableCell className="text-right">{menu.sold}</TableCell>
                        <TableCell className="text-right">{menu.waste}</TableCell>
                        {(["adjustment", "compensation"] as const).map((field) => (
                          <TableCell key={field}>
                            <Input
                              type="number"
                              aria-label={`${field} ${menu.menuName}`}
                              className="h-8 w-24 text-center mx-auto"
                              value={menu[field] === 0 ? "" : menu[field]}
                              placeholder="0"
                              onChange={(e) =>
                                setValue(color.plateColorId, menu.menuId, field, Number.parseInt(e.target.value) || 0)
                              }
                            />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {addable.length > 0 && (
                <select
                  aria-label={`Tambah menu ${color.plateColorName}`}
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value=""
                  onChange={(e) => addMenu(color.plateColorId, e.target.value)}
                >
                  <option value="">+ Tambah menu yang tidak diproduksi hari itu…</option>
                  {addable.map((m) => (
                    <option key={m.id} value={m.id}>{m.menuname}</option>
                  ))}
                </select>
              )}
            </section>
          )
        })}

        <div className="space-y-1">
          <Label htmlFor="correction-reason">Alasan koreksi</Label>
          <Textarea id="correction-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Button disabled={blocker !== null || isApplying} onClick={() => setConfirming(true)}>
            <Send className="w-4 h-4 mr-2" aria-hidden />
            Simpan dan kirim ke BI
          </Button>
          {blocker && <p className="text-sm text-muted-foreground">{blocker}</p>}
        </div>

        {detail.history.length > 0 && <History rows={detail.history} />}
      </CardContent>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kirim koreksi closing {detail.date}?</DialogTitle>
            <DialogDescription>
              Angka closing yang sudah ditandatangani akan berubah, dan laporan di BI digantikan oleh koreksi ini.
            </DialogDescription>
          </DialogHeader>
          <ul className="text-sm list-disc pl-5">
            {changes.map(({ color, menu }) => (
              <li key={`${color.plateColorId}|${menu.menuId}`}>
                {color.plateColorName}, {menu.menuName}: adjustment {signed(menu.adjustment)}, compensation{" "}
                {signed(menu.compensation)}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={isApplying}>Batal</Button>
            <Button onClick={handleApply} disabled={isApplying}>
              {isApplying && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}
              Ya, kirim
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

const PUBLISH_LABEL: Record<string, string> = { published: "Terkirim ke BI", pending: "Menunggu", failed: "Gagal terkirim" }

function History({ rows }: { rows: ClosingCorrectionRecord[] }) {
  return (
    <div className="space-y-2">
      <h2 className="font-semibold">Riwayat koreksi</h2>
      {rows.map((row) => (
        <div key={row.id} className="rounded-md border p-3 text-sm">
          <p className="font-medium">
            #{row.sequence}, {row.createdByName ?? "—"}, {row.createdAt ? formatServerDateTime(row.createdAt) : "—"} (
            {row.publishStatus ? PUBLISH_LABEL[row.publishStatus] : "—"})
          </p>
          <p>{row.reason}</p>
          <ul className="text-muted-foreground">
            {row.changes.map((c) => (
              <li key={`${c.plateColorId}|${c.menuId}`}>
                {c.plateColorName}, {c.menuName}: adjustment {signed(c.adjustmentBefore)} → {signed(c.adjustmentAfter)},
                compensation {signed(c.compensationBefore)} → {signed(c.compensationAfter)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
