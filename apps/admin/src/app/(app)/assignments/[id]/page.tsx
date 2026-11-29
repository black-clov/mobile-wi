'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AssignmentForm } from '@/components/assignment-form';
import { BackLink } from '@/components/back-link';
import { DateText, Money } from '@/components/format';
import { ErrorState, Loading } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, HeroCard } from '@/components/ui/card';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { AssignmentView } from '@/lib/types';

/** B5: assignment detail and edit form (delivery managers). */
export default function AssignmentPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const can = useCan();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const q = useQuery({
    queryKey: ['assignment', id],
    queryFn: () => http<AssignmentView>('GET', `/admin/assignments/${id}`),
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data;
  const row = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/assignments" label={t('asg.title')} />
      <HeroCard>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent-on-dark">
          {t('asg.title')}
        </p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{a.roleTitle}</h1>
        <p className="mt-1 text-on-dark-muted">
          <Link href={`/people/${a.personId}`} className="font-semibold text-white hover:underline">
            {a.personName}
          </Link>{' '}
          · {a.clientName} · {a.location ?? t(`workMode.${a.workMode}`)}
        </p>
      </HeroCard>
      <Card>
        <CardHeader
          title={t('common.details')}
          actions={
            can('assignments.edit') &&
            !editing && (
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden />
                {t('common.edit')}
              </Button>
            )
          }
        />
        <CardBody>
          {editing ? (
            <AssignmentForm
              initial={a}
              submitLabel={t('common.save')}
              onCancel={() => setEditing(false)}
              onSave={async (data) => {
                await http('PATCH', `/admin/assignments/${id}`, { body: data });
                await qc.invalidateQueries({ queryKey: ['assignment', id] });
                await qc.invalidateQueries({ queryKey: ['assignments'] });
                setEditing(false);
              }}
            />
          ) : (
            <dl className="grid gap-4 sm:grid-cols-3">
              {row(t('common.status'), <StatusBadge kind="asgStatus" value={a.status} />)}
              {row(t('asg.start'), <DateText value={a.startDate} />)}
              {row(t('asg.end'), <DateText value={a.endDate} />)}
              {row(t('asg.workMode'), t(`workMode.${a.workMode}`))}
              {row(t('asg.frequency'), t(`freq.${a.timesheetFrequency}`))}
              {row(t('asg.dailyRate'), <Money minor={a.dailyRateMinor} currency={a.currency} />)}
              {row(t('ts.manager'), a.managerName ?? '—')}
              {row(t('asg.approvers'), a.approvers.map((x) => x.name).join(', ') || '—')}
            </dl>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
