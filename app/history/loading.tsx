import { AppShell } from '@/app/src/components/app/app-shell';
import { HistorySkeleton } from '../_states/skeletons';

export default function HistoryLoading() {
  return (
    <AppShell crumb="History">
      <HistorySkeleton />
    </AppShell>
  );
}
