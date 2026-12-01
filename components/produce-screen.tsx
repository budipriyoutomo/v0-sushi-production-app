"use client"

import { useMemo, useRef, useState } from "react"
import Image from "next/image"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PlateColorBadge } from "@/components/plate-color-badge"
import { OutletSelector } from "@/components/outlet-selector"
import { QuantityCalculator } from "@/components/quantity-calculator"
import { useOutlet } from "@/lib/outlet-context"
import { useMenus } from "@/hooks/use-menus"
import { usePlateColorsSortedByPrice } from "@/hooks/use-plate-colors"
import { useConveyorGroups } from "@/hooks/use-production"
import { getApiError } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import type { SushiMenu } from "@/lib/types"
import { Loader2 } from "lucide-react"
import { cn, formatRupiah, lowercase } from "@/lib/utils"
import { NON_LETTER_KEY, indexKeyOf, indexKeysOf, sortByMenuName } from "@/lib/menu-index"
import { useProducePrefsStore } from "@/stores/produce-prefs-store"

/** Sama dengan pemeriksaan di PlateColorBadge: hanya '#RRGGBB' yang dipercaya. */
function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())
}

export function ProduceScreen() {
  const { toast } = useToast()
  const { selectedOutletId } = useOutlet()
  const { menus, isLoading: menusLoading } = useMenus(selectedOutletId)
  const { plateColors, isLoading: plateColorsLoading } = usePlateColorsSortedByPrice(selectedOutletId)
  // Layar ini hanya butuh mutasinya, tapi hook-nya membawa serta cache SWR
  // conveyor — jadi ambil dari yang ter-group. Versi per-piring akan menarik
  // seluruh belt di layar yang tidak pernah menampilkannya, dan cache yang
  // disegarkan setelah produce pun cache yang salah.
  const { produceItem } = useConveyorGroups(selectedOutletId)
  const [producing, setProducing] = useState<string | null>(null)
  const storedColorId = useProducePrefsStore((s) => s.colorFilterByOutlet[selectedOutletId] ?? null)
  const setColorFilter = useProducePrefsStore((s) => s.setColorFilter)
  const recentMenuIds = useProducePrefsStore((s) => s.recentMenuIdsByOutlet[selectedOutletId])
  const pushRecentMenu = useProducePrefsStore((s) => s.pushRecentMenu)
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [selectedItem, setSelectedItem] = useState<SushiMenu | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const letterAnchors = useRef(new Map<string, HTMLButtonElement | null>())

  // Tanpa outlet tidak ada brand, dan tanpa brand tidak ada menu yang boleh
  // ditampilkan. Terjadi sebelum OutletProvider memilih outlet pertama, dan
  // menetap kalau `users.outlet` tidak cocok satu outlet aktif pun.
  const hasOutlet = Boolean(selectedOutletId)
  const isLoading = menusLoading || plateColorsLoading
  const isAnyProducing = producing !== null  

  const handleProduce = (sushi: SushiMenu) => {
    setSelectedItem(sushi)
    setCalculatorOpen(true)
  }

  const handleConfirmQuantity = async (quantity: number) => {
    if (!selectedItem) return
    if (producing !== null) return 
    
    setProducing(selectedItem.id)
    setCalculatorOpen(false)
    // Dicatat saat dikonfirmasi, bukan setelah server menjawab: produksi yang
    // gagal karena jaringan masuk antrean offline (dan request-nya tetap
    // menolak), padahal piringnya sungguh dibuat. Yang dicatat adalah niat staf.
    pushRecentMenu(selectedOutletId, selectedItem.id)

    try {
      await produceItem(selectedItem.id, quantity)
      toast({
        title: "Plates Produced",
        description: `Successfully produced ${quantity}x ${selectedItem.menuname} plates!`,
      })
    } catch (error) {
      const apiError = getApiError(error)
      toast({
        title: "Error",
        description: apiError.message,
        variant: "destructive",
      })
    } finally {
      setProducing(null)
      setSelectedItem(null)
    }
  }

  const handleCancelCalculator = () => {
    setCalculatorOpen(false)
    setSelectedItem(null)
  }

  const activePlateColors = useMemo(() => plateColors.filter((p) => p.isActive !== false), [plateColors])
  // Filter yang diingat hanya berlaku kalau warnanya masih ditawarkan — warna
  // yang dinonaktifkan sejak dipilih akan menyaring grid jadi kosong tanpa
  // tombol untuk melepasnya.
  const selectedColorId =
    storedColorId && activePlateColors.some((p) => p.id === storedColorId) ? storedColorId : null

  const sortedMenus = useMemo(() => sortByMenuName(menus), [menus])
  const filteredSushi = useMemo(
    () => (selectedColorId ? sortedMenus.filter((sushi) => sushi.plateColorId === selectedColorId) : sortedMenus),
    [sortedMenus, selectedColorId],
  )

  // Riwayat hanya menyimpan id. Yang tampil hanyalah id yang masih ada di
  // daftar menu outlet ini (menu nonaktif/terhapus hilang sendiri), dan
  // mengikuti filter warna yang sedang dipilih.
  const recentMenus = useMemo(() => {
    if (!recentMenuIds?.length) return []
    const byId = new Map(filteredSushi.map((m) => [m.id, m]))
    return recentMenuIds.flatMap((id) => byId.get(id) ?? [])
  }, [recentMenuIds, filteredSushi])

  const menuCountByColor = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of menus) counts.set(m.plateColorId, (counts.get(m.plateColorId) ?? 0) + 1)
    return counts
  }, [menus])

  // Indeks dihitung dari daftar yang sedang tampil, jadi ia ikut menyempit
  // saat filter warna dipilih — huruf yang tidak punya kartu tidak muncul.
  const indexKeys = useMemo(() => indexKeysOf(filteredSushi), [filteredSushi])
  const firstIdByKey = useMemo(() => {
    const first = new Map<string, string>()
    for (const m of filteredSushi) {
      const key = indexKeyOf(m.menuname)
      if (!first.has(key)) first.set(key, m.id)
    }
    return first
  }, [filteredSushi])

  const jumpTo = (key: string) => {
    setActiveKey(key)
    letterAnchors.current.get(key)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const selectColor = (colorId: string | null) => {
    setColorFilter(selectedOutletId, colorId)
    setActiveKey(null)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold">Produce Sushi</h1>
          <p className="text-muted-foreground mt-1">Tap a menu card to produce</p>
        </div>
        <OutletSelector />
      </div>

      {!hasOutlet ? (
        <Card>
          <CardContent className="p-12 text-center space-y-2">
            <p className="text-lg font-medium">Belum ada outlet terpilih</p>
            <p className="text-muted-foreground">
              Menu dan harga menempel ke brand outlet, jadi tidak ada yang bisa ditampilkan sampai
              outlet dipilih. Kalau daftar outlet kosong, akses outlet akun ini belum diatur.
            </p>
          </CardContent>
        </Card>
      ) : (
      <>
      {/* Filter by Plate Color — target sentuh besar, bulatan warna asli */}
      <div className="flex gap-2 flex-wrap">
        <Button
          variant={selectedColorId === null ? "default" : "outline"}
          onClick={() => selectColor(null)}
          className="h-12 min-w-24 px-5 text-base"
        >
          All Colors
          <span className="ml-1 tabular-nums opacity-70">({menus.length})</span>
        </Button>
        {activePlateColors.map((plate) => (
          <Button
            key={plate.id}
            variant={selectedColorId === plate.id ? "default" : "outline"}
            onClick={() => selectColor(plate.id)}
            className="h-12 min-w-24 px-4 text-base capitalize gap-2"
          >
            <span
              aria-hidden="true"
              data-testid="plate-swatch"
              className={cn(
                "size-6 shrink-0 rounded-full border-2 border-black/15 shadow-inner",
                !isHexColor(plate.colorHex) && "bg-muted",
              )}
              style={isHexColor(plate.colorHex) ? { backgroundColor: plate.colorHex } : undefined}
            />
            {plate.platename}
            <span className="tabular-nums opacity-70">({menuCountByColor.get(plate.id) ?? 0})</span>
          </Button>
        ))}
      </div>

      {/* Sushi Grid + indeks huruf */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
      <>
      {/* Terakhir dibuat — menu yang sama dibuat berulang dalam satu shift */}
      {recentMenus.length > 0 && (
        <section aria-labelledby="recent-menus-heading" className="space-y-2">
          <h2 id="recent-menus-heading" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Recently made
          </h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {recentMenus.map((sushi) => (
              <button
                key={sushi.id}
                type="button"
                aria-label={`Recent ${sushi.menuname}`}
                onClick={() => handleProduce(sushi)}
                disabled={isAnyProducing}
                className="flex h-14 min-w-36 max-w-52 shrink-0 items-center gap-2 rounded-xl border bg-card px-3 text-left shadow-sm select-none touch-manipulation transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                <PlateColorBadge color={lowercase(sushi.plateColorName) || "white"} className="shrink-0" />
                <span className="line-clamp-2 text-sm font-semibold leading-tight">{sushi.menuname}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex gap-3">
        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {filteredSushi.map((sushi) => {
            const isProducing = producing === sushi.id
            const key = indexKeyOf(sushi.menuname)
            const isFirstOfKey = firstIdByKey.get(key) === sushi.id

            return (
              // Seluruh kartu adalah tombolnya. Tombol "Make" lama hanya 32px
              // tingginya — dengan tangan basah atau bersarung, terlalu mudah
              // meleset ke bagian kartu yang tidak melakukan apa-apa.
              <button
                key={sushi.id}
                type="button"
                ref={isFirstOfKey ? (el) => { letterAnchors.current.set(key, el) } : undefined}
                data-index-key={isFirstOfKey ? key : undefined}
                aria-label={`${isProducing ? "Producing" : "Make"} ${sushi.menuname}`}
                onClick={() => handleProduce(sushi)}
                disabled={isAnyProducing}
                className="relative h-44 scroll-mt-28 overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-transform select-none touch-manipulation active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sushi.image && (
                  <Image
                    src={sushi.image}
                    alt=""
                    fill
                    className="object-cover"
                  />
                )}

                {/* DARK GRADIENT OVERLAY */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

                {/* CONTENT OVER IMAGE */}
                <div className="absolute inset-0 p-3 flex flex-col justify-between text-white">
                  <div className="flex justify-between items-start">
                    <PlateColorBadge color={lowercase(sushi.plateColorName) || "white"} />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold leading-tight line-clamp-2">
                      {sushi.menuname}
                    </h3>

                    <div className="text-xs opacity-90 mt-1">
                      ⏱ {sushi.shelfLife}m • {formatRupiah(sushi.price)}
                    </div>

                    {/* Penanda visual saja — yang disentuh adalah kartunya. */}
                    <span
                      aria-hidden="true"
                      className="mt-2 flex h-8 w-full items-center justify-center rounded-md bg-white text-xs font-medium text-black"
                    >
                      {isProducing ? "Producing..." : "Make"}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {indexKeys.length > 1 && (
          <nav
            aria-label="Indeks huruf"
            className="sticky top-24 self-start flex w-12 shrink-0 flex-col overflow-y-auto rounded-full bg-secondary/60 py-1 max-h-[calc(100dvh-7rem)]"
          >
            {indexKeys.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={key === NON_LETTER_KEY ? "Lompat ke menu berawalan angka" : `Lompat ke huruf ${key}`}
                aria-pressed={activeKey === key}
                onClick={() => jumpTo(key)}
                className={cn(
                  "flex min-h-10 flex-1 items-center justify-center rounded-full text-base font-bold select-none touch-manipulation",
                  activeKey === key ? "bg-primary text-primary-foreground" : "text-foreground active:bg-primary/20",
                )}
              >
                {key}
              </button>
            ))}
          </nav>
        )}
      </div>
      </>
      )}

      {filteredSushi.length === 0 && !isLoading && (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No items available for this color</p>
        </div>
      )}

      </>
      )}

      {/* Quantity Calculator */}
      {selectedItem && (
        <QuantityCalculator
          open={calculatorOpen}
          item={selectedItem}
          onConfirm={handleConfirmQuantity}
          onCancel={handleCancelCalculator}
          isLoading={producing !== null}
        />
      )}
    </div>
  )
}
