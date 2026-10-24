// app/activity/page.tsx — Activity page with Address Lookup and Live Network Feed tabs
import { ActivityPanel } from '@/components/vault/activity-panel'

const ActivityPage = (): React.ReactElement => {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <ActivityPanel />
    </main>
  )
}

export default ActivityPage
