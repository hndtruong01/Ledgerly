// lib/named-lists-colors.ts — Color palette and color class mappings for named wallet lists
import type { NamedListColor } from '@/types/wallet'

export const NAMED_LIST_COLOR_PALETTE: readonly NamedListColor[] = [
  'emerald', 'sky', 'amber', 'violet', 'rose', 'indigo', 'cyan',
]

export const getNamedListColorClasses = (color: NamedListColor, active: boolean): string => {
  if (active) {
    switch (color) {
      case 'emerald': return 'bg-emerald-400 text-slate-950 border-emerald-400'
      case 'sky': return 'bg-sky-400 text-slate-950 border-sky-400'
      case 'amber': return 'bg-amber-400 text-slate-950 border-amber-400'
      case 'violet': return 'bg-violet-400 text-slate-950 border-violet-400'
      case 'rose': return 'bg-rose-400 text-slate-950 border-rose-400'
      case 'indigo': return 'bg-indigo-400 text-slate-950 border-indigo-400'
      case 'cyan': return 'bg-cyan-400 text-slate-950 border-cyan-400'
    }
  }
  switch (color) {
    case 'emerald': return 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/60'
    case 'sky': return 'bg-sky-950/60 text-sky-300 border-sky-500/40 hover:bg-sky-900/60'
    case 'amber': return 'bg-amber-950/60 text-amber-300 border-amber-500/40 hover:bg-amber-900/60'
    case 'violet': return 'bg-violet-950/60 text-violet-300 border-violet-500/40 hover:bg-violet-900/60'
    case 'rose': return 'bg-rose-950/60 text-rose-300 border-rose-500/40 hover:bg-rose-900/60'
    case 'indigo': return 'bg-indigo-950/60 text-indigo-300 border-indigo-500/40 hover:bg-indigo-900/60'
    case 'cyan': return 'bg-cyan-950/60 text-cyan-300 border-cyan-500/40 hover:bg-cyan-900/60'
  }
}
