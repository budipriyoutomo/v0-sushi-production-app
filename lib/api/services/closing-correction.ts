import apiClient from '../client'
import type { ClosingReportPublishStatus } from './closing-report'

/**
 * Koreksi closing report yang sudah disubmit. Hanya admin — server menjaganya
 * dengan `role:admin` + `module:admin`, dan semua aturannya hidup di
 * `ClosingReportCorrectionService`.
 */

export interface ClosingProblem {
  closingReportId: string
  date: string
  colors: {
    plateColorId: string
    plateColorName: string | null
    selisih: number
    /** Penyesuaian diisi per warna tanpa rincian menu, jadi terkirim 0 ke BI. */
    unexplained: boolean
  }[]
}

export interface ClosingCorrectionMenu {
  menuId: string
  menuName: string
  produced: number
  sold: number
  waste: number
  adjustment: number
  compensation: number
}

export interface ClosingCorrectionColor {
  plateColorId: string
  plateColorName: string
  /** Data POS terbaru, bukan angka saat submit. */
  posSold: number
  sold: number
  waste: number
  recordedAdjustment: number
  recordedCompensation: number
  selisih: number
  menus: ClosingCorrectionMenu[]
}

export interface ClosingCorrectionRecord {
  id: string
  sequence: number
  reason: string
  messageId: string
  publishStatus: ClosingReportPublishStatus | null
  createdByName: string | null
  createdAt: string | null
  changes: {
    plateColorId: string
    plateColorName: string
    menuId: string
    menuName: string
    adjustmentBefore: number
    adjustmentAfter: number
    compensationBefore: number
    compensationAfter: number
  }[]
}

export interface ClosingCorrectionDetail {
  closingReportId: string
  date: string
  colors: ClosingCorrectionColor[]
  history: ClosingCorrectionRecord[]
}

export interface ClosingCorrectionPayload {
  outletId: string
  date: string
  reason: string
  items: { plateColorId: string; menuId: string; adjustment: number; compensation: number }[]
}

class ClosingCorrectionService {
  private endpoint = '/closing-reports/corrections'

  async problems(params: { outletId: string; startDate: string; endDate: string }): Promise<ClosingProblem[]> {
    const response = await apiClient.get<{ data: ClosingProblem[] }>(this.endpoint, { params })
    return response.data.data
  }

  async detail(outletId: string, date: string): Promise<ClosingCorrectionDetail> {
    const response = await apiClient.get<{ data: ClosingCorrectionDetail }>(`${this.endpoint}/detail`, {
      params: { outletId, date },
    })
    return response.data.data
  }

  /**
   * Tidak masuk antrean offline: koreksi mengirim pesan ke BI, dan admin harus
   * melihat hasilnya — bukan diputar diam-diam saat jaringan kembali.
   */
  async apply(payload: ClosingCorrectionPayload): Promise<ClosingCorrectionDetail> {
    const response = await apiClient.post<{ data: ClosingCorrectionDetail }>(this.endpoint, payload, {
      skipOfflineQueue: true,
    })
    return response.data.data
  }
}

export const closingCorrectionService = new ClosingCorrectionService()
