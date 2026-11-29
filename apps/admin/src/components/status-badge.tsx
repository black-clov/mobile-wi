'use client';

import { useT, type MessageKey } from '@/i18n';
import { Badge, type Tone } from './ui/badge';

const TONES: Record<string, Tone> = {
  // timesheets
  'tsStatus.draft': 'neutral',
  'tsStatus.submitted': 'warning',
  'tsStatus.approved': 'success',
  'tsStatus.rejected': 'danger',
  'tsStatus.overdue': 'danger',
  // documents
  'docStatus.pending': 'warning',
  'docStatus.in_review': 'warning',
  'docStatus.accepted': 'success',
  'docStatus.rejected': 'danger',
  // checklist
  'itemStatus.todo': 'warning',
  'itemStatus.in_review': 'info',
  'itemStatus.accepted': 'success',
  'itemStatus.done': 'success',
  'itemStatus.rejected': 'danger',
  'itemStatus.staff_pending': 'neutral',
  // assignments / people
  'asgStatus.planned': 'info',
  'asgStatus.active': 'success',
  'asgStatus.ended': 'neutral',
  'personStatus.candidate': 'info',
  'personStatus.onboarding': 'warning',
  'personStatus.consultant': 'success',
  'personStatus.alumni': 'neutral',
  // virus scan
  'scan.pending': 'warning',
  'scan.clean': 'success',
  'scan.infected': 'danger',
  'scan.skipped': 'neutral',
};

type Kind = 'tsStatus' | 'docStatus' | 'itemStatus' | 'asgStatus' | 'personStatus' | 'scan';

export function StatusBadge({ kind, value }: { kind: Kind; value: string | null | undefined }) {
  const t = useT();
  if (!value) return null;
  const key = `${kind}.${value}` as MessageKey;
  return <Badge tone={TONES[key] ?? 'neutral'}>{t(key)}</Badge>;
}
