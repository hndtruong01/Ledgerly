// components/vault/vanity-my-presets.tsx — My Presets panel (max 30) with Save, Apply, Rename, Delete, Copy Link, and Sync Presets
'use client'

import { useState } from 'react'
import { BookmarkPlus, Check, CloudUpload, Edit3, Link2, Play, Trash2 } from 'lucide-react'
import { formatVanityPatternSummary, MAX_SAVED_PRESETS, type SavedVanityPreset } from '@/lib/vanity-presets'
import { buildVanityShareUrl } from '@/lib/vanity-url'

interface VanityMyPresetsProps {
  disabled: boolean; presets: SavedVanityPreset[]; patternCount?: number
  onSavePreset: (name: string) => void; onApplyPreset: (preset: SavedVanityPreset) => void
  onStartPreset: (preset: SavedVanityPreset) => void; onRenamePreset: (id: string, newName: string) => void
  onDeletePreset: (id: string) => void; onSyncPresets: () => Promise<void>; syncStatus: string | null
}

export const VanityMyPresets = ({
  disabled, presets, patternCount = 1, onSavePreset, onApplyPreset, onStartPreset,
  onRenamePreset, onDeletePreset, onSyncPresets, syncStatus,
}: VanityMyPresetsProps): React.ReactElement => {
  const [presetName, setPresetName] = useState<string>('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState<string>('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const getBaseUrl = (): string =>
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://ledgerly.local/vanity'

  const handleCopyPresetLink = async (pr: SavedVanityPreset): Promise<void> => {
    const url = buildVanityShareUrl(getBaseUrl(), {
      patterns: pr.patterns, workerCount: pr.workerCount, stopMode: pr.stopMode,
      targetMatches: pr.targetMatches, maxRunMinutes: pr.maxRunMinutes, maxAttemptsCap: pr.maxAttemptsCap,
      ...(pr.generationMode ? { generationMode: pr.generationMode } : {}),
      ...(pr.seedScanMode ? { seedScanMode: pr.seedScanMode } : {}),
      ...(pr.seedWordCount ? { seedWordCount: pr.seedWordCount } : {}),
      presetName: pr.name,
    })
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(`preset-${pr.id}`)
      setTimeout(() => setCopiedId((prev) => (prev === `preset-${pr.id}` ? null : prev)), 1500)
    } catch {
      setCopiedId(null)
    }
  }

  const handleSave = (): void => {
    const clean = presetName.trim()
    if (!clean || presets.length >= MAX_SAVED_PRESETS) return
    onSavePreset(clean)
    if (patternCount > 0) setPresetName('')
  }
  const isErrorNotice = Boolean(syncStatus && /failed|offline|add |error/i.test(syncStatus))

  return (
    <div className="p-4 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-200">My Presets ({presets.length}/{MAX_SAVED_PRESETS})</span>
          <span className="text-[11px] text-slate-400">
            {patternCount === 0 ? 'Add or apply at least 1 pattern in Search before saving a preset' : 'Save current patterns & settings or copy shareable preset link'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="text" maxLength={40} disabled={disabled} value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSave() } }}
            placeholder="Preset name (e.g. Vault Suffixes)"
            className="w-full sm:w-48 min-h-[44px] sm:min-h-0 px-2.5 py-1 text-base sm:text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
          />
          <button
            type="button"
            disabled={disabled || !presetName.trim() || presets.length >= MAX_SAVED_PRESETS}
            onClick={handleSave}
            title={patternCount === 0 ? 'Add or apply at least 1 pattern in Search first' : 'Save current patterns as preset'}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save Preset</span>
          </button>
          <button
            type="button" disabled={disabled || presets.length === 0} onClick={() => void onSyncPresets()}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs text-sky-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>Sync Presets</span>
          </button>
          {syncStatus && <span role="status" className={`text-[11px] font-mono ${isErrorNotice ? 'text-amber-300' : 'text-emerald-300'}`}>{syncStatus}</span>}
        </div>
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((pr) => {
            const isPresetCopied = copiedId === `preset-${pr.id}`
            return (
              <div key={pr.id} className="inline-flex flex-wrap max-w-full items-center gap-1.5 px-2.5 py-1 rounded border border-slate-800 bg-slate-900 text-xs">
                {editingId === pr.id ? (
                  <>
                    <input
                      type="text"
                      maxLength={40}
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="w-36 sm:w-32 min-h-[44px] sm:min-h-0 px-1.5 py-0.5 text-base sm:text-xs bg-slate-950 border border-slate-700 rounded text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editingName.trim()) onRenamePreset(pr.id, editingName.trim())
                        setEditingId(null)
                      }}
                      className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onApplyPreset(pr)}
                      className="min-h-[44px] sm:min-h-0 font-medium text-sky-300 hover:underline cursor-pointer truncate max-w-[160px]"
                      title={`Apply preset (${pr.patterns.length} pattern(s), ${pr.workerCount} workers): ${formatVanityPatternSummary(pr.patterns)}`}
                    >
                      {pr.name}
                    </button>
                    <span className="text-[10px] font-mono text-slate-500">({pr.patterns.length}{pr.generationMode === 'seed-12' ? ` · ${pr.seedWordCount ?? 12}w` : ''})</span>
                    <button
                      type="button"
                      onClick={() => onStartPreset(pr)}
                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      title={`Start immediately with preset "${pr.name}"`}
                      aria-label={`Start preset ${pr.name}`}
                    >
                      <Play className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPresetLink(pr)}
                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-sky-300 cursor-pointer"
                      title={`Open from preset: copy shareable link for "${pr.name}"`}
                      aria-label={`Copy link for preset ${pr.name}`}
                    >
                      {isPresetCopied ? <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => { setEditingId(pr.id); setEditingName(pr.name) }}
                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer"
                      title="Rename preset"
                    >
                      <Edit3 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onDeletePreset(pr.id)}
                      className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-rose-400 cursor-pointer"
                      title="Delete preset"
                    >
                      <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
