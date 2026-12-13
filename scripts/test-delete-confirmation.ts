// scripts/test-delete-confirmation.ts — Pure tests for delete confirmation threshold (1, 9, 10, 500 items) and typed-delete removal checks
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  BULK_DELETE_CONFIRM_THRESHOLD,
  getDeleteFlowDecision,
  needsDeleteConfirmation,
} from '../lib/delete-confirmation'

let passed = 0
let failed = 0

const check = (name: string, cond: boolean, detail: string = ''): void => {
  if (cond) {
    passed += 1
    console.log(`PASS ${name}`)
  } else {
    failed += 1
    console.error(`FAIL ${name}${detail ? ` (${detail})` : ''}`)
  }
}

check(
  'threshold constant equals 10',
  BULK_DELETE_CONFIRM_THRESHOLD === 10,
  `got ${BULK_DELETE_CONFIRM_THRESHOLD}`
)

check(
  '1 item runs immediately without dialog (needsDeleteConfirmation(1) === false)',
  needsDeleteConfirmation(1) === false && getDeleteFlowDecision(1) === 'immediate'
)

check(
  '9 items run immediately without dialog (needsDeleteConfirmation(9) === false)',
  needsDeleteConfirmation(9) === false && getDeleteFlowDecision(9) === 'immediate'
)

check(
  '10 items open plain dialog (needsDeleteConfirmation(10) === true)',
  needsDeleteConfirmation(10) === true && getDeleteFlowDecision(10) === 'plain-dialog'
)

check(
  '500 items open plain dialog (needsDeleteConfirmation(500) === true)',
  needsDeleteConfirmation(500) === true && getDeleteFlowDecision(500) === 'plain-dialog'
)

check(
  '0, negative, and NaN do not request confirmation',
  needsDeleteConfirmation(0) === false &&
    needsDeleteConfirmation(-5) === false &&
    needsDeleteConfirmation(Number.NaN) === false
)

const root = process.cwd()
const uiFilesToAudit = [
  'components/vault/bulk-delete-dialog.tsx',
  'components/vault/batches-cleanup-bar.tsx',
  'components/vault/sheet-migration-dialog.tsx',
  'components/vault/plain-bulk-delete-confirm.tsx',
  'components/vault/vault-list.tsx',
  'components/vault/storage-management-panel.tsx',
  'components/vault/address-book-panel.tsx',
  'components/vault/vanity-history-tab.tsx',
]

const forbiddenTypedDeleteRe = /Type DELETE|type to confirm|deleteTyped|confirmDeleteText|confirmText/
const allClean = uiFilesToAudit.every((rel) => {
  const src = readFileSync(join(root, rel), 'utf8')
  return !forbiddenTypedDeleteRe.test(src)
})
check('all delete UI components contain zero typed-confirmation inputs or DELETE word prompts', allClean)

console.log(`\nSummary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
