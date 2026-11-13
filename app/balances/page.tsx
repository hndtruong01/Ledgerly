// app/balances/page.tsx — Legacy /balances route redirecting to /wallets
import { redirect } from 'next/navigation'

export default function BalancesRedirectPage(): never {
  redirect('/wallets')
}
