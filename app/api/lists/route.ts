// app/api/lists/route.ts — Named wallet lists and membership CRUD endpoint
import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE_NAME, validateSessionToken } from '@/lib/auth/session'
import {
  assignUserWalletListMembers,
  deleteUserWalletList,
  fetchUserListsAndMembers,
  upsertUserWalletList,
} from '@/lib/db/lists-db'
import { PostActionSchema } from '@/lib/validations/lists'

const resolveUserId = async (req: NextRequest): Promise<string> => {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value?.trim()
  const sessionData = await validateSessionToken(token)
  return sessionData?.user.id ?? 'site-owner'
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await resolveUserId(req)
    const data = await fetchUserListsAndMembers(userId)
    return NextResponse.json({ ok: true, ...data })
  } catch {
    return NextResponse.json({ ok: false, lists: [], memberships: [] }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await resolveUserId(req)
    const rawBody: unknown = await req.json().catch(() => null)
    const parsed = PostActionSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid list action payload' },
        { status: 400 },
      )
    }

    const payload = parsed.data
    if (payload.action === 'createList') {
      const list = await upsertUserWalletList(userId, {
        id: payload.id,
        name: payload.name,
        color: payload.color,
      })
      return NextResponse.json({ ok: true, list })
    }

    if (payload.action === 'deleteList') {
      await deleteUserWalletList(userId, payload.listId)
      return NextResponse.json({ ok: true })
    }

    const updatedCount = await assignUserWalletListMembers(userId, {
      listId: payload.listId,
      mode: payload.action === 'moveMembers' ? 'move' : 'add',
      members: payload.members,
    })
    return NextResponse.json({ ok: true, updatedCount })
  } catch {
    return NextResponse.json({ ok: false, error: 'List operation failed' }, { status: 500 })
  }
}
