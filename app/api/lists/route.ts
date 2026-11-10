// app/api/lists/route.ts — Persistent named wallet lists and list memberships API (GET, POST create/delete/add/move)
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE_NAME, validateSessionToken } from '@/lib/auth/session'
import {
  assignUserWalletListMembers,
  deleteUserWalletList,
  fetchUserListsAndMembers,
  upsertUserWalletList,
} from '@/lib/db/lists-db'

export const dynamic = 'force-dynamic'

const NamedListColorSchema = z.enum([
  'emerald',
  'sky',
  'amber',
  'violet',
  'rose',
  'indigo',
  'cyan',
])

const MemberInputSchema = z.object({
  walletId: z.string().trim().max(120).optional(),
  address: z.string().trim().min(1).max(160),
  chain: z.string().trim().min(1).max(64).default('ethereum'),
})

const PostActionSchema = z.discriminatedUnion('action', [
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

const resolveUserId = async (request: NextRequest): Promise<string> => {
  const token =
    request.nextUrl.searchParams.get('session')?.trim() ||
    request.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  if (token) {
    const valid = await validateSessionToken(token)
    if (valid?.user.id) return valid.user.id
  }
  return 'site-owner'
}

export const GET = async (request: NextRequest): Promise<NextResponse> => {
  try {
    const userId = await resolveUserId(request)
    const data = await fetchUserListsAndMembers(userId)
    return NextResponse.json({ ok: true, lists: data.lists, memberships: data.memberships }, { status: 200 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load wallet lists'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export const POST = async (request: NextRequest): Promise<NextResponse> => {
  try {
    const raw: unknown = await request.json()
    const parsed = PostActionSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid list payload', details: parsed.error.flatten() }, { status: 400 })
    }
    const payload = parsed.data
    const userId = await resolveUserId(request)

    if (payload.action === 'createList') {
      const list = await upsertUserWalletList(userId, {
        id: payload.id,
        name: payload.name,
        color: payload.color,
      })
      return NextResponse.json({ ok: true, list }, { status: 200 })
    }

    if (payload.action === 'deleteList') {
      await deleteUserWalletList(userId, payload.listId)
      return NextResponse.json({ ok: true, deletedId: payload.listId }, { status: 200 })
    }

    const mode: 'add' | 'move' = payload.action === 'moveMembers' ? 'move' : 'add'
    const updatedCount = await assignUserWalletListMembers(userId, {
      listId: payload.listId,
      mode,
      members: payload.members,
    })
    return NextResponse.json({ ok: true, updatedCount, mode, listId: payload.listId }, { status: 200 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update wallet lists'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
