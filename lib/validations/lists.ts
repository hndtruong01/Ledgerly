// lib/validations/lists.ts — Zod validation schemas for named wallet lists and memberships API
import { z } from 'zod'

export const NamedListColorSchema = z.enum([
  'emerald',
  'sky',
  'amber',
  'violet',
  'rose',
  'indigo',
  'cyan',
])

export const MemberInputSchema = z.object({
  walletId: z.string().trim().max(120).optional(),
  address: z.string().trim().min(1).max(160),
  chain: z.string().trim().min(1).max(64).default('ethereum'),
})

export const PostActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('createList'),
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(32),
    color: NamedListColorSchema.default('violet'),
  }),
  z.object({
    action: z.literal('deleteList'),
    listId: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal('addMembers'),
    listId: z.string().trim().min(1).max(80),
    members: z.array(MemberInputSchema).min(1).max(5000),
  }),
  z.object({
    action: z.literal('moveMembers'),
    listId: z.string().trim().min(1).max(80),
    members: z.array(MemberInputSchema).min(1).max(5000),
  }),
])

export type PostActionPayload = z.infer<typeof PostActionSchema>
