// app/login/page.tsx — Site passcode login page reading middleware token error header and redirect target
import React from 'react'
import { headers } from 'next/headers'
import { SiteLoginForm } from '@/components/vault/site-login-form'

export interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function LoginPage({ searchParams }: LoginPageProps): Promise<React.ReactElement> {
  const [resolvedParams, reqHeaders] = await Promise.all([searchParams, headers()])
  const rawNext = resolvedParams.next
  const nextStr = Array.isArray(rawNext) ? rawNext[0] : rawNext
  const tokenError = reqHeaders.get('x-auth-token-error')

  return <SiteLoginForm initialError={tokenError} redirectTo={nextStr} />
}
