// app/not-found.tsx — Custom 404 page for Ledgerly
import Link from 'next/link'

const NotFoundPage = (): React.ReactElement => {
  return (
    <main className="min-h-[calc(100vh-65px)] flex items-center justify-center p-6">
      <div className="max-w-md w-full border border-slate-800 bg-slate-900/50 rounded-lg p-6 text-center space-y-4">
        <h1 className="text-lg font-bold text-slate-100">
          404 · Page Not Found
        </h1>
        <p className="text-xs text-slate-400">
          The requested Ledgerly route does not exist.
        </p>
        <div>
          <Link
            href="/wallets"
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-md"
          >
            Return to Ledgerly Wallets
          </Link>
        </div>
      </div>
    </main>
  )
}

export default NotFoundPage
