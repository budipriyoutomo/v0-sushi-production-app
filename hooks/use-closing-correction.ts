'use client'

import { useCallback, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import {
  closingCorrectionService,
  type ClosingCorrectionDetail,
  type ClosingCorrectionPayload,
  type ClosingProblem,
} from '@/lib/api'
import { outletScopedKey } from './use-outlet-scoped-key'
import { emptyArray } from '@/lib/empty'

const KEY = '/closing-reports/corrections'

/**
 * Closing bermasalah satu outlet dalam rentang, dan rincian satu tanggalnya.
 * Outlet atau tanggal kosong → tidak fetch.
 */
export function useClosingCorrection(
  outletId: string | null | undefined,
  range: { startDate: string; endDate: string },
  date: string | null
) {
  const { mutate: mutateGlobal } = useSWRConfig()
  const scoped = outletScopedKey(KEY, outletId ?? null)
  const { startDate, endDate } = range

  const problems = useSWR<ClosingProblem[]>(
    scoped && startDate && endDate ? [...scoped, 'problems', startDate, endDate] : null,
    () => closingCorrectionService.problems({ outletId: outletId as string, startDate, endDate })
  )

  const detail = useSWR<ClosingCorrectionDetail>(scoped && date ? [...scoped, 'detail', date] : null, () =>
    closingCorrectionService.detail(outletId as string, date as string)
  )

  const [isApplying, setIsApplying] = useState(false)

  const apply = useCallback(
    async (payload: ClosingCorrectionPayload): Promise<ClosingCorrectionDetail> => {
      setIsApplying(true)
      try {
        const result = await closingCorrectionService.apply(payload)
        // Angka laporan berubah — layar closing report, sales, dan report ikut basi.
        await mutateGlobal((key) => /\/(closing-reports|sales|reports)/.test(String(key)))
        return result
      } finally {
        setIsApplying(false)
      }
    },
    [mutateGlobal]
  )

  return {
    problems: problems.data ?? emptyArray<ClosingProblem>(),
    isLoadingProblems: problems.isLoading,
    problemsError: problems.error,
    detail: detail.data ?? null,
    isLoadingDetail: detail.isLoading,
    detailError: detail.error,
    apply,
    isApplying,
  }
}
