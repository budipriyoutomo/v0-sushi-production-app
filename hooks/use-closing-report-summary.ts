'use client'

import { useCallback, useState } from 'react'
import useSWR from 'swr'
import {
  closingReportService,
  type ClosingReportRangeParams,
  type ClosingReportSummary,
} from '@/lib/api'
import { outletScopedKey } from './use-outlet-scoped-key'
import { emptyArray } from '@/lib/empty'

const SUMMARY_KEY = '/closing-reports/summary'

/**
 * Data layar Closing Reports Summary: semua laporan dalam rentang (seluruh
 * halaman API, lihat `closingReportService.getAllInRange`) plus export Excel.
 *
 * `query` null = belum menekan "Get Data" → tidak fetch. Outlet kosong juga
 * tidak fetch (`outletScopedKey`). Rentang ikut jadi bagian key, jadi berganti
 * rentang tidak menampilkan hasil rentang sebelumnya dari cache.
 */
export function useClosingReportSummary(query: ClosingReportRangeParams | null) {
  const scoped = query ? outletScopedKey(SUMMARY_KEY, query.outletId) : null
  const key = scoped && query
    ? [...scoped, query.startDate, query.endDate, query.status ?? '']
    : null

  const { data, error, isLoading, isValidating, mutate } = useSWR<ClosingReportSummary[]>(
    key,
    () => closingReportService.getAllInRange(query as ClosingReportRangeParams),
    // Angka rekonsiliasi: muat hanya saat diminta, jangan diam-diam berganti.
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )

  const [isExporting, setIsExporting] = useState(false)

  /**
   * Unduh .xlsx untuk rentang yang sedang dimuat. URL objek dilepas setelah
   * klik supaya isi berkas tidak tertahan di memori tab.
   */
  const exportExcel = useCallback(async (): Promise<void> => {
    if (!query?.outletId) return

    setIsExporting(true)
    try {
      const { blob, filename } = await closingReportService.exportExcel(query)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = filename
      link.click()

      URL.revokeObjectURL(url)
    } finally {
      setIsExporting(false)
    }
  }, [query])

  return {
    reports: data ?? emptyArray<ClosingReportSummary>(),
    isLoaded: data !== undefined,
    isLoading: isLoading || isValidating,
    error,
    reload: mutate,
    exportExcel,
    isExporting,
  }
}
