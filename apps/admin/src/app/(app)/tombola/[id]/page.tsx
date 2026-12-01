'use client';

import { useQueryClient } from '@tanstack/react-query';
import { formatTicket } from '@wirky/shared';
import { Dices, Megaphone, Pencil, PlayCircle, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, FormError } from '@/components/ui/field';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { fmtEventWhen } from '@/lib/events';
import {
  TOMBOLA_STATUS_TONE,
  tombolaKey,
  tombolasKey,
  useTombola,
  type AdminTombola,
} from '@/lib/tombola';

type Action = 'open' | 'draw' | 'announce' | 'delete';

/** V1 step 3 · one tombola: open it, draw the prizes live in order, publish the results. */
export default function TombolaPage() {
  const { t, locale } = useI18n();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useTombola(id);
  const [dialog, setDialog] = useState<null | 'open' | 'announce' | 'delete'>(null);
  const [announce, setAnnounce] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: Action, fn: () => Promise<AdminTombola | unknown>) {
    setBusy(action);
    setError(null);
    try {
      const res = await fn();
      if (action === 'delete') {
        await qc.invalidateQueries({ queryKey: tombolasKey });
        return router.push('/tombola');
      }
      qc.setQueryData(tombolaKey(id), res as AdminTombola);
      await qc.invalidateQueries({ queryKey: tombolasKey });
      if (action === 'announce') await qc.invalidateQueries({ queryKey: ['feed'] });
      setDialog(null);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  }
  const path = { params: { path: { id } } };

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const x = q.data;
  const next = x.prizes.find((p) => !p.winner);
  const lastDrawn = [...x.prizes].reverse().find((p) => p.winner);
  const when = (v: string) =>
    fmtEventWhen({ startsAt: v, endsAt: null, timeZone: x.timeZone }, locale);
  const consentBadge = (c: boolean | null) =>
    c === true ? (
      <Badge tone="success">{t('tb.consent.yes')}</Badge>
    ) : c === false ? (
      <Badge tone="neutral">{t('tb.consent.no')}</Badge>
    ) : (
      <Badge tone="warning">{t('tb.consent.pending')}</Badge>
    );

  return (
    <div>
      <PageHeader
        title={x.title}
        subtitle={
          <Badge tone={TOMBOLA_STATUS_TONE[x.status]}>
            {t(`tb.status.${x.status}` as MessageKey)}
          </Badge>
        }
        back={<BackLink href="/tombola" label={t('tb.title')} />}
        actions={
          <>
            {(x.status === 'draft' || x.status === 'open') && (
              <Link href={`/tombola/${id}/edit`}>
                <Button variant="secondary">
                  <Pencil className="size-4" aria-hidden />
                  {t('common.edit')}
                </Button>
              </Link>
            )}
            {x.status === 'draft' && (
              <>
                <Button variant="ghost" onClick={() => setDialog('delete')}>
                  <Trash2 className="size-4" aria-hidden />
                  {t('tb.delete')}
                </Button>
                <Button onClick={() => setDialog('open')}>
                  <PlayCircle className="size-4" aria-hidden />
                  {t('tb.open')}
                </Button>
              </>
            )}
            {x.status === 'drawn' && !x.winnersAnnounced && (
              <Button onClick={() => setDialog('announce')}>
                <Megaphone className="size-4" aria-hidden />
                {t('tb.announce')}
              </Button>
            )}
          </>
        }
      />
      <FormError message={dialog ? null : error} />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{t('tb.form.closeDate')}</p>
            <p className="font-semibold">{when(x.entriesCloseAt)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{t('tb.col.draw')}</p>
            <p className="font-semibold">{when(x.drawAt)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{t('tb.col.tickets')}</p>
            <p className="text-2xl font-bold">{x.participantCount}</p>
          </CardBody>
        </Card>
      </div>

      {x.status === 'closed' && next && (
        <Card className="mb-4 bg-navy text-white">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div aria-live="polite">
              {lastDrawn?.winner ? (
                <>
                  <p className="text-sm text-on-dark-muted">
                    {t('tb.lastDrawn', { n: lastDrawn.position, label: lastDrawn.label })}
                  </p>
                  <p className="text-3xl font-bold text-accent-on-dark">
                    {t('tb.ticket', { ticket: formatTicket(lastDrawn.winner.ticket) })} ·{' '}
                    {lastDrawn.winner.name}
                  </p>
                </>
              ) : (
                <p className="text-lg font-semibold">{t('tb.readyToDraw')}</p>
              )}
            </div>
            <Button
              loading={busy === 'draw'}
              onClick={() =>
                void run('draw', () =>
                  unwrap(client.POST('/api/v1/admin/tombolas/{id}/draw', path)),
                )
              }
            >
              <Dices className="size-4" aria-hidden />
              {t('tb.drawNext', { n: next.position, label: next.label })}
            </Button>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-x-auto lg:col-span-2">
          <CardHeader title={t('tb.form.prizes')} />
          <Table>
            <thead>
              <Tr>
                <Th>#</Th>
                <Th>{t('tb.col.prize')}</Th>
                <Th>{t('tb.col.winner')}</Th>
                <Th>{t('tb.col.consent')}</Th>
              </Tr>
            </thead>
            <tbody>
              {x.prizes.map((p) => (
                <Tr key={p.id}>
                  <Td className="font-semibold">{p.position}</Td>
                  <Td>{p.label}</Td>
                  <Td className="text-sm">
                    {p.winner ? (
                      <>
                        <span className="block font-medium">{p.winner.name}</span>
                        <span className="text-xs text-muted">
                          {t('tb.ticket', { ticket: formatTicket(p.winner.ticket) })}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td>{p.winner ? consentBadge(p.winner.consent) : null}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card>
          <CardHeader title={t('tb.fair.title')} />
          <CardBody className="flex flex-col gap-3 text-sm">
            <p className="inline-flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t('tb.fair.help')}
            </p>
            <div>
              <p className="text-muted">{t('tb.fair.commitment')}</p>
              <code className="break-all text-xs">
                {x.fairness.commitment ?? t('tb.fair.notOpen')}
              </code>
            </div>
            <div>
              <p className="text-muted">{t('tb.fair.seed')}</p>
              <code className="break-all text-xs">{x.fairness.seed ?? t('tb.fair.hidden')}</code>
            </div>
            {x.fairness.tickets && (
              <p className="text-muted">
                {t('tb.fair.tickets', { count: x.fairness.tickets.length })}
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      <Dialog
        open={dialog === 'open'}
        onClose={() => setDialog(null)}
        title={t('tb.openTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t('common.back')}
            </Button>
            <Button
              loading={busy === 'open'}
              onClick={() =>
                void run('open', () =>
                  unwrap(
                    client.POST('/api/v1/admin/tombolas/{id}/open', {
                      ...path,
                      body: { announce },
                    }),
                  ),
                )
              }
            >
              {t('tb.open')}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-muted">{t('tb.openHelp')}</p>
        <Checkbox label={t('ev.form.announce')} checked={announce} onChange={setAnnounce} />
        <FormError message={error} />
      </Dialog>

      <Dialog
        open={dialog === 'announce'}
        onClose={() => setDialog(null)}
        title={t('tb.announceTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t('common.back')}
            </Button>
            <Button
              loading={busy === 'announce'}
              onClick={() =>
                void run('announce', () =>
                  unwrap(client.POST('/api/v1/admin/tombolas/{id}/announce', path)),
                )
              }
            >
              {t('tb.announce')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {t('tb.announceHelp', {
            named: x.prizes.filter((p) => p.winner?.consent === true).length,
            pending: x.prizes.filter((p) => p.winner && p.winner.consent === null).length,
          })}
        </p>
        <FormError message={error} />
      </Dialog>

      <Dialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={t('tb.deleteTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t('common.back')}
            </Button>
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={() =>
                void run('delete', () => unwrap(client.DELETE('/api/v1/admin/tombolas/{id}', path)))
              }
            >
              {t('tb.delete')}
            </Button>
          </>
        }
      >
        <FormError message={error} />
      </Dialog>
    </div>
  );
}
