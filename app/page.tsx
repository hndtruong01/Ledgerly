// app/page.tsx — Home dashboard computed strictly from stored local data with zero network calls or balance checks on load
import { HomeDashboard } from '@/components/vault/home-dashboard'

const HomePage = (): React.ReactElement => {
  return <HomeDashboard />
}

export default HomePage
