// app/layout.tsx — Root application layout with Header, MobileBottomNav, and dark theme shell
import React from 'react'
import type { Metadata } from 'next'
import { Header } from '@/components/layout/header'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import './globals.css'

export const metadata: Metadata = {
  title: 'Ledgerly',
  description: 'Ledgerly — Cryptographic HD wallet, multi-chain balance inspector, and WebCrypto vault.',
  openGraph: {
    title: 'Ledgerly',
    description: 'Ledgerly — Cryptographic HD wallet, multi-chain balance inspector, and WebCrypto vault.',
  },
}

export interface RootLayoutProps {
  children: React.ReactNode
}

export default function RootLayout({ children }: RootLayoutProps): React.ReactElement {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-200">
        <Header />
        <main className="mx-auto max-w-7xl px-3 sm:px-6 py-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-10 overflow-x-clip">
          {children}
        </main>
        <MobileBottomNav />
      </body>
    </html>
  )
}
