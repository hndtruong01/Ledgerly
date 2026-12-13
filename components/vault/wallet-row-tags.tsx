// components/vault/wallet-row-tags.tsx — Colored tag chips, inline tag editor, and createdAt metadata display for wallet rows
'use client'

import { useState } from 'react'
import { Plus, X, Check } from 'lucide-react'
import { useDesktopOnlyAutoFocus } from '@/hooks/use-mobile-layer'
import {
  formatWalletCreatedDate,
  getTagChipColorClasses,
  parseTagsInput,
  sanitizeWalletTags,
} from '@/lib/wallet-naming'
import type { UnifiedWalletRow } from '@/types/wallet'

interface WalletRowTagsProps {
  row: UnifiedWalletRow
  editableId: string | null
  onSaveTags?: (walletId: string, tags: string[]) => Promise<void>
}

export function WalletRowTags({
  row,
  editableId,
  onSaveTags,
}: WalletRowTagsProps): React.ReactElement {
  const [editing, setEditing] = useState(false)
  const [draftTag, setDraftTag] = useState('')
  const [saving, setSaving] = useState(false)
  const tagInputRef = useDesktopOnlyAutoFocus<HTMLInputElement>(editing)

  const tags = sanitizeWalletTags(row.tags)
  const createdLabel = formatWalletCreatedDate(row.createdAt)
  const canEdit = Boolean(editableId && onSaveTags)

  const handleRemoveTag = async (tagToRemove: string): Promise<void> => {
    if (!editableId || !onSaveTags || saving) return
    setSaving(true)
    try {
      const next = tags.filter((t) => t.toLowerCase() !== tagToRemove.toLowerCase())
      await onSaveTags(editableId, next)
    } finally {
      setSaving(false)
    }
  }

  const handleAddDraftTags = async (): Promise<void> => {
    if (!editableId || !onSaveTags || saving) return
    const parsed = parseTagsInput(draftTag)
    if (parsed.length === 0) {
      setEditing(false)
      setDraftTag('')
      return
    }
    setSaving(true)
    try {
      const next = sanitizeWalletTags([...tags, ...parsed])
      await onSaveTags(editableId, next)
      setDraftTag('')
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-1 mt-0.5">
      <div className="flex flex-wrap items-center gap-1">
        {tags.map((tag) => (
          <span
            key={tag}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${getTagChipColorClasses(tag)}`}
          >
            <span>{tag}</span>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={(e) => {
                  e.stopPropagation()
                  void handleRemoveTag(tag)
                }}
                className="opacity-70 hover:opacity-100 transition-opacity"
                title={`Remove tag "${tag}"`}
                aria-label={`Remove tag ${tag}`}
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </span>
        ))}

        {canEdit && !editing && (
          <button
            type="button"
            disabled={saving}
            onClick={(e) => {
              e.stopPropagation()
              setEditing(true)
            }}
            className="inline-flex items-center gap-0.5 rounded border border-dashed border-zinc-700/80 px-1.5 py-0.5 text-[10px] text-zinc-500 hover:border-zinc-500 hover:text-zinc-300 transition-colors"
            title="Add tag to wallet"
          >
            <Plus className="h-2.5 w-2.5" />
            <span>Tag</span>
          </button>
        )}

        {canEdit && editing && (
          <span
            className="inline-flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              ref={tagInputRef}
              type="text"
              value={draftTag}
              onChange={(e) => setDraftTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void handleAddDraftTags()
                } else if (e.key === 'Escape') {
                  setEditing(false)
                  setDraftTag('')
                }
              }}
              placeholder="tag1, tag2"
              maxLength={40}
              disabled={saving}
              className="w-28 sm:w-24 min-h-[44px] sm:min-h-0 rounded border border-zinc-700 bg-zinc-900 px-2 sm:px-1.5 py-1 sm:py-0.5 text-base sm:text-[10px] text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAddDraftTags()}
              className="rounded border border-emerald-500/40 bg-emerald-500/10 p-0.5 text-emerald-300 hover:bg-emerald-500/20"
              title="Save tag"
              aria-label="Save tag"
            >
              <Check className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(false)
                setDraftTag('')
              }}
              className="rounded border border-zinc-700 bg-zinc-800 p-0.5 text-zinc-400 hover:text-zinc-200"
              title="Cancel"
              aria-label="Cancel"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        )}
      </div>

      <span
        className="text-[10px] text-zinc-500 font-mono leading-tight"
        title={`Created: ${row.createdAt}${row.updatedAt ? ` · Updated: ${row.updatedAt}` : ''}`}
      >
        Created {createdLabel}
      </span>
    </div>
  )
}
