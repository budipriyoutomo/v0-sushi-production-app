'use client'

import React, { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { OutletSelector } from '@/components/outlet-selector'
import { useToast } from '@/hooks/use-toast'
import { useOutlet } from '@/lib/outlet-context'
import { useMenus } from '@/hooks/use-menus'
import { reportsService, salesService, getApiError, type POSData, type ProductionMenuDetailItem, type SalesDraft } from '@/lib/api'
import {
  computeSelisih,
  clearSalesDetails,
  detailsExplainEntry,
  readSalesDetails,
  salesDetailKey,
  type StoredMenuDetail,
} from '@/lib/sales-reconciliation'
import type { PlateColor } from '@/components/plate-color-badge'
import { PlateColorBadge } from '@/components/plate-color-badge'
import { formatServerDateTime } from '@/lib/date-time'
import { Textarea } from '@/components/ui/textarea'
import { Pencil, AlertCircle, CheckCircle, Download, Loader2, Save, FileText, MessageSquare, MessageSquarePlus } from 'lucide-react'

interface SalesEntry {
  id: string
  plateColorId: string
  plateColorName: string
  posSold: number
  productionSold: number
  productionWaste: number
  adjustment: number
  compensation: number
  selisih: number
}

export function SalesInput() {
  const { toast } = useToast()
  const { selectedOutletId } = useOutlet()
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date()
    return today.toISOString().split('T')[0]
  })

  // Entri selalu milik satu outlet + tanggal: yang aktif saat entri itu dimuat.
  // Kalau pilihan berganti, entri tidak ditampilkan — dan karena itu tidak bisa
  // ter-submit ke outlet/tanggal lain. Respons POS yang datang setelah operator
  // pindah tanggal juga tertahan di scope lamanya.
  const currentScope = `${selectedOutletId}|${selectedDate}`
  const [entriesState, setEntriesState] = useState<{ scope: string; entries: SalesEntry[] }>({
    scope: '',
    entries: [],
  })
  const salesEntries = entriesState.scope === currentScope ? entriesState.entries : []
  const setSalesEntries = (update: (prev: SalesEntry[]) => SalesEntry[]) =>
    setEntriesState((prev) => ({ ...prev, entries: update(prev.entries) }))
  const [isLoadingPOS, setIsLoadingPOS] = useState(false)
  const [detailDialogOpen, setDetailDialogOpen] = useState(false)
  const [selectedEntryDetail, setSelectedEntryDetail] = useState<SalesEntry | null>(null)
  const [productionDetail, setProductionDetail] = useState<ProductionMenuDetailItem[] | null>(null)
  const [editableDetail, setEditableDetail] = useState<ProductionMenuDetailItem[] | null>(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)

  // Menu yang bisa ditambahkan manual di dialog rincian: warna yang terjual di
  // POS tapi tidak diproduksi hari itu tidak punya baris menu, padahal
  // penyesuaiannya harus menempel ke sebuah menu supaya sampai ke BI.
  const { menus } = useMenus(selectedOutletId)
  const addableMenus = editableDetail
    ? menus.filter(
        (menu) =>
          menu.plateColorId === selectedEntryDetail?.plateColorId &&
          !editableDetail.some((item) => item.menuId === menu.id)
      )
    : []

  // Sales Draft Dialog state
  const [draftDialogOpen, setDraftDialogOpen] = useState(false)
  const [salesDrafts, setSalesDrafts] = useState<SalesDraft[]>([])
  const [isLoadingDrafts, setIsLoadingDrafts] = useState(false)
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null)

  // Get Sales Drafts from API
  const handleGetSalesDrafts = async () => {
    // Daftar sales wajib satu outlet — tanpa outlet, server menolak (422).
    if (!selectedOutletId) {
      toast({
        title: 'Error',
        description: 'Please select an outlet first',
        variant: 'destructive',
      })
      return
    }

    setDraftDialogOpen(true)
    setIsLoadingDrafts(true)
    try {
      const drafts = await salesService.getAll({
        outletId: selectedOutletId,
        date: selectedDate,
        status: 'draft',
      })
      setSalesDrafts(drafts)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to fetch sales drafts',
        variant: 'destructive',
      })
    } finally {
      setIsLoadingDrafts(false)
    }
  }

  // View draft detail - data already in draft.items
  const handleViewDraft = (draft: SalesDraft) => {
    if (expandedDraftId === draft.id) {
      setExpandedDraftId(null)
      return
    }
    setExpandedDraftId(draft.id)
  }

  // Load draft into current form
  const handleLoadDraft = (draft: SalesDraft) => {
    if (draft.items && draft.items.length > 0) {
      const entries: SalesEntry[] = draft.items.map((item, index) => ({
        id: `${draft.id}-${index}`,
        // `platecolor` adalah nama warna. Dulu dipakai juga sebagai id, jadi
        // draft yang dibuka ulang mengirim "Blue" sebagai plate_color_id.
        plateColorId: item.plate_color_id,
        plateColorName: item.platecolor,
        posSold: item.pos,
        productionSold: item.sold,
        productionWaste: item.waste,
        adjustment: item.adjustment,
        compensation: item.compensation,
        selisih: item.selisih,
      }))

      // Rincian per menu ikut dipulihkan ke localStorage — dari sanalah
      // Save Draft/Submit membacanya. Tanpa ini, menyimpan draft yang dibuka
      // ulang mengirim item tanpa `details`, dan server menghapus rinciannya.
      clearSalesDetails(selectedOutletId, draft.date)
      draft.items.forEach((item) => {
        if (!item.details?.length) return
        localStorage.setItem(
          salesDetailKey(selectedOutletId, draft.date, item.plate_color_id),
          JSON.stringify({
            plateColorId: item.plate_color_id,
            plateColorName: item.platecolor,
            outletId: selectedOutletId,
            date: draft.date,
            totalAdjustment: item.adjustment,
            totalCompensation: item.compensation,
            menuDetails: item.details.map((d): StoredMenuDetail => ({
              menuId: d.menu_id,
              menuName: d.menu_name,
              totalProduced: d.total_produced,
              totalSold: d.total_sold,
              totalWasted: d.total_wasted,
              adjustment: d.adjustment,
              compensation: d.compensation,
            })),
            savedAt: new Date().toISOString(),
          })
        )
      })

      setEntriesState({ scope: `${selectedOutletId}|${draft.date}`, entries })
      setSelectedDate(draft.date)
      setDraftDialogOpen(false)
      toast({
        title: 'Draft Loaded',
        description: `Loaded draft from ${draft.date} with ${entries.length} entries`,
      })
    } else {
      toast({
        title: 'Error',
        description: 'Draft has no items',
        variant: 'destructive',
      })
    }
  }

  // Get POS data from API
  const handleGetPOSData = async () => {
    if (!selectedOutletId) {
      toast({
        title: 'Error',
        description: 'Please select an outlet first',
        variant: 'destructive',
      })
      return
    }

    const outletId = selectedOutletId
    const date = selectedDate

    setIsLoadingPOS(true)
    try {
      const posData = await reportsService.getPOSData(outletId, date)

      // Convert POS data to sales entries
      const newEntries: SalesEntry[] = posData.map((pos: POSData) => ({
        id: pos.plateColorId,
        plateColorId: pos.plateColorId,
        plateColorName: pos.plateColorName,
        posSold: pos.posSold,
        productionSold: pos.productionSold,
        productionWaste: pos.productionWaste ?? 0,
        adjustment: 0,
        compensation: 0,
        selisih: computeSelisih(pos.posSold, pos.productionSold, 0, 0),
      }))

      // Entri kembali ke adjustment 0, jadi rincian per menu yang tersimpan
      // untuk tanggal ini sudah tidak berlaku.
      clearSalesDetails(outletId, date)
      setEntriesState({ scope: `${outletId}|${date}`, entries: newEntries })
      toast({
        title: 'Success',
        description: `Loaded ${posData.length} entries from POS`,
      })
    } catch (error) {
      const apiError = getApiError(error)
      toast({
        title: 'Error',
        description: apiError.message || 'Failed to fetch POS data',
        variant: 'destructive',
      })
    } finally {
      setIsLoadingPOS(false)
    }
  }

  const handleAdjustmentChange = (id: string, value: number) => {
    setSalesEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== id) return entry
        const selisih = computeSelisih(entry.posSold, entry.productionSold, value, entry.compensation)
        return { ...entry, adjustment: value, selisih }
      })
    )
  }

  const handleCompensationChange = (id: string, value: number) => {
    setSalesEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== id) return entry
        const selisih = computeSelisih(entry.posSold, entry.productionSold, entry.adjustment, value)
        return { ...entry, compensation: value, selisih }
      })
    )
  }

  const handleOpenDetail = async (entry: SalesEntry) => {
    setSelectedEntryDetail(entry)
    setProductionDetail(null)
    setEditableDetail(null)
    setDetailDialogOpen(true)

    if (!selectedOutletId) return

    setIsLoadingDetail(true)
    try {
      const detail = await reportsService.getProductionMenuDetail(
        selectedOutletId,
        selectedDate,
        entry.plateColorId
      )
      setProductionDetail(detail)
      // Nilai yang sudah disimpan (dari dialog ini atau dari draft yang
      // dibuka ulang) menang atas nol dari server — kalau tidak, membuka
      // dialog lalu menekan Save menimpa rincian dengan nol.
      const storedDetails = readSalesDetails(selectedOutletId, selectedDate, entry.plateColorId)
      const stored = new Map(storedDetails.map((d) => [d.menuId, d]))
      // Menu yang ditambahkan manual tidak ada di data produksi, jadi harus
      // dibawa dari simpanan — kalau tidak, penyesuaiannya hilang saat dibuka.
      const addedManually = storedDetails.filter(
        (d) => d.totalProduced === 0 && !detail.some((item) => item.menuId === d.menuId)
      )
      setEditableDetail([
        ...detail.map(item => ({
          ...item,
          adjustment: stored.get(item.menuId)?.adjustment ?? (item.adjustment || 0),
          compensation: stored.get(item.menuId)?.compensation ?? (item.compensation || 0),
        })),
        ...addedManually,
      ])
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to load production detail',
        variant: 'destructive',
      })
    } finally {
      setIsLoadingDetail(false)
    }
  }

  const handleAddMenu = (menuId: string) => {
    const menu = addableMenus.find((m) => m.id === menuId)
    if (!menu) return
    setEditableDetail((prev) => [
      ...(prev ?? []),
      {
        menuId: menu.id,
        menuName: menu.menuname,
        totalProduced: 0,
        totalSold: 0,
        totalWasted: 0,
        adjustment: 0,
        compensation: 0,
      },
    ])
  }

  // Handle adjustment change in detail dialog
  const handleDetailAdjustmentChange = (menuId: string, value: number) => {
    setEditableDetail(prev => 
      prev?.map(item => 
        item.menuId === menuId ? { ...item, adjustment: value } : item
      ) || null
    )
  }

  // Handle compensation change in detail dialog
  const handleDetailCompensationChange = (menuId: string, value: number) => {
    setEditableDetail(prev => 
      prev?.map(item => 
        item.menuId === menuId ? { ...item, compensation: value } : item
      ) || null
    )
  }

  // Compensation note state (per menuId)
  const [compensationNotes, setCompensationNotes] = useState<Record<string, string>>({})
  const [noteDialogOpen, setNoteDialogOpen] = useState(false)
  const [noteTarget, setNoteTarget] = useState<{ menuId: string; menuName: string } | null>(null)
  const [noteValue, setNoteValue] = useState('')

  const handleOpenNoteDialog = (menuId: string, menuName: string) => {
    setNoteTarget({ menuId, menuName })
    setNoteValue(compensationNotes[menuId] ?? '')
    setNoteDialogOpen(true)
  }

  const handleSaveNote = () => {
    if (!noteTarget) return
    setCompensationNotes(prev => ({ ...prev, [noteTarget.menuId]: noteValue }))
    setNoteDialogOpen(false)
    setNoteTarget(null)
  }

  // Save detail totals to parent entry and localStorage
  const handleSaveDetailToParent = () => {
    if (!selectedEntryDetail || !editableDetail || !selectedOutletId) return

    const totalAdjustment = editableDetail.reduce((sum, item) => sum + (item.adjustment || 0), 0)
    const totalCompensation = editableDetail.reduce((sum, item) => sum + (item.compensation || 0), 0)

    // Update the parent entry with totals from detail
    handleAdjustmentChange(selectedEntryDetail.id, totalAdjustment)
    handleCompensationChange(selectedEntryDetail.id, totalCompensation)

    // Update selected entry detail for display
    setSelectedEntryDetail(prev => prev ? {
      ...prev,
      adjustment: totalAdjustment,
      compensation: totalCompensation,
      selisih: computeSelisih(prev.posSold, prev.productionSold, totalAdjustment, totalCompensation),
    } : null)

    // Save to localStorage
    const storageKey = salesDetailKey(selectedOutletId, selectedDate, selectedEntryDetail.plateColorId)
    const dataToStore = {
      plateColorId: selectedEntryDetail.plateColorId,
      plateColorName: selectedEntryDetail.plateColorName,
      outletId: selectedOutletId,
      date: selectedDate,
      totalAdjustment,
      totalCompensation,
      // Menu tambahan yang akhirnya tidak diisi tidak ikut disimpan: ia akan
      // terkirim ke BI sebagai menu dengan semua angka 0.
      menuDetails: editableDetail.filter(
        (item) => item.totalProduced !== 0 || item.adjustment !== 0 || item.compensation !== 0
      ).map(item => ({
        menuId: item.menuId,
        menuName: item.menuName,
        totalProduced: item.totalProduced,
        totalSold: item.totalSold,
        totalWasted: item.totalWasted,
        adjustment: item.adjustment || 0,
        compensation: item.compensation || 0,
      })),
      savedAt: new Date().toISOString(),
    }
    localStorage.setItem(storageKey, JSON.stringify(dataToStore))

    toast({
      title: 'Saved',
      description: `Adjustment: ${totalAdjustment}, Compensation: ${totalCompensation} applied to ${selectedEntryDetail.plateColorName} and saved to local storage`,
    })

    setDetailDialogOpen(false)
  }

  // Item untuk `POST /sales`, dengan rincian per menu dari localStorage.
  const buildSalesItems = (outletId: string) =>
    salesEntries.map((entry) => {
      const details = readSalesDetails(outletId, selectedDate, entry.plateColorId)

      return {
        plate_color_id: entry.plateColorId,
        pos_sold: entry.posSold,
        production_sold: entry.productionSold,
        production_waste: entry.productionWaste,
        adjustment: entry.adjustment,
        compensation: entry.compensation,
        ...(details.length > 0 && {
          details: details.map((d) => ({
            menu_id: d.menuId,
            menu_name: d.menuName,
            total_produced: d.totalProduced,
            total_sold: d.totalSold,
            total_wasted: d.totalWasted,
            adjustment: d.adjustment,
            compensation: d.compensation,
          })),
        }),
      }
    })

  const [isSavingDraft, setIsSavingDraft] = useState(false)

  const handleSaveDraft = async () => {
    // Guard against double-clicks while a save/submit is already in flight.
    if (isSavingDraft || isSubmitting) return

    if (salesEntries.length === 0) {
      toast({
        title: 'Error',
        description: 'No entries to save as draft',
        variant: 'destructive',
      })
      return
    }

    if (!selectedOutletId) {
      toast({
        title: 'Error',
        description: 'Please select an outlet first',
        variant: 'destructive',
      })
      return
    }

    setIsSavingDraft(true)
    try {
      await salesService.create({
        outlet_id: selectedOutletId,
        date: selectedDate,
        status: 'draft',
        items: buildSalesItems(selectedOutletId),
      })

      toast({
        title: 'Draft Saved',
        description: `${salesEntries.length} plate color(s) saved as draft`,
      })
    } catch (error) {
      toast({
        title: 'Error',
        // Pesan server didahulukan: penolakan bisnis (mis. data produksi
        // dikoreksi admin → Get Data POS ulang) harus terbaca operator.
        description: getApiError(error).message || 'Failed to save draft',
        variant: 'destructive',
      })
    } finally {
      setIsSavingDraft(false)
    }
  }

  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async () => {
    // Guard against double-clicks while a save/submit is already in flight.
    if (isSubmitting || isSavingDraft) return

    if (salesEntries.length === 0) {
      toast({
        title: 'Error',
        description: 'Please add at least one sales entry',
        variant: 'destructive',
      })
      return
    }

    if (!selectedOutletId) {
      toast({
        title: 'Error',
        description: 'Please select an outlet first',
        variant: 'destructive',
      })
      return
    }

    // Server menolak hal yang sama (`SalesService::assertBalanced()`); ini
    // hanya supaya operator tidak perlu menunggu round-trip untuk tahu.
    const unbalanced = salesEntries.filter((entry) => entry.selisih !== 0)
    if (unbalanced.length > 0) {
      toast({
        title: 'Masih ada selisih',
        description: `Sales tidak bisa disubmit selama masih ada selisih: ${unbalanced
          .map((entry) => `${entry.plateColorName} (${entry.selisih > 0 ? '+' : ''}${entry.selisih})`)
          .join(', ')}. Isi adjustment/compensation sampai selisih 0, atau simpan sebagai draft dulu.`,
        variant: 'destructive',
      })
      return
    }

    // Sama dengan `SalesService::assertDetailsExplainItems()` — kena terutama
    // draft lama yang adjustment-nya dulu diketik langsung di tabel.
    const unexplained = salesEntries.filter(
      (entry) =>
        !detailsExplainEntry(entry, readSalesDetails(selectedOutletId, selectedDate, entry.plateColorId))
    )
    if (unexplained.length > 0) {
      toast({
        title: 'Rincian per menu belum lengkap',
        description: `Adjustment/compensation belum dirinci per menu: ${unexplained
          .map((entry) => entry.plateColorName)
          .join(', ')}. Klik ikon pensil di baris itu, isi per menu, lalu simpan.`,
        variant: 'destructive',
      })
      return
    }

    setIsSubmitting(true)
    try {
      await salesService.create({
        outlet_id: selectedOutletId,
        date: selectedDate,
        status: 'submitted',
        items: buildSalesItems(selectedOutletId),
      })

      toast({
        title: 'Success',
        description: `Sales data for ${salesEntries.length} plate color(s) submitted successfully`,
      })

      // Clear entries and localStorage after successful submit
      salesEntries.forEach((entry) => {
        const storageKey = salesDetailKey(selectedOutletId, selectedDate, entry.plateColorId)
        localStorage.removeItem(storageKey)
      })
      setSalesEntries(() => [])
    } catch (error) {
      toast({
        title: 'Error',
        // Pesan server didahulukan: penolakan bisnis (mis. data produksi
        // dikoreksi admin → Get Data POS ulang) harus terbaca operator.
        description: getApiError(error).message || 'Failed to submit sales data',
        variant: 'destructive',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  // Calculate totals
  const totals = {
    posSold: salesEntries.reduce((sum, entry) => sum + entry.posSold, 0),
    productionSold: salesEntries.reduce((sum, entry) => sum + entry.productionSold, 0),
    productionWaste: salesEntries.reduce((sum, entry) => sum + entry.productionWaste, 0),
    adjustment: salesEntries.reduce((sum, entry) => sum + entry.adjustment, 0),
    compensation: salesEntries.reduce((sum, entry) => sum + entry.compensation, 0),
    selisih: salesEntries.reduce((sum, entry) => sum + entry.selisih, 0),
  }
  const hasDiscrepancies = salesEntries.some((entry) => entry.selisih !== 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold">Sales Input</h1>
          <p className="text-muted-foreground mt-1">Record POS sales transactions and reconcile with production</p>
        </div>
        <OutletSelector />
      </div>

      {/* Sales Entries List */}
      <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <CardTitle>Sales Entries</CardTitle>
                <CardDescription>Total entries: {salesEntries.length}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-40"
                />
                <Button
                  onClick={handleGetPOSData}
                  variant="outline"
                  disabled={isLoadingPOS || !selectedOutletId}
                >
                  {isLoadingPOS ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 mr-2" />
                  )}
                  Get Data POS
                </Button>
                <Button
                  onClick={handleGetSalesDrafts}
                  variant="outline"
                  disabled={!selectedOutletId}
                >
                  <FileText className="w-4 h-4 mr-2" />
                  Get Sales Draft
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {salesEntries.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No sales entries yet</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plate Color</TableHead>
                      <TableHead className="text-right">POS Sold</TableHead>
                      <TableHead className="text-right">Prod. Sold</TableHead>
                      <TableHead className="text-right">Prod. Waste</TableHead>
                      <TableHead className="text-center w-28">Adjustment</TableHead>
                      <TableHead className="text-center w-28">Compensation</TableHead>
                      <TableHead className="text-right">Selisih</TableHead>
                      <TableHead className="w-14"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salesEntries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell>
                          <PlateColorBadge color={entry.plateColorName.toLowerCase() as PlateColor} />
                        </TableCell>
                        <TableCell className="text-right font-medium">{entry.posSold}</TableCell>
                        <TableCell className="text-right">{entry.productionSold}</TableCell>
                        <TableCell className="text-right">{entry.productionWaste}</TableCell>
                        <TableCell className="text-center">
                          {entry.adjustment}
                        </TableCell>
                        <TableCell className="text-center">
                          {entry.compensation}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className={entry.selisih !== 0 ? 'text-destructive font-semibold' : 'text-green-600 font-semibold'}>
                            {entry.selisih > 0 ? '+' : ''}{entry.selisih}
                          </span>
                        </TableCell>
                        <TableCell>
                          {/* Selalu ada: ini satu-satunya tempat mengisi
                              adjustment/compensation, termasuk memperbaikinya
                              setelah selisih 0. */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenDetail(entry)}
                            title="Edit / View Detail"
                          >
                            <Pencil
                              className={`w-4 h-4 ${entry.selisih !== 0 ? 'text-destructive' : 'text-muted-foreground'}`}
                            />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {/* Totals Row */}
                    <TableRow className="bg-muted/50 font-semibold border-t-2">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right">{totals.posSold}</TableCell>
                      <TableCell className="text-right">{totals.productionSold}</TableCell>
                      <TableCell className="text-right">{totals.productionWaste}</TableCell>
                      <TableCell className="text-center">{totals.adjustment}</TableCell>
                      <TableCell className="text-center">{totals.compensation}</TableCell>
                      <TableCell className="text-right">
                        <span className={totals.selisih !== 0 ? 'text-destructive' : 'text-green-600'}>
                          {totals.selisih > 0 ? '+' : ''}{totals.selisih}
                        </span>
                      </TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

      {/* Summary Card */}
      {salesEntries.length > 0 && (
        <Card className={hasDiscrepancies ? 'border-destructive' : 'border-green-600'}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {hasDiscrepancies ? (
                  <AlertCircle className="w-5 h-5 text-destructive" />
                ) : (
                  <CheckCircle className="w-5 h-5 text-green-600" />
                )}
                <CardTitle>{hasDiscrepancies ? 'Discrepancies Found' : 'All Sales Match System'}</CardTitle>
              </div>
              <span className={`text-2xl font-bold ${hasDiscrepancies ? 'text-destructive' : 'text-green-600'}`}>
                {totals.selisih > 0 ? '+' : ''}{totals.selisih}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3">
              <Button onClick={handleSaveDraft} variant="outline" className="flex-1" disabled={isSavingDraft || isSubmitting}>
                {isSavingDraft ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 mr-2" />
                )}
                {isSavingDraft ? 'Saving...' : 'Save Draft'}
              </Button>
              <Button
                onClick={handleSubmit}
                className="flex-1"
                disabled={isSavingDraft || isSubmitting || hasDiscrepancies}
                title={hasDiscrepancies ? 'Selesaikan semua selisih (harus 0) sebelum submit' : undefined}
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <CheckCircle className="w-4 h-4 mr-2" />
                )}
                {isSubmitting ? 'Submitting...' : 'Submit Sales Data'}
              </Button>
            </div>
            {hasDiscrepancies && (
              <p className="mt-3 text-sm text-destructive">
                Submit dikunci selama masih ada selisih. Klik ikon pensil untuk mengisi adjustment/compensation
                per menu sampai semua selisih 0, atau simpan sebagai draft dulu.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Production Detail Dialog */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="!w-[75vw] !max-w-[75vw] max-h-[92vh] flex flex-col p-0 gap-0">

          {/* Dialog Header */}
          <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b">
            <div className="flex flex-col gap-1">
              <DialogTitle className="text-lg font-semibold flex items-center gap-2">
                Production Menu Detail
                {selectedEntryDetail && (
                  <PlateColorBadge color={selectedEntryDetail.plateColorName.toLowerCase() as PlateColor} />
                )}
              </DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Tanggal: <span className="font-medium text-foreground">{selectedDate}</span>
                {' '}&mdash;{' '}
                Input adjustment dan compensation per menu, lalu simpan ke plate color.
              </DialogDescription>
            </div>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">

            {/* Summary Stats */}
            {selectedEntryDetail && editableDetail && (() => {
              const totalAdj = editableDetail.reduce((s, i) => s + (i.adjustment || 0), 0)
              const totalComp = editableDetail.reduce((s, i) => s + (i.compensation || 0), 0)
              const selisih = computeSelisih(selectedEntryDetail.posSold, selectedEntryDetail.productionSold, totalAdj, totalComp)

              return (
                <div className="space-y-2">
                  {/* Row 1: production facts */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border bg-muted/40 px-4 py-3">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">POS Sold</p>
                      <p className="text-2xl font-bold">{selectedEntryDetail.posSold}</p>
                    </div>
                    <div className="rounded-lg border bg-muted/40 px-4 py-3">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Production Sold</p>
                      <p className="text-2xl font-bold">{selectedEntryDetail.productionSold}</p>
                    </div>
                    <div className="rounded-lg border bg-muted/40 px-4 py-3">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Production Waste</p>
                      <p className="text-2xl font-bold">{selectedEntryDetail.productionWaste}</p>
                    </div>
                  </div>
                  {/* Row 2: adjustment totals + selisih */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
                      <p className="text-xs font-medium text-blue-600 uppercase tracking-wide mb-1">Total Adjustment</p>
                      <p className="text-2xl font-bold text-blue-700">{totalAdj > 0 ? '+' : ''}{totalAdj}</p>
                    </div>
                    <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3">
                      <p className="text-xs font-medium text-orange-600 uppercase tracking-wide mb-1">Total Compensation</p>
                      <p className="text-2xl font-bold text-orange-700">{totalComp > 0 ? '+' : ''}{totalComp}</p>
                    </div>
                    <div className={`rounded-lg border px-4 py-3 ${selisih === 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
                      <p className={`text-xs font-medium uppercase tracking-wide mb-1 ${selisih === 0 ? 'text-green-600' : 'text-red-600'}`}>Selisih</p>
                      <p className={`text-2xl font-bold ${selisih === 0 ? 'text-green-700' : 'text-red-700'}`}>
                        {selisih > 0 ? '+' : ''}{selisih}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* Menu Detail Table */}
            {isLoadingDetail ? (
              <div className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm">Loading production detail...</span>
              </div>
            ) : editableDetail && editableDetail.length > 0 ? (
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="font-semibold w-[40%]">Menu</TableHead>
                      <TableHead className="text-right font-semibold">Produced</TableHead>
                      <TableHead className="text-right font-semibold">Sold</TableHead>
                      <TableHead className="text-right font-semibold">Waste</TableHead>
                      <TableHead className="text-center font-semibold w-32">Adjustment</TableHead>
                      <TableHead className="text-center font-semibold w-32">Compensation</TableHead>
                      <TableHead className="text-center font-semibold w-12">Ket.</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {editableDetail.map((item) => (
                      <TableRow key={item.menuId} className="hover:bg-muted/30">
                        <TableCell className="font-medium py-3">{item.menuName}</TableCell>
                        <TableCell className="text-right tabular-nums">{item.totalProduced}</TableCell>
                        <TableCell className="text-right tabular-nums">{item.totalSold}</TableCell>
                        <TableCell className="text-right tabular-nums text-destructive">{item.totalWasted}</TableCell>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            className="h-8 w-24 text-center mx-auto tabular-nums"
                            value={item.adjustment === 0 ? '' : item.adjustment}
                            placeholder="0"
                            onChange={(e) =>
                              handleDetailAdjustmentChange(item.menuId, Number.parseInt(e.target.value) || 0)
                            }
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            className="h-8 w-24 text-center mx-auto tabular-nums"
                            value={item.compensation === 0 ? '' : item.compensation}
                            placeholder="0"
                            onChange={(e) =>
                              handleDetailCompensationChange(item.menuId, Number.parseInt(e.target.value) || 0)
                            }
                          />
                        </TableCell>
                        <TableCell className="text-center py-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            title={compensationNotes[item.menuId] ? compensationNotes[item.menuId] : 'Tambah keterangan kompensasi'}
                            onClick={() => handleOpenNoteDialog(item.menuId, item.menuName)}
                          >
                            {compensationNotes[item.menuId]
                              ? <MessageSquare className="w-3.5 h-3.5 text-orange-500" />
                              : <MessageSquarePlus className="w-3.5 h-3.5 text-muted-foreground" />
                            }
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/50 font-semibold border-t-2">
                      <TableCell className="py-3">Total</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {editableDetail.reduce((s, i) => s + i.totalProduced, 0)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {editableDetail.reduce((s, i) => s + i.totalSold, 0)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-destructive">
                        {editableDetail.reduce((s, i) => s + i.totalWasted, 0)}
                      </TableCell>
                      <TableCell className="text-center tabular-nums font-bold text-blue-700">
                        {editableDetail.reduce((s, i) => s + (i.adjustment || 0), 0)}
                      </TableCell>
                      <TableCell className="text-center tabular-nums font-bold text-orange-700">
                        {editableDetail.reduce((s, i) => s + (i.compensation || 0), 0)}
                      </TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
                {editableDetail
                  ? 'Warna ini tidak diproduksi di tanggal ini. Tambahkan menu untuk mengisi penyesuaian.'
                  : 'No production data available.'}
              </div>
            )}

            {addableMenus.length > 0 && (
              <select
                aria-label="Tambah menu"
                className="h-9 rounded-md border bg-background px-3 text-sm"
                value=""
                onChange={(e) => handleAddMenu(e.target.value)}
              >
                <option value="">+ Tambah menu yang tidak diproduksi hari ini…</option>
                {addableMenus.map((menu) => (
                  <option key={menu.id} value={menu.id}>{menu.menuname}</option>
                ))}
              </select>
            )}
          </div>

          {/* Sticky Footer */}
          {editableDetail && editableDetail.length > 0 && selectedEntryDetail && (() => {
            const totalAdj = editableDetail.reduce((s, i) => s + (i.adjustment || 0), 0)
            const totalComp = editableDetail.reduce((s, i) => s + (i.compensation || 0), 0)
            const selisih = computeSelisih(selectedEntryDetail.posSold, selectedEntryDetail.productionSold, totalAdj, totalComp)
            const isBalanced = selisih === 0

            return (
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-t bg-muted/30">
                <div className="text-sm">
                  {isBalanced ? (
                    <span className="flex items-center gap-1.5 text-green-600 font-medium">
                      <CheckCircle className="w-4 h-4" />
                      Selisih sudah 0, data siap disimpan.
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-amber-600 font-medium">
                      <AlertCircle className="w-4 h-4" />
                      Selisih {selisih > 0 ? '+' : ''}{selisih} — boleh disimpan sebagai draft, tapi belum bisa disubmit.
                    </span>
                  )}
                </div>
                <Button
                  onClick={handleSaveDetailToParent}
                  variant={isBalanced ? 'default' : 'outline'}
                >
                  <Save className="w-4 h-4 mr-2" />
                  Save to Plate Color
                </Button>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* Compensation Note Dialog */}
      <Dialog open={noteDialogOpen} onOpenChange={setNoteDialogOpen}>
        <DialogContent className="max-w-sm w-full">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Keterangan Kompensasi</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {noteTarget?.menuName} &mdash; isi alasan kompensasi untuk menu ini.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <Textarea
              placeholder="Contoh: Piring jatuh, komplain pelanggan, dll."
              value={noteValue}
              onChange={(e) => setNoteValue(e.target.value)}
              rows={4}
              className="resize-none"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setNoteDialogOpen(false)}>
                Batal
              </Button>
              <Button size="sm" onClick={handleSaveNote}>
                Simpan
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Sales Draft List Dialog */}
      <Dialog open={draftDialogOpen} onOpenChange={setDraftDialogOpen}>
        <DialogContent className="!w-[75vw] !max-w-[75vw] max-h-[85vh] flex flex-col p-0 gap-0">
          <div className="px-6 pt-6 pb-4 border-b">
            <DialogTitle className="text-lg font-semibold">Sales Drafts</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground mt-1">
              Select a draft to load into the current form. Only drafts with status &quot;draft&quot; are shown.
            </DialogDescription>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {isLoadingDrafts ? (
              <div className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm">Loading sales drafts...</span>
              </div>
            ) : salesDrafts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <FileText className="w-12 h-12 mb-3 opacity-30" />
                <p className="text-sm">No draft sales found.</p>
              </div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="font-semibold">Date</TableHead>
                      <TableHead className="font-semibold">Outlet</TableHead>
                      <TableHead className="text-right font-semibold">Total POS</TableHead>
                      <TableHead className="text-right font-semibold">Total Sold</TableHead>
                      <TableHead className="text-right font-semibold">Total Selisih</TableHead>
                      <TableHead className="font-semibold">Created At</TableHead>
                      <TableHead className="w-36 text-right font-semibold">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salesDrafts.map((draft) => {
                      const items = draft.items ?? []
                      const totalPos = items.reduce((sum, item) => sum + (item.pos ?? 0), 0)
                      const totalSold = items.reduce((sum, item) => sum + (item.sold ?? 0), 0)
                      const totalSelisih = items.reduce((sum, item) => sum + (item.selisih ?? 0), 0)
                      return (
                      <React.Fragment key={draft.id}>
                        <TableRow className="hover:bg-muted/30">
                          <TableCell className="font-medium">{draft.date}</TableCell>
                          <TableCell>{draft.outlet_name}</TableCell>
                          <TableCell className="text-right tabular-nums">{totalPos}</TableCell>
                          <TableCell className="text-right tabular-nums">{totalSold}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            <span className={totalSelisih !== 0 ? 'text-destructive font-semibold' : 'text-green-600 font-semibold'}>
                              {totalSelisih > 0 ? '+' : ''}{totalSelisih}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatServerDateTime(draft.created_at)}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleViewDraft(draft)}
                              >
                                {expandedDraftId === draft.id ? 'Hide' : 'View'}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleLoadDraft(draft)}
                              >
                                Load
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        {expandedDraftId === draft.id && items.length > 0 && (
                          <TableRow className="bg-muted/20">
                            <TableCell colSpan={7} className="py-0">
                              <div className="px-4 py-3 space-y-2">
                                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                  Detail — {items.length} Plate Color(s)
                                </p>
                                <div className="rounded-md border overflow-hidden">
                                  <Table>
                                    <TableHeader>
                                      <TableRow className="bg-muted/60">
                                        <TableHead className="text-xs font-semibold py-2">Plate Color</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Price</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">POS</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Prod. Sold</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Waste</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Adjustment</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Compensation</TableHead>
                                        <TableHead className="text-right text-xs font-semibold py-2">Selisih</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {items.map((item, idx) => {
                                        const price = item.price ?? 0
                                        const pos = item.pos ?? 0
                                        const sold = item.sold ?? 0
                                        const waste = item.waste ?? 0
                                        const adjustment = item.adjustment ?? 0
                                        const compensation = item.compensation ?? 0
                                        const selisih = item.selisih ?? 0
                                        return (
                                        <TableRow key={idx} className="hover:bg-muted/20">
                                          <TableCell className="text-sm py-2">{item.platecolor ?? '-'}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2">{price.toLocaleString('id-ID')}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2">{pos}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2">{sold}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2 text-destructive">{waste}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2 text-blue-600">{adjustment !== 0 ? (adjustment > 0 ? '+' : '') + adjustment : adjustment}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2 text-orange-600">{compensation !== 0 ? (compensation > 0 ? '+' : '') + compensation : compensation}</TableCell>
                                          <TableCell className="text-right tabular-nums text-sm py-2">
                                            <span className={selisih !== 0 ? 'text-destructive font-semibold' : 'text-green-600 font-semibold'}>
                                              {selisih > 0 ? '+' : ''}{selisih}
                                            </span>
                                          </TableCell>
                                        </TableRow>
                                      )})}
                                    </TableBody>
                                  </Table>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    )})}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t bg-muted/30">
            <Button variant="outline" onClick={() => setDraftDialogOpen(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
