import { AppShell } from '@/app/src/components/app/app-shell';
import { DashboardSkeleton } from '../_states/skeletons';

export default function DashboardLoading() {
  return (
    <AppShell crumb="Home">
      <DashboardSkeleton />
    </AppShell>
  );
}
