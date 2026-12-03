import type { HistoryStatus } from '../domain/types';
import { useT } from '../i18n';

export type BadgeStatus = HistoryStatus | 'missing' | 'downloading' | 'available';

export const statusLabels: Record<BadgeStatus, string> = {
  inserted: 'Inserted',
  pasted: 'Pasted',
  copied: 'Copied',
  failed: 'Failed',
  unverified: 'Unverified',
  missing: 'Not downloaded',
  downloading: 'Downloading',
  available: 'On disk',
};

/** Status pill. Text always states the status; color only reinforces it. */
export function Badge({ status, children }: { status: BadgeStatus; children?: string }) {
  const t = useT();
  return <span className={`badge badge--${status}`} data-status={status}>{children ?? t(statusLabels[status])}</span>;
}
