// app/login/page.tsx — Site login page rendering single passcode field and surfacing one-time token fallback errors
import { headers } from 'next/headers'
import { SiteLoginForm } from '@/components/vault/site-login-form'

export interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; token?: string }>
}

export default async function LoginPage({ searchParams }: LoginPageProps): Promise<React.ReactElement> {
  const [resolvedParams, hdrs] = await Promise.all([searchParams, headers()])
  const tokenHeaderError = hdrs.get('x-auth-token-error')
  const initialError =
    tokenHeaderError ||
    resolvedParams.error ||
    (resolvedParams.token ? 'Invalid, expired, or already used one-time login link.' : null)
  const rawNext = resolvedParams.next?.trim()
  const redirectTo =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/login') && rawNext !== '/'
      ? rawNext
      : '/wallets'

  return (
    <main className="max-w-7xl mx-auto">
      <SiteLoginForm initialError={initialError} redirectTo={redirectTo} />
    </main>
  )
}
