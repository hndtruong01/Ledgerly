// app/api/lists/route.ts — Named wallet lists and membership CRUD endpoint
import { NextRequest, NextResponse } from 'next/server'
import { authenticateSecretRoute } from '@/lib/auth/secret-auth'
import {
  assignUserWalletListMembers,
  deleteUserWalletList,
  fetchUserListsAndMembers,
  upsertUserWalletList,
} from '@/lib/db/lists-db'
import { PostActionSchema } from '@/lib/validations/lists'

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const data = await fetchUserListsAndMembers(auth.ctx.userId)
    return NextResponse.json({ ok: true, ...data })
  } catch {
    return NextResponse.json({ ok: false, lists: [], memberships: [] }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authenticateSecretRoute(req)
    if (!auth.success) return auth.response
    const userId = auth.ctx.userId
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
