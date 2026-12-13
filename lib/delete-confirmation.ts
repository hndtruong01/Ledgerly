// lib/delete-confirmation.ts — Pure threshold decision helper for immediate single/small deletes vs plain >=10 bulk confirmation
export const BULK_DELETE_CONFIRM_THRESHOLD = 10

export type DeleteConfirmationDecision = 'immediate' | 'plain-dialog'

export const needsDeleteConfirmation = (count: number): boolean =>
  Number.isFinite(count) && count >= BULK_DELETE_CONFIRM_THRESHOLD

export const getDeleteFlowDecision = (count: number): DeleteConfirmationDecision =>
  needsDeleteConfirmation(count) ? 'plain-dialog' : 'immediate'
