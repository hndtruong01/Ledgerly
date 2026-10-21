// app/balances/page.tsx — Redirects /balances to /wallets
import { redirect } from 'next/navigation'

const BalancesPage = (): never => {
  redirect('/wallets')
}

export default BalancesPage
