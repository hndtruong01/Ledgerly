// app/layout.tsx — Root application shell for Ledgerly with Plus Jakarta Sans, JetBrains Mono, Header, and VaultLockGate
import type { Metadata } from 'next'
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google'
import { Header } from '@/components/layout/header'
import { VaultLockGate } from '@/components/vault/vault-lock-gate'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700'],
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500', '600'],
})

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
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased selection:bg-sky-500/30 selection:text-sky-200"
      >
        <Header />
        <VaultLockGate>{children}</VaultLockGate>
      </body>
    </html>
  )
}
