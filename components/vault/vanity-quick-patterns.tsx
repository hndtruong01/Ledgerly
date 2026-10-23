// components/vault/vanity-quick-patterns.tsx — Quick patterns panel and My Presets with per-chip and per-preset Copy URL link buttons
'use client'

import { useState } from 'react'
import { BookmarkPlus, Check, CloudUpload, Edit3, Link2, Plus, Trash2 } from 'lucide-react'
import { formatDurationEta, MAX_VANITY_PATTERNS } from '@/lib/vanity'
import {
  BUILTIN_QUICK_PATTERN_GROUPS,
  computeQuickChipOdds,
  MAX_SAVED_PRESETS,
  type QuickChipMode,
  type SavedVanityPreset,
} from '@/lib/vanity-presets'
import { buildVanityShareUrl } from '@/lib/vanity-url'

interface VanityQuickPatternsProps {
  effectiveSpeed: number
  patternCount: number
  disabled: boolean
  onAddQuickPattern: (hex: string, mode: QuickChipMode) => void
  presets: SavedVanityPreset[]
  onSavePreset: (name: string) => void
  onApplyPreset: (preset: SavedVanityPreset) => void
  onRenamePreset: (id: string, newName: string) => void
  onDeletePreset: (id: string) => void
  onSyncPresets: () => Promise<void>
  syncStatus: string | null
}

const MODES: QuickChipMode[] = ['prefix', 'suffix', 'contains']

export const VanityQuickPatterns = ({
  effectiveSpeed, patternCount, disabled, onAddQuickPattern,
  presets, onSavePreset, onApplyPreset, onRenamePreset, onDeletePreset, onSyncPresets, syncStatus,
}: VanityQuickPatternsProps): React.ReactElement => {
  const [chipModes, setChipModes] = useState<Record<string, QuickChipMode>>({})
  const [presetName, setPresetName] = useState<string>('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState<string>('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const getChipMode = (id: string, fallback: QuickChipMode): QuickChipMode => chipModes[id] ?? fallback
  const atPatternCap = patternCount >= MAX_VANITY_PATTERNS

  const getBaseUrl = (): string =>
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://ledgerly.local/vanity'

  const copyUrl = async (id: string, url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(id)
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500)
    } catch {
      setCopiedId(null)
    }
  }

  const handleCopyChipLink = (chipId: string, hex: string, mode: QuickChipMode): void => {
    const url = buildVanityShareUrl(getBaseUrl(), {
      patterns: [{ id: chipId, mode, prefix: mode === 'suffix' ? '' : hex, suffix: mode === 'suffix' ? hex : '' }],
      workerCount: 4, stopMode: 'matches', targetMatches: 5, maxRunMinutes: 10, maxAttemptsCap: 50_000_000,
    })
    void copyUrl(`chip-${chipId}`, url)
  }

  const handleCopyPresetLink = (pr: SavedVanityPreset): void => {
    const url = buildVanityShareUrl(getBaseUrl(), {
      patterns: pr.patterns, workerCount: pr.workerCount, stopMode: pr.stopMode,
      targetMatches: pr.targetMatches, maxRunMinutes: pr.maxRunMinutes, maxAttemptsCap: pr.maxAttemptsCap,
      presetName: pr.name,
    })
    void copyUrl(`preset-${pr.id}`, url)
  }

  const handleSave = (): void => {
    const clean = presetName.trim()
    if (!clean || presets.length >= MAX_SAVED_PRESETS) return
    onSavePreset(clean)
    setPresetName('')
  }

  return (
    <div className="space-y-4 p-4 rounded-lg border border-slate-800 bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">Quick Patterns</h3>
          <p className="text-[11px] text-slate-400">
            Click a chip to add ({patternCount}/{MAX_VANITY_PATTERNS}), toggle P/S/C mode, or click the link icon to copy its shareable URL.
          </p>
        </div>
        {atPatternCap && <span className="text-[11px] font-mono text-amber-300">Max {MAX_VANITY_PATTERNS} patterns reached</span>}
      </div>

      <div className="space-y-3">
        {BUILTIN_QUICK_PATTERN_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1.5">
            <span className="block text-[11px] font-medium text-slate-300">{group.title}</span>
            <div className="flex flex-wrap gap-2">
              {group.chips.map((chip) => {
                const mode = getChipMode(chip.id, chip.defaultMode)
                const odds = computeQuickChipOdds(chip.hex, mode)
                const etaSec = odds / Math.max(1, effectiveSpeed)
                const isChipCopied = copiedId === `chip-${chip.id}`
                return (
                  <div key={chip.id} className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900/90 overflow-hidden text-xs">
                    <button
                      type="button" disabled={disabled || atPatternCap} onClick={() => onAddQuickPattern(chip.hex, mode)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left hover:bg-sky-950/50 disabled:opacity-40 cursor-pointer"
                      title={`Add ${chip.hex} (${mode}) — 1 in ${odds.toLocaleString()}`}
                    >
                      <Plus className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="font-mono font-semibold text-slate-100">{chip.label}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        1:{odds >= 1_000_000 ? `${(odds / 1_000_000).toFixed(1)}M` : odds.toLocaleString()} · {formatDurationEta(etaSec)}
                      </span>
                    </button>
                    <div className="flex items-center border-l border-slate-800 bg-slate-950 px-1 py-0.5 gap-0.5">
                      {MODES.map((m) => (
                        <button
                          key={m} type="button" disabled={disabled} onClick={() => setChipModes((prev) => ({ ...prev, [chip.id]: m }))}
                          className={`px-1 py-0.5 text-[10px] font-mono uppercase rounded cursor-pointer ${mode === m ? 'bg-sky-400 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                          title={`Set chip mode to ${m}`}
                        >
                          {m[0]}
                        </button>
                      ))}
                      <button
                        type="button" onClick={() => handleCopyChipLink(chip.id, chip.hex, mode)}
                        className="p-1 text-slate-400 hover:text-sky-300 cursor-pointer"
                        title={`Copy link for ${mode}:${chip.hex}`}
                        aria-label={`Copy link for ${chip.label}`}
                      >
                        {isChipCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-200">My Presets ({presets.length}/{MAX_SAVED_PRESETS})</span>
            <span className="text-[11px] text-slate-400">Open from preset or copy preset link (patterns &amp; settings only)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text" maxLength={40} disabled={disabled} value={presetName} onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name (e.g. Lucky Suffixes)" className="w-48 px-2.5 py-1 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100"
            />
            <button type="button" disabled={disabled || !presetName.trim() || presets.length >= MAX_SAVED_PRESETS} onClick={handleSave} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded cursor-pointer">
              <BookmarkPlus className="w-3.5 h-3.5" /><span>Save Preset</span>
            </button>
            <button type="button" disabled={disabled || presets.length === 0} onClick={() => void onSyncPresets()} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-sky-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 rounded cursor-pointer">
              <CloudUpload className="w-3.5 h-3.5" /><span>Sync Presets</span>
            </button>
            {syncStatus && <span className="text-[11px] font-mono text-emerald-300">{syncStatus}</span>}
          </div>
        </div>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {presets.map((pr) => {
              const isPresetCopied = copiedId === `preset-${pr.id}`
              return (
                <div key={pr.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-800 bg-slate-900 text-xs">
                  {editingId === pr.id ? (
                    <>
                      <input type="text" maxLength={40} value={editingName} onChange={(e) => setEditingName(e.target.value)} className="w-28 px-1.5 py-0.5 text-xs bg-slate-950 border border-slate-700 rounded text-slate-100" />
                      <button type="button" onClick={() => { if (editingName.trim()) onRenamePreset(pr.id, editingName.trim()); setEditingId(null) }} className="text-emerald-400 hover:text-emerald-300 cursor-pointer"><Check className="w-3.5 h-3.5" /></button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={disabled} onClick={() => onApplyPreset(pr)} className="font-medium text-sky-300 hover:underline cursor-pointer" title={`Apply preset (${pr.patterns.length} pattern(s), ${pr.workerCount} workers)`}>{pr.name}</button>
                      <span className="text-[10px] font-mono text-slate-500">({pr.patterns.length})</span>
                      <button type="button" onClick={() => handleCopyPresetLink(pr)} className="text-slate-400 hover:text-sky-300 cursor-pointer" title={`Open from preset: copy shareable link for "${pr.name}"`} aria-label={`Copy link for preset ${pr.name}`}>
                        {isPresetCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}
                      </button>
                      <button type="button" disabled={disabled} onClick={() => { setEditingId(pr.id); setEditingName(pr.name) }} className="text-slate-400 hover:text-slate-200 cursor-pointer" title="Rename preset"><Edit3 className="w-3 h-3" /></button>
                      <button type="button" disabled={disabled} onClick={() => onDeletePreset(pr.id)} className="text-slate-400 hover:text-rose-400 cursor-pointer" title="Delete preset"><Trash2 className="w-3 h-3" /></button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
