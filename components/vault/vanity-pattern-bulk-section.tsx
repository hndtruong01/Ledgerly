// components/vault/vanity-pattern-bulk-section.tsx — Bulk paste, multi-select actions, and text export orchestrator for Vanity pattern list
'use client'

import React, { useState } from 'react'
import { VanityPatternBulkActions } from '@/components/vault/vanity-pattern-bulk-actions'
import { VanityPatternBulkPaste } from '@/components/vault/vanity-pattern-bulk-paste'
import { VanityPatternExportBox } from '@/components/vault/vanity-pattern-export-box'
import {
  appendBulkParsedPatterns, bulkDeleteSelectedPatterns, bulkDuplicateSelectedPatterns,
  bulkMoveSelectedToGroup, bulkSetSelectedDisabled, toggleSelectFilteredRows,
} from '@/lib/vanity-bulk-actions'
import { exportVanityPatternsToText } from '@/lib/vanity-bulk-parser'
import { PATTERNS_PER_PAGE, type IndexedPatternItem } from '@/lib/vanity-pattern-list-helpers'
import type { VanityPatternInput, VanityTargetGroup } from '@/lib/vanity-rules'

interface VanityPatternBulkSectionProps {
  patterns: readonly VanityPatternInput[]
  filteredItems: readonly IndexedPatternItem[]
  targetGroups: readonly VanityTargetGroup[]
  selectedIds: ReadonlySet<string>
  selectedCount: number
  allFilteredSelected: boolean
  disabled: boolean
  onChangeSelection: (next: Set<string>) => void
  onUpdateTargetGroups: (nextPatterns: VanityPatternInput[], nextGroups: VanityTargetGroup[]) => void
  onChangePage: (page: number) => void
}

export const VanityPatternBulkSection = ({
  patterns, filteredItems, targetGroups, selectedIds, selectedCount,
  allFilteredSelected, disabled, onChangeSelection, onUpdateTargetGroups, onChangePage,
}: VanityPatternBulkSectionProps): React.ReactElement => {
  const [bulkPasteOpen, setBulkPasteOpen] = useState<boolean>(false)
  const [exportText, setExportText] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const flashNotice = (msg: string): void => {
    setNotice(msg)
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3000)
  }

  const handleBulkDelete = (): void => {
    const res = bulkDeleteSelectedPatterns(patterns, selectedIds)
    onUpdateTargetGroups(res.nextPatterns, [...targetGroups])
    onChangeSelection(new Set())
    flashNotice(`Deleted ${res.deletedCount}`)
  }

  const handleBulkDuplicate = (): void => {
    const res = bulkDuplicateSelectedPatterns(patterns, selectedIds)
    onUpdateTargetGroups(res.nextPatterns, [...targetGroups])
    flashNotice(res.skippedOverCap > 0 ? `Duplicated ${res.duplicatedCount} (capped)` : `Duplicated ${res.duplicatedCount}`)
  }

  const handleBulkMoveGroup = (val: string): void => {
    const res = bulkMoveSelectedToGroup(patterns, targetGroups, selectedIds, val === 'standalone' ? '' : val)
    onUpdateTargetGroups(res.nextPatterns, res.nextGroups)
    flashNotice(`Moved ${res.movedCount}`)
  }

  const handleBulkSetDisabled = (flag: boolean): void => {
    const res = bulkSetSelectedDisabled(patterns, selectedIds, flag)
    onUpdateTargetGroups(res.nextPatterns, [...targetGroups])
    flashNotice(`${flag ? 'Disabled' : 'Enabled'} ${res.updatedCount}`)
  }

  const handleExportText = (): void => {
    setExportText(exportVanityPatternsToText(patterns))
    flashNotice(`Exported ${patterns.length}`)
  }

  const handleAddParsed = (validPats: VanityPatternInput[]): { addedCount: number; skippedOverCap: number } => {
    const res = appendBulkParsedPatterns(patterns, validPats)
    onUpdateTargetGroups(res.nextPatterns, [...targetGroups])
    onChangePage(Math.max(1, Math.ceil(res.nextPatterns.length / PATTERNS_PER_PAGE)))
    return res
  }

  return (
    <div className="space-y-2">
      <VanityPatternBulkActions
        totalPatterns={patterns.length} filteredCount={filteredItems.length} selectedCount={selectedCount}
        allFilteredSelected={allFilteredSelected} targetGroups={targetGroups} bulkPasteOpen={bulkPasteOpen}
        exportNotice={notice} disabled={disabled}
        onToggleSelectFiltered={() => onChangeSelection(toggleSelectFilteredRows(selectedIds, filteredItems))}
        onClearSelection={() => onChangeSelection(new Set())}
        onBulkDelete={handleBulkDelete} onBulkDuplicate={handleBulkDuplicate}
        onBulkMoveGroup={handleBulkMoveGroup} onBulkSetDisabled={handleBulkSetDisabled}
        onToggleBulkPaste={() => setBulkPasteOpen((o) => !o)} onExportText={handleExportText}
      />
      {bulkPasteOpen && (
        <VanityPatternBulkPaste
          currentCount={patterns.length} disabled={disabled}
          onClose={() => setBulkPasteOpen(false)} onAddParsedPatterns={handleAddParsed}
        />
      )}
      {exportText !== null && (
        <VanityPatternExportBox exportedText={exportText} patternCount={patterns.length} onClose={() => setExportText(null)} />
      )}
    </div>
  )
}
