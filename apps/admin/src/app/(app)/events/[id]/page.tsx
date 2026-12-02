'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CalendarX2, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { eventKey, eventsKey, fmtEventWhen, useEvent } from '@/lib/events';
import { fmtDateTime } from '@/lib/format';
import { MULTI_ENTITY } from '@/lib/entities';

/** V1 step 3 · one event: details, people going and the waiting list; HR edits or cancels it. */
export default function EventPage() {
  const { t, locale } = useI18n();
  const can = useCan();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useEvent(id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function cancel() {
    if (!reason.trim()) return setError(t('ev.cancelReasonRequired'));
    setBusy(true);
    setError(null);
    try {
      const updated = await unwrap(
        client.POST('/api/v1/admin/events/{id}/cancel', {
          params: { path: { id } },
          body: { reason },
        }),
      );
      qc.setQueryData(eventKey(id), updated);
      await qc.invalidateQueries({ queryKey: eventsKey });
      setCancelOpen(false);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const going = e.attendees.filter((a) => a.status === 'going');
  const waiting = e.attendees.filter((a) => a.status === 'waitlist');
  const manage = can('events.manage') && !e.cancelled && !e.past;

  return (
    <div>
      <PageHeader
        title={e.title}
        subtitle={`${t(`ev.cat.${e.category}` as MessageKey)} · ${fmtEventWhen(e, locale)}`}
        back={<BackLink href="/events" label={t('ev.title')} />}
        actions={
          manage && (
            <>
              <Link href={`/events/${id}/edit`}>
                <Button variant="secondary">
                  <Pencil className="size-4" aria-hidden />
                  {t('common.edit')}
                </Button>
              </Link>
              <Button variant="danger" onClick={() => setCancelOpen(true)}>
                <CalendarX2 className="size-4" aria-hidden />
                {t('ev.cancel')}
              </Button>
            </>
          )
        }
      />

      {e.cancelled && (
        <Card className="mb-4 border-danger/30">
          <CardBody>
            <Badge tone="danger">{t('ev.cancelled')}</Badge>
            {e.cancelReason && <p className="mt-2 text-sm">{e.cancelReason}</p>}
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title={t('ev.details')} />
          <CardBody>
            {e.photoUrl && (
              <img src={e.photoUrl} alt="" className="mb-4 h-40 w-full rounded-xl object-cover" />
            )}
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="text-muted">{t('ev.col.place')}</dt>
                <dd className="font-medium">
                  {e.locationLabel}
                  {e.address && <span className="block text-muted">{e.address}</span>}
                </dd>
              </div>
              {MULTI_ENTITY && (
                <div>
                  <dt className="text-muted">{t('ev.col.for')}</dt>
                  <dd className="font-medium">
                    {e.entity ? t(`entity.${e.entity}` as MessageKey) : t('ev.entity.all')}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-muted">{t('ev.col.going')}</dt>
                <dd className="font-medium">
                  {e.capacity
                    ? t('ev.goingOf', { going: e.goingCount, capacity: e.capacity })
                    : t('ev.going', { going: e.goingCount })}
                </dd>
              </div>
              {e.registrationClosesAt && (
                <div>
                  <dt className="text-muted">{t('ev.form.closes')}</dt>
                  <dd className="font-medium">{fmtDateTime(e.registrationClosesAt, locale)}</dd>
                </div>
              )}
              {e.description && (
                <div>
                  <dt className="text-muted">{t('ev.form.descriptionFr')}</dt>
                  <dd className="whitespace-pre-line">{e.description}</dd>
                </div>
              )}
            </dl>
          </CardBody>
        </Card>

        <Card className="overflow-x-auto lg:col-span-2">
          <CardHeader title={t('ev.attendees', { count: going.length })} />
          {e.attendees.length === 0 ? (
            <Empty>{t('ev.noAttendees')}</Empty>
          ) : (
            <Table>
              <thead>
                <Tr>
                  <Th>{t('ev.col.person')}</Th>
                  <Th>{t('ev.col.team')}</Th>
                  <Th>{t('ev.col.status')}</Th>
                  <Th>{t('ev.col.registered')}</Th>
                </Tr>
              </thead>
              <tbody>
                {[...going, ...waiting].map((a) => (
                  <Tr key={a.personId}>
                    <Td>{a.name}</Td>
                    <Td className="text-sm">{a.team ?? '—'}</Td>
                    <Td>
                      {a.status === 'going' ? (
                        <Badge tone="success">{t('ev.status.going')}</Badge>
                      ) : (
                        <Badge tone="warning">
                          {t('ev.status.waitlist', { position: waiting.indexOf(a) + 1 })}
                        </Badge>
                      )}
                    </Td>
                    <Td className="text-sm">{fmtDateTime(a.registeredAt, locale)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('ev.cancelTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              {t('common.back')}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void cancel()}>
              {t('ev.cancelConfirm')}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-muted">
          {t('ev.cancelHelp', { count: e.attendees.length })}
        </p>
        <Field label={t('ev.cancelReason')} required>
          <Textarea
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(x) => setReason(x.target.value)}
          />
        </Field>
        <FormError message={error} />
      </Dialog>
    </div>
  );
}
