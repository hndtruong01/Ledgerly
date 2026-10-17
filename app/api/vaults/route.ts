import { NextResponse } from 'next/server';

// Placeholder: GET/POST routes for public vault item metadata (never returns secrets/seed phrases/private keys)
export async function GET() {
  return NextResponse.json({ items: [] });
}
