// scripts/test-vanity-random.ts — Audit script verifying independent 32-byte base keys and zero overlap across two 1000-candidate sessions
import { createVanityStepper, type ActiveWorkerPattern } from '../lib/vanity'

const runRandomnessAudit = (): void => {
  const dummyPatterns: ActiveWorkerPattern[] = [
    {
      id: 'audit-pat',
      mode: 'prefix',
      label: 'Audit',
      cleanPrefix: 'ffffffffffff',
      cleanSuffix: '',
      length: 12,
      freeChars: false,
      caseSensitive: false,
    },
  ]

  const session1Addresses: string[] = []
  const session2Addresses: string[] = []

  const stepper1 = createVanityStepper((addr) => {
    session1Addresses.push(addr)
  })
  const stepper2 = createVanityStepper((addr) => {
    session2Addresses.push(addr)
  })

  stepper1.stepBatch(dummyPatterns, 1000)
  stepper2.stepBatch(dummyPatterns, 1000)

  const set1 = new Set(session1Addresses.map((a) => a.toLowerCase()))
  let overlapCount = 0
  for (const addr of session2Addresses) {
    if (set1.has(addr.toLowerCase())) {
      overlapCount += 1
    }
  }

  const baseKeyDigest1 = stepper1.getBaseKeyDigestHex()
  const baseKeyDigest2 = stepper2.getBaseKeyDigestHex()
  const baseKeysDiffer = Boolean(baseKeyDigest1 && baseKeyDigest2 && baseKeyDigest1 !== baseKeyDigest2)

  process.stdout.write(`Session 1 total candidates: ${session1Addresses.length}\n`)
  process.stdout.write(`Session 1 first 3 PUBLIC addresses:\n`)
  for (const addr of session1Addresses.slice(0, 3)) {
    process.stdout.write(`  ${addr}\n`)
  }

  process.stdout.write(`Session 2 total candidates: ${session2Addresses.length}\n`)
  process.stdout.write(`Session 2 first 3 PUBLIC addresses:\n`)
  for (const addr of session2Addresses.slice(0, 3)) {
    process.stdout.write(`  ${addr}\n`)
  }

  process.stdout.write(`Overlap count across 1000 vs 1000 candidates: ${overlapCount}\n`)
  process.stdout.write(`32-byte base keys differ (verified without printing keys): ${baseKeysDiffer}\n`)

  if (session1Addresses.length !== 1000 || session2Addresses.length !== 1000 || overlapCount !== 0 || !baseKeysDiffer) {
    process.exitCode = 1
  }
}

runRandomnessAudit()
