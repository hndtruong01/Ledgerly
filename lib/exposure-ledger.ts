// lib/exposure-ledger.ts — Per-wallet secret exposure audit ledger (events, exposure level, and hardware migration)
export type ExposureLevel = 'Low' | 'Medium' | 'High'

export type ExposureEventType =
  | 'created'
  | 'revealed'
  | 'copied'
  | 'exported'
  | 'shown_in_log'
  | 'written_to_db'
  | 'imported_from_file'
  | 'moved_to_hardware'

export interface ExposureEvent {
  id: string
  type: ExposureEventType
  timestamp: number
  description: string
}

export interface WalletExposureRecord {
  walletId: string
  createdAt: number
  lastAccessedAt: number
  revealCount: number
  copyCount: number
  exportCount: number
  shownInLogCount: number
  writtenToDbAt?: number | null
  importedFromFileAt?: number | null
  movedToHardwareAt?: number | null
  events: ExposureEvent[]
}

const STORAGE_KEY = 'vault_exposure_ledger_v1'

const loadLedgerMap = (): Record<string, WalletExposureRecord> => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

const saveLedgerMap = (map: Record<string, WalletExposureRecord>): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {}
}

export const getWalletExposure = (walletId: string): WalletExposureRecord => {
  const map = loadLedgerMap()
  if (map[walletId]) return map[walletId]

  const initial: WalletExposureRecord = {
    walletId,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
    revealCount: 0,
    copyCount: 0,
    exportCount: 0,
    shownInLogCount: 0,
    events: [{ id: `evt-${Date.now()}`, type: 'created', timestamp: Date.now(), description: 'Wallet added to vault' }],
  }
  map[walletId] = initial
  saveLedgerMap(map)
  return initial
}

export const recordExposureEvent = (
  walletId: string,
  type: ExposureEventType,
  description: string
): WalletExposureRecord => {
  const map = loadLedgerMap()
  const current = map[walletId] ?? {
    walletId,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
    revealCount: 0,
    copyCount: 0,
    exportCount: 0,
    shownInLogCount: 0,
    events: [],
  }

  current.lastAccessedAt = Date.now()
  if (type === 'revealed') current.revealCount++
  if (type === 'copied') current.copyCount++
  if (type === 'exported') current.exportCount++
  if (type === 'shown_in_log') current.shownInLogCount++
  if (type === 'written_to_db') current.writtenToDbAt = Date.now()
  if (type === 'imported_from_file') current.importedFromFileAt = Date.now()
  if (type === 'moved_to_hardware') current.movedToHardwareAt = Date.now()

  current.events.unshift({
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    timestamp: Date.now(),
    description,
  })

  // Cap events to last 50 per wallet
  if (current.events.length > 50) current.events = current.events.slice(0, 50)

  map[walletId] = current
  saveLedgerMap(map)
  return current
}

export const calculateExposureLevel = (rec: WalletExposureRecord): { level: ExposureLevel; reasons: string[] } => {
  const reasons: string[] = []

  if (rec.movedToHardwareAt) {
    return { level: 'Low', reasons: ['Secret was cleared from memory and moved to physical/hardware storage.'] }
  }

  let score = 0
  if (rec.revealCount > 0) {
    score += rec.revealCount * 2
    reasons.push(`Secret revealed ${rec.revealCount} time(s)`)
  }
  if (rec.copyCount > 1) {
    score += rec.copyCount
    reasons.push(`Copied to clipboard ${rec.copyCount} time(s)`)
  }
  if (rec.exportCount > 0) {
    score += 5
    reasons.push(`Exported to backup file (${rec.exportCount} time(s))`)
  }
  if (rec.shownInLogCount > 0) {
    score += 4
    reasons.push(`Shown in active Wordlist ticker/log ${rec.shownInLogCount} time(s)`)
  }
  if (rec.writtenToDbAt) {
    score += 3
    reasons.push('Encrypted secret synced to remote database')
  }
  if (rec.importedFromFileAt) {
    score += 2
    reasons.push('Imported from unencrypted file')
  }

  if (score >= 5 || rec.revealCount >= 3 || rec.exportCount > 0) {
    return { level: 'High', reasons }
  }
  if (score >= 2 || rec.revealCount >= 1 || rec.copyCount >= 2) {
    return { level: 'Medium', reasons }
  }
  return { level: 'Low', reasons: reasons.length > 0 ? reasons : ['No high-risk disclosure events recorded'] }
}
