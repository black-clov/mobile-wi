'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Clock, FileCheck2, Hourglass } from 'lucide-react';
import Link from 'next/link';
import { DateText } from '@/components/format';
import { KpiGrid } from '@/components/kpi-grid';
import { StatusBadge } from '@/components/status-badge';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Card, CardHeader, HeroCard } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan, useSession } from '@/lib/auth';
import { TIMESHEETS_ENABLED } from '@/lib/features';
import type { Dashboard, Page, PersonRow } from '@/lib/types';
import type { ComponentType } from 'react';

function Stat({
  label,
  value,
  href,
  icon: Icon,
  alert,
}: {
  label: string;
  value: number;
  href?: string;
  icon: ComponentType<{ className?: string }>;
  alert?: boolean;
}) {
  const body = (
    <div className="flex items-center gap-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-navy-soft">
        <Icon className="size-6 text-accent-on-dark" />
      </span>
      <div>
        <p className="font-heading text-3xl font-bold">{value}</p>
        <p className="text-sm text-on-dark-muted">{label}</p>
      </div>
      {alert && value > 0 && (
        <span className="ml-auto size-2.5 rounded-full bg-accent-on-dark" aria-hidden />
      )}
    </div>
  );
  return href ? (
    <Link
      href={href}
      className="block rounded-2xl bg-navy p-5 text-white transition-colors hover:bg-navy-soft"
    >
      {body}
    </Link>
  ) : (
    <HeroCard className="p-5">{body}</HeroCard>
  );
}

/** B2 */
export default function DashboardPage() {
  const t = useT();
  const can = useCan();
  const { user } = useSession();
  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => http<Dashboard>('GET', '/admin/dashboard'),
  });

  return (
    <div>
      <PageHeader
        title={t('dash.hello', { name: user?.firstName ?? '' })}
        subtitle={t('dash.title')}
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <div className="flex flex-col gap-8">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {TIMESHEETS_ENABLED && (
              <>
                <Stat
                  label={t('dash.overdue')}
                  value={q.data.timesheetsOverdue}
                  icon={AlertTriangle}
                  alert
                  href={can('timesheets.view') ? '/timesheets?status=overdue' : undefined}
                />
                <Stat
                  label={t('dash.awaiting')}
                  value={q.data.timesheetsAwaitingClient}
                  icon={Hourglass}
                  href={can('timesheets.view') ? '/timesheets?status=submitted' : undefined}
                />
                <Stat
                  label={t('dash.escalated')}
                  value={q.data.timesheetsEscalated}
                  icon={Clock}
                  alert
                  href={can('timesheets.view') ? '/timesheets?status=submitted' : undefined}
                />
              </>
            )}
            <Stat
              label={t('dash.toReview')}
              value={q.data.documentsToReview}
              icon={FileCheck2}
              alert
              href={can('documents.queue') ? '/documents' : undefined}
            />
          </div>

          <Card>
            <CardHeader title={t('dash.ending')} />
            {q.data.assignmentsEnding.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">{t('dash.endingEmpty')}</p>
            ) : (
              <Table>
                <thead>
                  <Tr>
                    <Th>{t('asg.consultant')}</Th>
                    <Th>{t('asg.role')}</Th>
                    <Th>{t('asg.client')}</Th>
                    <Th>{t('asg.end')}</Th>
                  </Tr>
                </thead>
                <tbody>
                  {q.data.assignmentsEnding.map((a) => (
                    <Tr key={a.id}>
                      <Td>
                        <Link
                          href={`/people/${a.personId}`}
                          className="font-semibold hover:underline"
                        >
                          {a.personName}
                        </Link>
                      </Td>
                      <Td>{a.roleTitle}</Td>
                      <Td>{a.clientName}</Td>
                      <Td className="font-semibold text-accent-text">
                        <DateText value={a.endDate} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          {can('welcome.view') && <Arrivals />}

          <section aria-labelledby="kpis">
            <h2 id="kpis" className="mb-4 text-xl font-bold">
              {t('dash.kpis')}
            </h2>
            <KpiGrid kpis={q.data.kpis} />
          </section>
        </div>
      )}
    </div>
  );
}

/** V1 step 1 · new hires about to start, so HR can prepare their first day. */
function Arrivals() {
  const t = useT();
  const q = useQuery({
    queryKey: ['dashboard', 'arrivals'],
    queryFn: async () => {
      const pages = await Promise.all(
        (['onboarding'] as const).map((status) =>
          http<Page<PersonRow>>('GET', '/admin/people', { query: { status, limit: 10 } }),
        ),
      );
      return pages.flatMap((p) => p.data);
    },
  });
  return (
    <Card>
      <CardHeader title={t('dash.arrivals')} />
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-muted">{t('dash.arrivalsEmpty')}</p>
      )}
      {q.data && q.data.length > 0 && (
        <ul className="divide-y divide-line">
          {q.data.map((p) => (
            <li key={p.id}>
              <Link
                href={`/people/${p.id}`}
                className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-neutral-soft"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{p.email}</span>
                </span>
                <StatusBadge kind="personStatus" value={p.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
