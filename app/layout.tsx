// app/layout.tsx — Root application shell for Ledgerly with Header and safe-area-aware MobileBottomNav (<768px)
import type { Metadata } from 'next'
import { Header } from '@/components/layout/header'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import './globals.css'

export const metadata: Metadata = {
  title: 'Ledgerly',
  description:
    'Ledgerly — Cryptographic HD wallet, multi-chain balance inspector, and WebCrypto vault.',
  openGraph: {
    title: 'Ledgerly',
    description:
      'Ledgerly — Cryptographic HD wallet, multi-chain balance inspector, and WebCrypto vault.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ledgerly',
    description:
      'Ledgerly — Cryptographic HD wallet, multi-chain balance inspector, and WebCrypto vault.',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  return (
    <html lang="en" className="dark">
      <body
        suppressHydrationWarning
        className="min-h-screen max-w-[100vw] overflow-x-hidden bg-slate-950 text-slate-100 font-sans antialiased selection:bg-sky-500/30 selection:text-sky-200 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0"
      >
        <Header />
        {children}
        <MobileBottomNav />
      </body>
    </html>
  )
}
