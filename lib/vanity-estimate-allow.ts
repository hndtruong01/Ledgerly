// lib/vanity-estimate-allow.ts — Pure non-blocking Vanity Run allowance decision (warnings only; never blocks on time estimate)
import { CONFIRM_EXPECTED_SECONDS, formatDurationEta, MAX_ALLOWED_EXPECTED_SECONDS } from '@/lib/vanity-rules'

export type VanityEstimateWarningSeverity = 'none' | 'warn-24h' | 'warn-30d' | 'warn-over9'

export interface VanityRunAllowanceInput {
  valid: boolean
  error?: string | null
  expectedSeconds: number
  positionCount?: number
}

export interface VanityRunAllowanceResult {
  canStart: boolean
  severity: VanityEstimateWarningSeverity
  warningNote: string | null
  invalidReason: string | null
}

export const evaluateVanityRunAllowance = (input: VanityRunAllowanceInput): VanityRunAllowanceResult => {
  if (!input.valid) {
    return {
      canStart: false,
      severity: 'none',
      warningNote: null,
      invalidReason: input.error ?? 'Pattern configuration is invalid.',
    }
  }

  const secs = Number.isFinite(input.expectedSeconds) ? Math.max(0, input.expectedSeconds) : 0
  const posCount = input.positionCount ?? 0
  const eta = formatDurationEta(secs)

  if (secs > MAX_ALLOWED_EXPECTED_SECONDS) {
    return {
      canStart: true,
      severity: 'warn-30d',
      warningNote: `Very high compute estimate (~${eta}, >30 days expected). Start remains allowed; stop limits still apply.`,
      invalidReason: null,
    }
  }

  if (posCount > 9) {
    return {
      canStart: true,
      severity: 'warn-over9',
      warningNote: `High compute estimate (${posCount} constrained positions, ~${eta}). Start remains allowed; stop limits still apply.`,
      invalidReason: null,
    }
  }

  if (secs > CONFIRM_EXPECTED_SECONDS) {
    return {
      canStart: true,
      severity: 'warn-24h',
      warningNote: `High compute estimate (~${eta}, >24h expected). Start remains allowed; stop limits still apply.`,
      invalidReason: null,
    }
  }

  return {
    canStart: true,
    severity: 'none',
    warningNote: null,
    invalidReason: null,
  }
}
