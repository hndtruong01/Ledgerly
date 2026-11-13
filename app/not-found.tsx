// app/not-found.tsx — 404 Not Found fallback page
import React from 'react'
import Link from 'next/link'

export default function NotFoundPage(): React.ReactElement {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4 space-y-4">
      <h1 className="text-2xl font-bold text-slate-100 font-mono">404 — Page Not Found</h1>
      <p className="text-xs text-slate-400 max-w-md">
        The requested route does not exist in Ledgerly.
      </p>
      <Link
        href="/wallets"
        className="px-4 py-2 rounded-md text-xs font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 transition-colors"
      >
        Go to Wallets
      </Link>
    </div>
  )
}
