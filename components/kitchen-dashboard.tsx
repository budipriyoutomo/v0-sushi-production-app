"use client"

import { Card, CardContent } from "@/components/ui/card"
import { PlateColorBadge, type PlateColor } from "@/components/plate-color-badge"
import { StatusIndicator, type Status } from "@/components/status-indicator"
import { OutletSelector } from "@/components/outlet-selector"
import { useOutlet } from "@/lib/outlet-context"
import { useProductionStats } from "@/hooks/use-production"
import { usePlateColorsSortedByPrice } from "@/hooks/use-plate-colors"
import { cn, lowercase } from "@/lib/utils"
import { Loader2 } from "lucide-react"
 
const plateColorBg: Record<PlateColor, string> = {
  white: "bg-gray-50 border-gray-200",
  blue: "bg-blue-50 border-blue-200",
  pink: "bg-pink-50 border-pink-200",
  black: "bg-zinc-100 border-zinc-300",
  red: "bg-red-50 border-red-200",
  gold: "bg-yellow-50 border-yellow-300",
  "choco motive": "bg-amber-50 border-amber-300",
  yellow: "bg-yellow-50 border-yellow-200",
  silver: "bg-gray-200 border-gray-400",
}

export function KitchenDashboard() {
  const { selectedOutletId, isLoading: outletsLoading } = useOutlet()
  const { stats, isLoading } = useProductionStats(selectedOutletId)
  const { plateColors } = usePlateColorsSortedByPrice(selectedOutletId)

  // ✅ O(1) lookup (no more find in loop)
  const priceMap = Object.fromEntries(
    plateColors.map((pc) => [lowercase(pc.platename), pc.price])
  )
  
const getStatus = (
  produced: number,
  target: number,
  expiringSoon: number
): Status => {
  if (target === 0) return "good"

  const percentage = (produced / target) * 100
  const expiringRatio = produced > 0 ? (expiringSoon / produced) * 100 : 0

  // 🔥 Critical
  if (expiringSoon >= 5 || expiringRatio > 30) return "critical"

  // ⚠️ Warning
  if (percentage < 80 || percentage > 120 || expiringSoon > 2) return "warning"

  // ✅ Good
  return "good"
}

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold">
            Kitchen Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">
            Production overview by plate color
          </p>
        </div>
        <OutletSelector />
      </div>

      {/* Content */}
      {outletsLoading || isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : !selectedOutletId ? (
        <div className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          Tidak ada outlet aktif yang bisa dipakai untuk dashboard ini.
        </div>
      ) : stats.length === 0 ? (
        <div className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          Data statistik kitchen belum tersedia untuk outlet ini.
        </div>
      ) : (
        <>
          {/* Summary Card - Total Produce vs Total Target */}
          {(() => {
            const totalProduced = stats.reduce((sum, s) => sum + s.produced, 0)
            const totalTarget = stats.reduce((sum, s) => sum + s.targetToday, 0)
            // Target 0 berarti Production Plan hari ini belum diisi, bukan
            // dapur gagal mencapai target. Dulu tampil "20 / 0 plates" dengan
            // 0.0% merah.
            const hasTarget = totalTarget > 0
            const percentage = hasTarget ? (totalProduced / totalTarget) * 100 : 0
            const isOverTarget = percentage > 100
            const isUnderTarget = percentage < 80

            if (!hasTarget) {
              return (
                <Card className="border-2 border-dashed border-muted-foreground/20 bg-muted/30">
                  <CardContent className="p-4 md:p-6">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-muted-foreground">Total Production Progress</p>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl md:text-4xl font-bold">{totalProduced}</span>
                          <span className="text-sm text-muted-foreground">plates</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-lg md:text-xl font-semibold text-muted-foreground">Target belum diisi</p>
                        <p className="text-xs text-muted-foreground">Isi Production Plan untuk melihat progres.</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            }

            return (
              <Card className="border-2 border-primary/20 bg-primary/5">
                <CardContent className="p-4 md:p-6">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">Total Production Progress</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl md:text-4xl font-bold">{totalProduced}</span>
                        <span className="text-xl text-muted-foreground">/</span>
                        <span className="text-xl md:text-2xl text-muted-foreground">{totalTarget}</span>
                        <span className="text-sm text-muted-foreground">plates</span>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-4">
                      {/* Progress Bar */}
                      <div className="flex-1 md:w-48">
                        <div className="h-3 w-full bg-muted rounded-full overflow-hidden">
                          <div 
                            className={cn(
                              "h-full rounded-full transition-all duration-500",
                              isOverTarget ? "bg-amber-500" : isUnderTarget ? "bg-red-500" : "bg-green-500"
                            )}
                            style={{ width: `${Math.min(percentage, 100)}%` }}
                          />
                        </div>
                      </div>
                      
                      {/* Percentage */}
                      <div className={cn(
                        "text-2xl md:text-3xl font-bold min-w-[80px] text-right",
                        isOverTarget ? "text-amber-600" : isUnderTarget ? "text-red-600" : "text-green-600"
                      )}>
                        {percentage.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })()}
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {[...stats]
            .sort((a, b) => {
              const priceA = priceMap[lowercase(a.plateColor)] || 0
              const priceB = priceMap[lowercase(b.plateColor)] || 0
              return priceA - priceB
            })
            .map((stat) => {
              const color = lowercase(stat.plateColor) as PlateColor

              const status = getStatus(
                stat.produced,
                stat.targetToday,
                stat.expiringSoon
              )

              return (
                <Card
                  key={stat.plateColor}
                  className={cn(
                    "border-2",
                    plateColorBg[color] || "bg-gray-50 border-gray-200"
                  )}
                >
                  <CardContent className="p-3 md:p-4">
                    {/* Header */}
                    <div className="flex items-center justify-between mb-3">
                      <PlateColorBadge
                        color={color}
                        className="text-xs px-2 py-0.5"
                      />
                      <StatusIndicator status={status} />
                    </div>

                    {/* Stats */}
                    <div className="space-y-2">
                      <StatRow label="Target" value={stat.targetToday} />
                      <StatRow label="Produced" value={stat.produced} />
                      <StatRow label="Sold" value={stat.sold} />
                      <StatRow label="Waste" value={stat.waste} />

                      <StatRow
                        label="Expired"
                        value={stat.expiringSoon}
                        className={cn({
                          "text-red-600": stat.expiringSoon > 5,
                          "text-amber-600":
                            stat.expiringSoon > 2 &&
                            stat.expiringSoon <= 5,
                        })}
                      />
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

// ✅ reusable component (biar clean)
function StatRow({
  label,
  value,
  className,
}: {
  label: string
  value: number
  className?: string
}) {
  return (
    <div className="flex justify-between items-baseline">
      <p className="text-muted-foreground font-medium text-sm">{label}</p>
      <p className={cn("text-xl md:text-2xl font-bold", className)}>
        {value}
      </p>
    </div>
  )
}
