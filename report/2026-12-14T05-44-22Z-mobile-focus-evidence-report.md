# Mobile Focus Evidence & Layer Fix Report

Generated: `2026-12-14T05-44-22Z`

---

## 1. Grep Output — Popovers, Dropdowns, Dialogs & PickFromWallets Closers

Command run in `components` and `hooks`:
```text
grep -rnIE 'mousedown|click-outside|onBlur|onPointerDown|addEventListener.*(blur|scroll|resize)|autoFocus|onClick=.*onClose|useMobileLayer|<PickFromWallets' components hooks | sort
```

### Before Edits (95 lines)

```text
components/layout/command-palette.tsx:44:  useMobileLayer({
components/layout/command-palette.tsx:7:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
components/layout/header.tsx:101:      window.addEventListener('resize', recomputeOverflow)
components/layout/header.tsx:106:    window.addEventListener('resize', recomputeOverflow)
components/layout/header.tsx:11:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/layout/header.tsx:63:  useMobileLayer({ open: moreMenuOpen, onClose: () => setMoreMenuOpen(false), layerRefs: [moreMenuRef] })
components/layout/header-version-popover.tsx:27:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [containerRef] })
components/layout/header-version-popover.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/ui/number-stepper-input.tsx:97:          onBlur={commitDraft}
components/ui/portal-address-menu.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/ui/portal-address-menu.tsx:92:  useMobileLayer({
components/vault/activity-history-tab.tsx:163:          <PickFromWallets
components/vault/activity-lookup-tab.tsx:142:        <PickFromWallets
components/vault/activity-watchlist-dialog.tsx:101:          <button type="button" disabled={isSaving} onClick={onClose} aria-label="Close watchlist dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"><X className="w-4 h-4" /></button>
components/vault/activity-watchlist-dialog.tsx:137:          <button type="button" disabled={isSaving} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
components/vault/address-book-panel.tsx:184:          <PickFromWallets value={address} disabled={busy} onSelect={(w) => { setAddress(w.address); if (!label.trim()) setLabel(w.label); setNote(`Chain: ${w.chain}`) }} />
components/vault/add-watch-address-dialog.tsx:175:          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/ai-explain-modal.tsx:112:          <button type="button" onClick={onClose} aria-label="Đóng hộp thoại AI" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
components/vault/ai-explain-modal.tsx:134:              <button type="button" onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer">
components/vault/ai-explain-modal.tsx:206:                onClick={onClose}
components/vault/batch-activity-log.tsx:49:  useMobileLayer({ open: gearOpen, onClose: () => setGearOpen(false), layerRefs: [gearRef] })
components/vault/batch-activity-log.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/batch-generator-results.tsx:80:    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart']
components/vault/batch-target-matcher.tsx:101:              <PickFromWallets
components/vault/check-all-chains-popover.tsx:98:            <button type="button" onClick={onClose} aria-label="Close all-chains popover" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer">
components/vault/copy-address-backup-modal.tsx:150:              onClick={onClose}
components/vault/copy-address-backup-modal.tsx:53:            onClick={onClose}
components/vault/db-secret-reveal-box.tsx:122:              onClick={onClose}
components/vault/exposure-ledger-modal.tsx:124:            onClick={onClose}
components/vault/exposure-ledger-modal.tsx:56:          onClick={onClose}
components/vault/named-lists-selector.tsx:148:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/named-lists-selector.tsx:35:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/named-lists-selector.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/pick-from-wallets.tsx:11:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/pick-from-wallets.tsx:128:              <PickFromWalletsSourceBar sourceFilter={sourceFilter} counts={sourceCounts} onChange={setSourceFilter} />
components/vault/pick-from-wallets.tsx:133:            <PickFromWalletsQuickSelect
components/vault/pick-from-wallets.tsx:171:                  <PickFromWalletsOptionRow
components/vault/pick-from-wallets.tsx:67:  useMobileLayer({
components/vault/prefunding-check-modal.tsx:165:            onClick={onClose}
components/vault/prefunding-check-modal.tsx:88:          onClick={onClose}
components/vault/qr-code-dialog.tsx:53:          <button type="button" onClick={onClose} aria-label="Close QR dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0">
components/vault/qr-code-dialog.tsx:88:              onClick={onClose}
components/vault/quick-use-vanity-dialog.tsx:70:    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4" onClick={onClose}>
components/vault/quick-use-vanity-dialog.tsx:83:          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/recovery-cell.tsx:127:              onPointerDown={(e) => { e.preventDefault(); handleSelectWord(entry.word) }}
components/vault/recovery-cell.tsx:33:  useMobileLayer({ open: isFocused, onClose: () => setIsFocused(false), layerRefs: [cellRef], closeOnEscape: false })
components/vault/recovery-cell.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/recovery-options-bar.tsx:105:          <PickFromWallets
components/vault/recovery-panel.tsx:65:    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart'] as const
components/vault/sheet-migration-dialog.tsx:201:          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">{progress?.status === 'completed' ? 'Close' : 'Cancel'}</button>
components/vault/sheet-migration-dialog.tsx:97:          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} aria-label="Close migration dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/upload-secrets-dialog.tsx:106:          <button type="button" disabled={isProcessing} onClick={onClose} aria-label="Close upload secrets dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-40 shrink-0">
components/vault/upload-secrets-dialog.tsx:175:          <button type="button" disabled={isProcessing} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-40">
components/vault/vanity-pattern-bulk-paste.tsx:57:        <button type="button" onClick={onClose} aria-label="Close bulk paste" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-slate-400 hover:text-white cursor-pointer">
components/vault/vanity-pattern-export-box.tsx:54:          <button type="button" onClick={onClose} aria-label="Close exported text" className="p-1 text-slate-400 hover:text-white cursor-pointer">
components/vault/vanity-pattern-menu.tsx:24:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [menuRef] })
components/vault/vanity-pattern-menu.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vanity-results-toolbar.tsx:169:          <PickFromWallets
components/vault/vanity-safeguards-bar.tsx:55:  useMobileLayer({ open: limitsOpen, onClose: () => setLimitsOpen(false), layerRefs: [popRef] })
components/vault/vanity-safeguards-bar.tsx:7:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vanity-search-header.tsx:68:    window.addEventListener('resize', updatePhoneCap)
components/vault/vanity-search-header.tsx:84:  useMobileLayer({
components/vault/vanity-search-header.tsx:9:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vault-list-actions-menu.tsx:107:              onClick={() => { onClose(); onExportScope() }}
components/vault/vault-list-actions-menu.tsx:118:              onClick={() => { onClose(); onCheckPageTypes() }}
components/vault/vault-list-actions-menu.tsx:130:              onClick={() => { onClose(); onOpenUploadSecrets() }}
components/vault/vault-list-actions-menu.tsx:140:            onClick={() => { onClose(); onOpenDeleteSelected() }}
components/vault/vault-list-actions-menu.tsx:77:            onClick={() => { onClose(); onSelectAllMatching() }}
components/vault/vault-list-actions-menu.tsx:87:              onClick={() => { onClose(); onCheckSelected() }}
components/vault/vault-list-actions-menu.tsx:97:            onClick={() => { onClose(); onSelectBatch() }}
components/vault/vault-list-add-menu.tsx:44:          onClick={() => { onClose(); onOpenGenerateNew?.() }}
components/vault/vault-list-add-menu.tsx:52:          onClick={() => { onClose(); onOpenImportSeed?.() }}
components/vault/vault-list-add-menu.tsx:60:          onClick={() => { onClose(); onOpenImportWif() }}
components/vault/vault-list-add-menu.tsx:68:          onClick={() => { onClose(); onOpenImportKey() }}
components/vault/vault-list-add-menu.tsx:76:          onClick={() => { onClose(); onOpenAddAddress() }}
components/vault/vault-list-add-menu.tsx:84:          onClick={() => { onClose(); (onOpenBulkImport ?? onOpenAddAddress)() }}
components/vault/vault-list-toolbar.tsx:15:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vault-list-toolbar.tsx:64:  useMobileLayer({ open: openMenu !== null, onClose: () => setOpenMenu(null), layerRefs: [containerRef] })
components/vault/wallet-detail-drawer.tsx:78:      onClick={onClose}
components/vault/wallet-detail-drawer.tsx:91:          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
components/vault/wallet-picker-section.tsx:194:            <PickFromWalletsQuickSelect
components/vault/wallet-picker-section.tsx:222:                  <PickFromWalletsOptionRow
components/vault/wallets-storage-popover.tsx:43:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/wallets-storage-popover.tsx:9:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/wallet-uniqueness-lookup.tsx:129:            onClick={onClose}
components/vault/wordlist-generate-header.tsx:53:  useMobileLayer({
components/vault/wordlist-generate-header.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
hooks/use-mobile-layer.ts:156:    document.addEventListener('pointerdown', onPointerDown)
hooks/use-mobile-layer.ts:158:    window.addEventListener('scroll', onScroll, true)
hooks/use-mobile-layer.ts:159:    window.addEventListener('resize', handleViewportChange)
hooks/use-mobile-layer.ts:160:    window.visualViewport?.addEventListener('resize', handleViewportChange)
hooks/use-mobile-layer.ts:164:      document.removeEventListener('pointerdown', onPointerDown)
hooks/use-mobile-layer.ts:208:    window.visualViewport?.addEventListener('resize', onVvResize)
hooks/use-mobile-layer.ts:42:export const useMobileLayer = ({
hooks/use-mobile-layer.ts:78:    const onPointerDown = (e: PointerEvent): void => {
```

### After Edits (100 lines)

```text
components/layout/command-palette.tsx:44:  useMobileLayer({
components/layout/command-palette.tsx:7:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
components/layout/header.tsx:101:      window.addEventListener('resize', recomputeOverflow)
components/layout/header.tsx:106:    window.addEventListener('resize', recomputeOverflow)
components/layout/header.tsx:11:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/layout/header.tsx:63:  useMobileLayer({ open: moreMenuOpen, onClose: () => setMoreMenuOpen(false), layerRefs: [moreMenuRef] })
components/layout/header-version-popover.tsx:27:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [containerRef] })
components/layout/header-version-popover.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/ui/number-stepper-input.tsx:97:          onBlur={commitDraft}
components/ui/portal-address-menu.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/ui/portal-address-menu.tsx:92:  useMobileLayer({
components/vault/activity-history-tab.tsx:163:          <PickFromWallets
components/vault/activity-lookup-tab.tsx:142:        <PickFromWallets
components/vault/activity-watchlist-dialog.tsx:101:          <button type="button" disabled={isSaving} onClick={onClose} aria-label="Close watchlist dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"><X className="w-4 h-4" /></button>
components/vault/activity-watchlist-dialog.tsx:137:          <button type="button" disabled={isSaving} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
components/vault/address-book-panel.tsx:184:          <PickFromWallets inline value={address} disabled={busy} onSelect={(w) => { setAddress(w.address); if (!label.trim()) setLabel(w.label); setNote(`Chain: ${w.chain}`) }} />
components/vault/add-watch-address-dialog.tsx:175:          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/ai-explain-modal.tsx:112:          <button type="button" onClick={onClose} aria-label="Đóng hộp thoại AI" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
components/vault/ai-explain-modal.tsx:134:              <button type="button" onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer">
components/vault/ai-explain-modal.tsx:206:                onClick={onClose}
components/vault/batch-activity-log.tsx:49:  useMobileLayer({ open: gearOpen, onClose: () => setGearOpen(false), layerRefs: [gearRef] })
components/vault/batch-activity-log.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/batch-generator-results.tsx:80:    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart']
components/vault/batch-target-matcher.tsx:101:              <PickFromWallets
components/vault/check-all-chains-popover.tsx:98:            <button type="button" onClick={onClose} aria-label="Close all-chains popover" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer">
components/vault/copy-address-backup-modal.tsx:150:              onClick={onClose}
components/vault/copy-address-backup-modal.tsx:53:            onClick={onClose}
components/vault/db-secret-reveal-box.tsx:122:              onClick={onClose}
components/vault/exposure-ledger-modal.tsx:124:            onClick={onClose}
components/vault/exposure-ledger-modal.tsx:56:          onClick={onClose}
components/vault/named-lists-selector.tsx:148:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/named-lists-selector.tsx:35:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/named-lists-selector.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/pick-from-wallets-panel.tsx:101:        <PickFromWalletsQuickSelect
components/vault/pick-from-wallets-panel.tsx:134:            return <PickFromWalletsOptionRow key={item.rowKey} item={item} isSelected={isSelected} capReached={capReached} onSelect={() => { if (!capReached) onSelect(item) }} />
components/vault/pick-from-wallets-panel.tsx:80:              type="button" onClick={onClose} aria-label="Done picking wallet"
components/vault/pick-from-wallets-panel.tsx:97:        {!mongoOnly && showSourceFilter && <PickFromWalletsSourceBar sourceFilter={sourceFilter} counts={sourceCounts} onChange={onSourceFilterChange} />}
components/vault/pick-from-wallets.tsx:103:    <PickFromWalletsPanel
components/vault/pick-from-wallets.tsx:1:// components/vault/pick-from-wallets.tsx — Shared searchable "Pick from Wallets" picker supporting inline section or useMobileLayer portal dropdown
components/vault/pick-from-wallets.tsx:64:  useMobileLayer({
components/vault/pick-from-wallets.tsx:9:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/prefunding-check-modal.tsx:165:            onClick={onClose}
components/vault/prefunding-check-modal.tsx:88:          onClick={onClose}
components/vault/qr-code-dialog.tsx:53:          <button type="button" onClick={onClose} aria-label="Close QR dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0">
components/vault/qr-code-dialog.tsx:88:              onClick={onClose}
components/vault/quick-use-vanity-dialog.tsx:12:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/quick-use-vanity-dialog.tsx:48:  useMobileLayer({ open: isOpen, onClose, layerRefs: [panelRef], closeOnEscape: true })
components/vault/quick-use-vanity-dialog.tsx:87:          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/recovery-cell.tsx:127:              onPointerDown={(e) => { e.preventDefault(); handleSelectWord(entry.word) }}
components/vault/recovery-cell.tsx:33:  useMobileLayer({ open: isFocused, onClose: () => setIsFocused(false), layerRefs: [cellRef], closeOnEscape: false })
components/vault/recovery-cell.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/recovery-options-bar.tsx:105:          <PickFromWallets
components/vault/recovery-panel.tsx:65:    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart'] as const
components/vault/sheet-migration-dialog.tsx:201:          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">{progress?.status === 'completed' ? 'Close' : 'Cancel'}</button>
components/vault/sheet-migration-dialog.tsx:97:          <button type="button" disabled={isMigrating || isDeletingMongo} onClick={onClose} aria-label="Close migration dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded disabled:opacity-40 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
components/vault/upload-secrets-dialog.tsx:106:          <button type="button" disabled={isProcessing} onClick={onClose} aria-label="Close upload secrets dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-40 shrink-0">
components/vault/upload-secrets-dialog.tsx:175:          <button type="button" disabled={isProcessing} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-300 bg-slate-950 border border-slate-800 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-40">
components/vault/vanity-pattern-bulk-paste.tsx:57:        <button type="button" onClick={onClose} aria-label="Close bulk paste" className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-slate-400 hover:text-white cursor-pointer">
components/vault/vanity-pattern-export-box.tsx:54:          <button type="button" onClick={onClose} aria-label="Close exported text" className="p-1 text-slate-400 hover:text-white cursor-pointer">
components/vault/vanity-pattern-menu.tsx:24:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [menuRef] })
components/vault/vanity-pattern-menu.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vanity-results-toolbar.tsx:169:          <PickFromWallets
components/vault/vanity-safeguards-bar.tsx:55:  useMobileLayer({ open: limitsOpen, onClose: () => setLimitsOpen(false), layerRefs: [popRef] })
components/vault/vanity-safeguards-bar.tsx:7:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vanity-search-header.tsx:68:    window.addEventListener('resize', updatePhoneCap)
components/vault/vanity-search-header.tsx:84:  useMobileLayer({
components/vault/vanity-search-header.tsx:9:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vault-list-actions-menu.tsx:107:              onClick={() => { onClose(); onExportScope() }}
components/vault/vault-list-actions-menu.tsx:118:              onClick={() => { onClose(); onCheckPageTypes() }}
components/vault/vault-list-actions-menu.tsx:130:              onClick={() => { onClose(); onOpenUploadSecrets() }}
components/vault/vault-list-actions-menu.tsx:140:            onClick={() => { onClose(); onOpenDeleteSelected() }}
components/vault/vault-list-actions-menu.tsx:77:            onClick={() => { onClose(); onSelectAllMatching() }}
components/vault/vault-list-actions-menu.tsx:87:              onClick={() => { onClose(); onCheckSelected() }}
components/vault/vault-list-actions-menu.tsx:97:            onClick={() => { onClose(); onSelectBatch() }}
components/vault/vault-list-add-menu.tsx:44:          onClick={() => { onClose(); onOpenGenerateNew?.() }}
components/vault/vault-list-add-menu.tsx:52:          onClick={() => { onClose(); onOpenImportSeed?.() }}
components/vault/vault-list-add-menu.tsx:60:          onClick={() => { onClose(); onOpenImportWif() }}
components/vault/vault-list-add-menu.tsx:68:          onClick={() => { onClose(); onOpenImportKey() }}
components/vault/vault-list-add-menu.tsx:76:          onClick={() => { onClose(); onOpenAddAddress() }}
components/vault/vault-list-add-menu.tsx:84:          onClick={() => { onClose(); (onOpenBulkImport ?? onOpenAddAddress)() }}
components/vault/vault-list-toolbar.tsx:15:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/vault-list-toolbar.tsx:64:  useMobileLayer({ open: openMenu !== null, onClose: () => setOpenMenu(null), layerRefs: [containerRef] })
components/vault/wallet-detail-drawer.tsx:13:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/wallet-detail-drawer.tsx:57:  useMobileLayer({
components/vault/wallet-detail-drawer.tsx:99:          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
components/vault/wallet-picker-section.tsx:194:            <PickFromWalletsQuickSelect
components/vault/wallet-picker-section.tsx:222:                  <PickFromWalletsOptionRow
components/vault/wallets-storage-popover.tsx:43:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
components/vault/wallets-storage-popover.tsx:9:import { useMobileLayer } from '@/hooks/use-mobile-layer'
components/vault/wallet-uniqueness-lookup.tsx:129:            onClick={onClose}
components/vault/wordlist-generate-header.tsx:53:  useMobileLayer({
components/vault/wordlist-generate-header.tsx:8:import { useMobileLayer } from '@/hooks/use-mobile-layer'
hooks/use-mobile-layer.ts:156:    document.addEventListener('pointerdown', onPointerDown)
hooks/use-mobile-layer.ts:158:    window.addEventListener('scroll', onScroll, true)
hooks/use-mobile-layer.ts:159:    window.addEventListener('resize', handleViewportChange)
hooks/use-mobile-layer.ts:160:    window.visualViewport?.addEventListener('resize', handleViewportChange)
hooks/use-mobile-layer.ts:164:      document.removeEventListener('pointerdown', onPointerDown)
hooks/use-mobile-layer.ts:208:    window.visualViewport?.addEventListener('resize', onVvResize)
hooks/use-mobile-layer.ts:42:export const useMobileLayer = ({
hooks/use-mobile-layer.ts:78:    const onPointerDown = (e: PointerEvent): void => {
```

### Grep Diff (Before vs After)

```diff
--- /tmp/before_grep_task3.txt	2026-12-14 05:34:27.847808711 +0000
+++ /tmp/after_grep_task3.txt	2026-12-14 05:35:41.541479246 +0000
@@ -13,7 +13,7 @@
 components/vault/activity-lookup-tab.tsx:142:        <PickFromWallets
 components/vault/activity-watchlist-dialog.tsx:101:          <button type="button" disabled={isSaving} onClick={onClose} aria-label="Close watchlist dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"><X className="w-4 h-4" /></button>
 components/vault/activity-watchlist-dialog.tsx:137:          <button type="button" disabled={isSaving} onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer disabled:opacity-50">Cancel</button>
-components/vault/address-book-panel.tsx:184:          <PickFromWallets value={address} disabled={busy} onSelect={(w) => { setAddress(w.address); if (!label.trim()) setLabel(w.label); setNote(`Chain: ${w.chain}`) }} />
+components/vault/address-book-panel.tsx:184:          <PickFromWallets inline value={address} disabled={busy} onSelect={(w) => { setAddress(w.address); if (!label.trim()) setLabel(w.label); setNote(`Chain: ${w.chain}`) }} />
 components/vault/add-watch-address-dialog.tsx:175:          <button type="button" onClick={onClose} aria-label="Close dialog" className="wallets-btn-press min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
 components/vault/ai-explain-modal.tsx:112:          <button type="button" onClick={onClose} aria-label="Đóng hộp thoại AI" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0">
 components/vault/ai-explain-modal.tsx:134:              <button type="button" onClick={onClose} className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer">
@@ -31,17 +31,21 @@
 components/vault/named-lists-selector.tsx:148:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
 components/vault/named-lists-selector.tsx:35:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
 components/vault/named-lists-selector.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
-components/vault/pick-from-wallets.tsx:11:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
-components/vault/pick-from-wallets.tsx:128:              <PickFromWalletsSourceBar sourceFilter={sourceFilter} counts={sourceCounts} onChange={setSourceFilter} />
-components/vault/pick-from-wallets.tsx:133:            <PickFromWalletsQuickSelect
-components/vault/pick-from-wallets.tsx:171:                  <PickFromWalletsOptionRow
-components/vault/pick-from-wallets.tsx:67:  useMobileLayer({
+components/vault/pick-from-wallets-panel.tsx:101:        <PickFromWalletsQuickSelect
+components/vault/pick-from-wallets-panel.tsx:134:            return <PickFromWalletsOptionRow key={item.rowKey} item={item} isSelected={isSelected} capReached={capReached} onSelect={() => { if (!capReached) onSelect(item) }} />
+components/vault/pick-from-wallets-panel.tsx:80:              type="button" onClick={onClose} aria-label="Done picking wallet"
+components/vault/pick-from-wallets-panel.tsx:97:        {!mongoOnly && showSourceFilter && <PickFromWalletsSourceBar sourceFilter={sourceFilter} counts={sourceCounts} onChange={onSourceFilterChange} />}
+components/vault/pick-from-wallets.tsx:103:    <PickFromWalletsPanel
+components/vault/pick-from-wallets.tsx:1:// components/vault/pick-from-wallets.tsx — Shared searchable "Pick from Wallets" picker supporting inline section or useMobileLayer portal dropdown
+components/vault/pick-from-wallets.tsx:64:  useMobileLayer({
+components/vault/pick-from-wallets.tsx:9:import { useDesktopOnlyAutoFocus, useMobileLayer } from '@/hooks/use-mobile-layer'
 components/vault/prefunding-check-modal.tsx:165:            onClick={onClose}
 components/vault/prefunding-check-modal.tsx:88:          onClick={onClose}
 components/vault/qr-code-dialog.tsx:53:          <button type="button" onClick={onClose} aria-label="Close QR dialog" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0">
 components/vault/qr-code-dialog.tsx:88:              onClick={onClose}
-components/vault/quick-use-vanity-dialog.tsx:70:    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4" onClick={onClose}>
-components/vault/quick-use-vanity-dialog.tsx:83:          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
+components/vault/quick-use-vanity-dialog.tsx:12:import { useMobileLayer } from '@/hooks/use-mobile-layer'
+components/vault/quick-use-vanity-dialog.tsx:48:  useMobileLayer({ open: isOpen, onClose, layerRefs: [panelRef], closeOnEscape: true })
+components/vault/quick-use-vanity-dialog.tsx:87:          <button type="button" onClick={onClose} aria-label="Close Quick Use Vanity modal" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
 components/vault/recovery-cell.tsx:127:              onPointerDown={(e) => { e.preventDefault(); handleSelectWord(entry.word) }}
 components/vault/recovery-cell.tsx:33:  useMobileLayer({ open: isFocused, onClose: () => setIsFocused(false), layerRefs: [cellRef], closeOnEscape: false })
 components/vault/recovery-cell.tsx:6:import { useMobileLayer } from '@/hooks/use-mobile-layer'
@@ -76,8 +80,9 @@
 components/vault/vault-list-add-menu.tsx:84:          onClick={() => { onClose(); (onOpenBulkImport ?? onOpenAddAddress)() }}
 components/vault/vault-list-toolbar.tsx:15:import { useMobileLayer } from '@/hooks/use-mobile-layer'
 components/vault/vault-list-toolbar.tsx:64:  useMobileLayer({ open: openMenu !== null, onClose: () => setOpenMenu(null), layerRefs: [containerRef] })
-components/vault/wallet-detail-drawer.tsx:78:      onClick={onClose}
-components/vault/wallet-detail-drawer.tsx:91:          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
+components/vault/wallet-detail-drawer.tsx:13:import { useMobileLayer } from '@/hooks/use-mobile-layer'
+components/vault/wallet-detail-drawer.tsx:57:  useMobileLayer({
+components/vault/wallet-detail-drawer.tsx:99:          <button type="button" onClick={onClose} aria-label="Close detail drawer" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-900 cursor-pointer shrink-0">
 components/vault/wallet-picker-section.tsx:194:            <PickFromWalletsQuickSelect
 components/vault/wallet-picker-section.tsx:222:                  <PickFromWalletsOptionRow
 components/vault/wallets-storage-popover.tsx:43:  useMobileLayer({ open, onClose: () => setOpen(false), layerRefs: [ref] })
```

---

## 2. Changes Applied & File Digest Inventory

Note: This workspace contains no `.git` directory (`git diff --stat` unavailable). Summary and SHA-256 digests of all created and modified files:

- `components/vault/pick-from-wallets-panel.tsx`: Extracted shared inner wallet picker panel component (`PickFromWalletsPanel`) supporting both portal popover and inline section rendering with `Done` close action and mobile-safe search input (no raw `autoFocus`).
- `components/vault/pick-from-wallets.tsx`: Added `inline?: boolean` mode so form/toolbar pickers render inline in document flow (never closed by portal outside-click, outer scroll, or mobile keyboard viewport resize), while preserving `useMobileLayer` on desktop portal mode.
- `components/vault/vanity-results-toolbar.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/activity-lookup-tab.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/recovery-options-bar.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/address-book-panel.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/batch-target-matcher.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/activity-history-tab.tsx`: Converted `<PickFromWallets>` to `inline`.
- `components/vault/quick-use-vanity-dialog.tsx`: Replaced raw backdrop `onClick={onClose}` / `stopPropagation` with `useMobileLayer({ open: isOpen, onClose, layerRefs: [panelRef], closeOnEscape: true })`.
- `components/vault/wallet-detail-drawer.tsx`: Replaced raw backdrop `onClick={onClose}` / `stopPropagation` with `useMobileLayer({ open: Boolean(row && profile) && !quickUseOpen, onClose, layerRefs: [drawerPanelRef], closeOnEscape: true })`.
- `scripts/test-dom-env.ts`: Exposed `requestAnimationFrame` and `cancelAnimationFrame` from `happy-dom` window for coarse-pointer keyboard-scroll layer tests.
- `scripts/test-mobile-focus-dom.ts`: Added `happy-dom` React component DOM tests at mobile `390x844` coarse-pointer viewport covering `WalletPickerSection`, `PickFromWallets` (portal), and `PickFromWallets` (inline).

```text
cc83707c7a5eb60d0b5479e1cb942f4ddd97400f58b75071e06eeb90a1cc5a2e  components/vault/pick-from-wallets-panel.tsx
22e4d118c3af930e6560cd6db5381147c66db8e283e8bc70a2af752f17a4c8a4  components/vault/pick-from-wallets.tsx
81d6beffa423e17046a3800d4fc8fd9d868d8f6e558a6db17cf6837ea8e92901  components/vault/vanity-results-toolbar.tsx
750610b2e23f0da5c11eea8ecf824ab6f99599dafd06c4196aa854f1d8889525  components/vault/activity-lookup-tab.tsx
0d9f994620d6b0f763103d83c54726df5062233eba879a2bf439be4b8aedc5cf  components/vault/recovery-options-bar.tsx
0edfe750afeceb48fb5449dbd213c9558fe8f15f1088813effa25f04e01d8082  components/vault/address-book-panel.tsx
f074de20108f96c929c32534555ff690d03a283ba58afb30976a123a242361be  components/vault/batch-target-matcher.tsx
3e0ffed884f49126c05c2130fe97de84dcede1c11e257238013ee164d50b4029  components/vault/activity-history-tab.tsx
787fe88ee3dca875089b8ede48022812a03772718754f8b0295945ab1d17fe90  components/vault/quick-use-vanity-dialog.tsx
253ba3e77206361bb13a562ee0bca3d8b3db21e397084d522946e4e0a7262fda  components/vault/wallet-detail-drawer.tsx
1bebfade3b29f1c713186e260c02a6a9aa29095e5e7b7bc9f9f0a331f714bdf6  scripts/test-dom-env.ts
359ff295dc353d4a434a5c4038de98903567e23241290bc5f61057dba585fc4c  scripts/test-mobile-focus-dom.ts
```

---

## 3. Component & Mobile Layer Test Outputs

### Test Command & Output

```text
$ bun run scripts/test-mobile-focus-dom.ts && bun run scripts/test-mobile-layer-close.ts && bun run scripts/test-wallet-picker-wiring.ts && bun run scripts/test-wallet-picker-section.ts && bun run scripts/test-portal-menu.ts; echo EXIT:$?
PASS: WalletPickerSection stays open and keeps input focus on pointerdown inside
PASS: WalletPickerSection filters search without losing input focus
PASS: WalletPickerSection stays open and retains focus on simulated keyboard resize
PASS: WalletPickerSection inline section remains open on pointerdown outside
PASS: PickFromWallets (portal) stays open and keeps input focus on pointerdown inside
PASS: PickFromWallets (portal) filters search without losing input focus
PASS: PickFromWallets (portal) stays open and retains focus on simulated keyboard resize
PASS: PickFromWallets (portal) closes cleanly on pointerdown outside
PASS: PickFromWallets (inline) stays open and keeps focus across typing, keyboard resize, and outside pointerdown
Running test-mobile-layer-close...
PASS: isKeyboardOnlyResize returns true for pure height shrink on mobile
PASS: isKeyboardOnlyResize returns false when width changes (orientation change)
PASS: isKeyboardLikelyOpen detects >= 120px visual height drop
PASS: isKeyboardLikelyOpen returns false for unconstrained viewport
PASS: shouldCloseMobileLayer closes on pointerdown outside layer and anchor
PASS: shouldCloseMobileLayer ignores pointerdown inside layer
PASS: shouldCloseMobileLayer ignores pointerdown inside anchor button
PASS: shouldCloseMobileLayer never closes on input blur
PASS: shouldCloseMobileLayer never closes on inner scroll within layer
PASS: shouldCloseMobileLayer preserves layer on scroll while input is focused
PASS: shouldCloseMobileLayer preserves layer on scroll while keyboard is open
PASS: shouldCloseMobileLayer preserves layer on outer scroll when anchor remains visible
PASS: shouldCloseMobileLayer closes on outer scroll when anchor scrolled out of view
PASS: shouldCloseMobileLayer ignores keyboard-induced viewport resize
PASS: shouldCloseMobileLayer ignores resize while editable is focused
PASS: shouldCloseMobileLayer closes on resize only when anchor lost from view
PASS: shouldCloseMobileLayer closes on route-change navigation
PASS: shouldPreventAutoFocusOnTouch returns true for coarse touch pointers
PASS: shouldPreventAutoFocusOnTouch returns false for fine desktop mouse pointers
All 19 tests passed successfully.
PASS: WalletPickerSection renders 151 real MongoDB wallets via usePickableWallets with 151 Available / 0 In plan
PASS: ETH list filter narrows visible wallets to 26 with Available (26) / In plan (0)
PASS: Quick-select All, Top 5, Top 10, Top 20, custom Top N (22) act on filtered 26-wallet list with live tab counts
PASS: Quick-select Clear removes only filtered ETH wallets while preserving selections outside the filter
PASS: Zero Google Sheet loader calls during WalletPickerSection mount, filtering, and selection
Running test-wallet-picker-section...
PASS: filterOptionsByPickerTab correctly separates available wallets
PASS: filterOptionsByPickerTab correctly filters in-plan wallets
PASS: computeWalletPickerCounts accurately calculates inPlan and available counts
PASS: isMongoCountParity asserts exact match between available and Wallets MongoDB count
PASS: session storage helper writes and reads open state correctly
All 5 tests passed successfully.
=============================================================================================
PROMPT 169: PORTAL ADDRESS ACTION MENU VIEWPORT CONTAINMENT TEST (375px, 768px, 1280px)
=============================================================================================
[PASS] Last Row at 375x667 (Mobile narrow viewport, anchor near bottom-right)
  Viewport:        375x667 px
  Anchor Rect:     top=618, bottom=646, left=326, right=362
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=150..362 px, top=364..612 px (maxHeight=248 px)
  Viewport Check:  Horizontal [150 >= 8 && 362 <= 367] = true | Vertical [364 >= 8 && 612 <= 659] = true

[PASS] Last Row at 768x1024 (Tablet viewport, anchor at bottom edge)
  Viewport:        768x1024 px
  Anchor Rect:     top=980, bottom=1008, left=718, right=754
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=542..754 px, top=726..974 px (maxHeight=248 px)
  Viewport Check:  Horizontal [542 >= 8 && 754 <= 760] = true | Vertical [726 >= 8 && 974 <= 1016] = true

[PASS] Last Row at 1280x800 (Desktop viewport, anchor at bottom edge)
  Viewport:        1280x800 px
  Anchor Rect:     top=752, bottom=780, left=1224, right=1260
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=1048..1260 px, top=498..746 px (maxHeight=248 px)
  Viewport Check:  Horizontal [1048 >= 8 && 1260 <= 1272] = true | Vertical [498 >= 8 && 746 <= 792] = true

[PASS] Top Row at 1280x800 (Default below placement when space is available)
  Viewport:        1280x800 px
  Anchor Rect:     top=140, bottom=168, left=1224, right=1260
  Menu Placement:  BOTTOM (flipped=false)
  Menu Bounds:     left=1048..1260 px, top=174..422 px (maxHeight=248 px)
  Viewport Check:  Horizontal [1048 >= 8 && 1260 <= 1272] = true | Vertical [174 >= 8 && 422 <= 792] = true

[PASS] Short Viewport 375x220 (Inner scroll cap when viewport height < menu height)
  Viewport:        375x220 px
  Anchor Rect:     top=170, bottom=198, left=330, right=366
  Menu Placement:  TOP (flipped=true)
  Menu Bounds:     left=154..366 px, top=8..164 px (maxHeight=156 px)
  Viewport Check:  Horizontal [154 >= 8 && 366 <= 367] = true | Vertical [8 >= 8 && 164 <= 212] = true

[PASS] Anchor scrolled out of view detection: isAnchorOutOfView=true
=============================================================================================
OVERALL RESULT: ALL VIEWPORT CONTAINMENT TESTS PASSED
=============================================================================================
EXIT:0
```

### TypeScript Check (`tsc --noEmit`)

```text
$ ./node_modules/.bin/tsc --noEmit; echo EXIT:$?
EXIT:0
```

### ESLint Check (`eslint .`)

```text
$ ./node_modules/.bin/eslint .; echo EXIT:$?
EXIT:0
```
