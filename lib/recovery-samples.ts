// lib/recovery-samples.ts — Public BIP-39 test vector fixtures for the Recover page
import type { DerivationPresetId } from '@/lib/derive'
import type { RecoveryCellHint, RecoverySearchMode } from '@/lib/recovery-helpers'

export type RecoverySampleId = 'A' | 'B' | 'C'

export interface RecoverySampleFixture {
  id: RecoverySampleId
  label: string
  phrasePreview: string
  fullPhrase: string
  wordCount: 12 | 24
  mode: RecoverySearchMode
  words: string[]
  targetAddress: string
  presetId: DerivationPresetId
  indexFrom: number
  indexTo: number
  hints: Record<number, RecoveryCellHint>
}

export const PUBLIC_TEST_VECTOR_BADGE_TEXT = 'Public test vector, never use for funds'

export const RECOVERY_SAMPLE_FIXTURES: readonly RecoverySampleFixture[] = [
  {
    id: 'A',
    label: 'Sample A — Hardhat ("test" × 11 + "?", 1 missing, MetaMask index 0)',
    phrasePreview: 'test test test test test test test test test test test ?',
    fullPhrase: 'test test test test test test test test test test test junk',
    wordCount: 12,
    mode: 'missing',
    words: ['test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', '?'],
    targetAddress: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    presetId: 'metamask',
    indexFrom: 0,
    indexTo: 0,
    hints: {},
  },
  {
    id: 'B',
    label: 'Sample B — 11× "abandon" + "?" (1 missing, MetaMask index 0)',
    phrasePreview: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon ?',
    fullPhrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    wordCount: 12,
    mode: 'missing',
    words: [
      'abandon', 'abandon', 'abandon', 'abandon', 'abandon', 'abandon',
      'abandon', 'abandon', 'abandon', 'abandon', 'abandon', '?',
    ],
    targetAddress: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
    presetId: 'metamask',
    indexFrom: 0,
    indexTo: 0,
    hints: {},
  },
  {
    id: 'C',
    label: 'Sample C — Hardhat words 11 & 12 missing, hints "t" & "j" (2 missing, fast)',
    phrasePreview: 'test test test test test test test test test test ? ?',
    fullPhrase: 'test test test test test test test test test test test junk',
    wordCount: 12,
    mode: 'missing',
    words: ['test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', 'test', '?', '?'],
    targetAddress: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    presetId: 'metamask',
    indexFrom: 0,
    indexTo: 0,
    hints: {
      10: { prefix: 't', length: null },
      11: { prefix: 'j', length: null },
    },
  },
]

export const getRecoverySampleById = (id: string): RecoverySampleFixture | undefined =>
  RECOVERY_SAMPLE_FIXTURES.find((sample) => sample.id === id)
