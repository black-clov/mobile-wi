'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Mail, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { Money } from '@/components/format';
import { ErrorState, Loading } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, HeroCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n } from '@/i18n';
import { ApiError, client, errorMessage, http, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtNumber, fmtWeekday } from '@/lib/format';

/** B6 detail: days, totals, approval state and staff actions (TS-08, TS-12). */
export default function TimesheetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const [aob, setAob] = useState(false);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['timesheet', id],
    queryFn: () =>
      unwrap(client.GET('/api/v1/admin/timesheets/{id}', { params: { path: { id } } })),
  });

  const approve = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST('/api/v1/admin/timesheets/{id}/approve-on-behalf', {
          params: { path: { id } },
          body: { reason },
        }),
      ),
    onSuccess: (data) => {
      qc.setQueryData(['timesheet', id], data);
      qc.invalidateQueries({ queryKey: ['timesheets'] });
      setAob(false);
      setReason('');
      setNotice(t('ts.approved'));
    },
  });
  const resend = useMutation({
    mutationFn: () => http('POST', `/admin/timesheets/${id}/resend-approval`),
    onSuccess: () => setNotice(t('ts.resent')),
    onError: (e) => setActionError(errorMessage(e, t('common.error'))),
  });
  const pdf = useMutation({
    mutationFn: async () => {
      const win = window.open('', '_blank');
      if (win) win.opener = null;
      try {
        const { url } = await unwrap(
          client.GET('/api/v1/admin/timesheets/{id}/pdf', { params: { path: { id } } }),
        );
        if (win) win.location.href = url;
        else window.location.assign(url);
      } catch (e) {
        win?.close();
        throw e;
      }
    },
    onError: (e) => setActionError(errorMessage(e, t('common.error'))),
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const ts = q.data;
  const approveError = approve.error instanceof ApiError ? approve.error : null;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/timesheets" label={t('ts.title')} />

      <HeroCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent-on-dark">
              {t('ts.periodLabel')}
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              {fmtDate(ts.periodStart, locale, { day: 'numeric', month: 'short' })} –{' '}
              {fmtDate(ts.periodEnd, locale)}
            </h1>
            <p className="mt-2 text-on-dark-muted">
              <Link
                href={`/people/${ts.consultant.personId}`}
                className="font-semibold text-white hover:underline"
              >
                {ts.consultant.name}
              </Link>{' '}
              · {ts.assignment.roleTitle} · {ts.assignment.clientName}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge kind="tsStatus" value={ts.status} />
            {ts.overdue && <StatusBadge kind="tsStatus" value="overdue" />}
          </div>
        </div>
        <dl className="mt-6 grid gap-4 border-t border-navy-line pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-on-dark-muted">{t('ts.daysWorked')}</dt>
            <dd className="font-heading text-2xl font-bold">{fmtNumber(ts.daysWorked, locale)}</dd>
          </div>
          <div>
            <dt className="text-xs text-on-dark-muted">{t('ts.dailyRate')}</dt>
            <dd className="font-heading text-2xl font-bold">
              <Money minor={ts.dailyRateMinor} currency={ts.currency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-on-dark-muted">{t('ts.amount')}</dt>
            <dd className="font-heading text-2xl font-bold text-accent-on-dark">
              <Money minor={ts.amountMinor} currency={ts.currency} />
            </dd>
          </div>
        </dl>
      </HeroCard>

      <FormSuccess message={notice} />
      <FormError message={actionError} />

      {(ts.decidedAt || ts.awaitingClientSince || ts.escalatedAt) && (
        <Card className="flex flex-col gap-2 p-5 text-sm">
          {ts.awaitingClientSince && (
            <p>{t('ts.awaitingSince', { date: fmtDateTime(ts.awaitingClientSince, locale) })}</p>
          )}
          {ts.escalatedAt && (
            <p className="font-semibold text-danger">
              {t('ts.escalated', { date: fmtDateTime(ts.escalatedAt, locale) })}
            </p>
          )}
          {ts.decidedAt && (
            <p>
              {t('ts.decidedBy', {
                name: ts.decidedByName ?? '—',
                date: fmtDateTime(ts.decidedAt, locale),
              })}
            </p>
          )}
          {ts.onBehalf && <Badge tone="info">{t('ts.onBehalf')}</Badge>}
          {ts.decisionComment && (
            <p className="rounded-xl bg-bg px-3 py-2">
              <span className="font-semibold">
                {ts.status === 'rejected' ? t('ts.comment') : t('ts.reason')} :{' '}
              </span>
              {ts.decisionComment}
            </p>
          )}
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {ts.status === 'submitted' && can('timesheets.approveOnBehalf') && (
          <Button onClick={() => setAob(true)}>
            <ShieldCheck className="size-4" aria-hidden />
            {t('ts.approveOnBehalf')}
          </Button>
        )}
        {ts.status === 'submitted' && can('timesheets.resend') && (
          <Button variant="secondary" onClick={() => resend.mutate()} loading={resend.isPending}>
            <Mail className="size-4" aria-hidden />
            {t('ts.resend')}
          </Button>
        )}
        {ts.status === 'approved' && (
          <Button variant="secondary" onClick={() => pdf.mutate()} loading={pdf.isPending}>
            <Download className="size-4" aria-hidden />
            {t('ts.pdf')}
          </Button>
        )}
      </div>

      <Card>
        <CardHeader
          title={t('ts.days')}
          subtitle={`${t(`freq.${ts.assignment.timesheetFrequency}`)} · ${t(`workMode.${ts.assignment.workMode}`)}`}
        />
        <Table>
          <thead>
            <Tr>
              <Th>{t('common.date')}</Th>
              <Th>{t('ts.value')}</Th>
              <Th>{t('ts.detail')}</Th>
              <Th>{t('common.notes')}</Th>
            </Tr>
          </thead>
          <tbody>
            {ts.days.map((d) => (
              <Tr key={d.date}>
                <Td className="whitespace-nowrap font-semibold">{fmtWeekday(d.date, locale)}</Td>
                <Td>
                  {d.value ? (
                    t(`day.${d.value}`)
                  ) : (
                    <span className="text-muted">{t('day.empty')}</span>
                  )}
                </Td>
                <Td>
                  {d.value === 'off' && d.offReason ? (
                    <Badge tone="neutral">{d.holidayLabel ?? t(`offReason.${d.offReason}`)}</Badge>
                  ) : d.location ? (
                    <Badge tone="info">{t(`location.${d.location}`)}</Badge>
                  ) : null}
                </Td>
                <Td className="text-muted">{d.note}</Td>
              </Tr>
            ))}
            <Tr>
              <Td className="font-bold">{t('common.total')}</Td>
              <Td className="font-bold tabular-nums">{fmtNumber(ts.daysWorked, locale)}</Td>
              <Td />
              <Td />
            </Tr>
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader title={t('ts.approvers')} />
        <ul className="divide-y divide-line">
          {ts.approvers.map((a) => (
            <li key={a.contactId} className="px-5 py-3 text-sm">
              <span className="font-semibold">{a.name}</span> ·{' '}
              <a className="text-accent-text hover:underline" href={`mailto:${a.email}`}>
                {a.email}
              </a>
            </li>
          ))}
          {ts.manager && (
            <li className="px-5 py-3 text-sm text-muted">
              {t('ts.manager')} : {ts.manager.name}
            </li>
          )}
        </ul>
      </Card>

      <Dialog
        open={aob}
        onClose={() => setAob(false)}
        title={t('ts.approveOnBehalf')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAob(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => approve.mutate()}
              loading={approve.isPending}
              disabled={reason.trim().length < 3}
            >
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">{t('ts.approveOnBehalfHelp')}</p>
          <Field label={t('ts.reason')} required>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
          </Field>
          {approveError && (
            <FormError
              message={
                approveError.problem.detail
                  ? `${approveError.problem.title}. ${approveError.problem.detail}`
                  : approveError.problem.title
              }
            />
          )}
        </div>
      </Dialog>
    </div>
  );
}
