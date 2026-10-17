// app/layout.tsx — Root application shell with Plus Jakarta Sans, JetBrains Mono, and Top Bar
import type { Metadata } from 'next'
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google'
import { Header } from '@/components/layout/header'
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
  title: 'SeedHunter',
  description:
    'Cryptographic seed phrase and key management utility with strict reveal boundaries.',
  openGraph: {
    title: 'SeedHunter',
    description:
      'Cryptographic seed phrase and key management utility with strict reveal boundaries.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SeedHunter',
    description:
      'Cryptographic seed phrase and key management utility with strict reveal boundaries.',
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
        {children}
      </body>
    </html>
  )
}
