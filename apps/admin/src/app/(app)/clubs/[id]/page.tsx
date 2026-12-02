'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Crown, MapPin, Megaphone, Pencil, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ClubDialog } from '@/components/club-dialog';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { Card, CardHeader } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { clubsKey, useClub } from '@/lib/clubs';
import { MULTI_ENTITY } from '@/lib/entities';
import { fmtDate, fmtDateTime } from '@/lib/format';

type ClubDetail = NonNullable<ReturnType<typeof useClub>['data']>;
type Meetup = ClubDetail['meetups'][number];

/**
 * V1 step 3 · one club: its members and leaders (visible to HR only), its matches and sessions, and its news.
 * HR names leaders among the members and can cancel a match.
 */
export default function ClubPage() {
  const { t, locale } = useI18n();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useClub(id);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState<Meetup | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;

  async function toggleLeader(personId: string, leader: boolean) {
    setBusy(personId);
    setError(null);
    try {
      await unwrap(
        client.PUT('/api/v1/admin/clubs/{id}/members/{personId}/leader', {
          params: { path: { id: c.id, personId } },
          body: { leader },
        }),
      );
      await qc.invalidateQueries({ queryKey: clubsKey });
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader
        title={c.name}
        subtitle={
          <>
            {t(`cl.icon.${c.icon}` as MessageKey)}
            {MULTI_ENTITY &&
              ` · ${c.entity ? t(`entity.${c.entity}` as MessageKey) : t('ev.entity.all')}`}
            {' · '}
            {t('cl.leaders', { count: c.leaderCount })}
            {c.archived && (
              <span className="ms-2">
                <Badge tone="neutral">{t('cl.archived')}</Badge>
              </span>
            )}
          </>
        }
        back={<BackLink href="/clubs" label={t('cl.title')} />}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden />
              {t('common.edit')}
            </Button>
            {!c.archived && (
              <Link href={`/feed/new?kind=club&clubId=${c.id}`}>
                <Button>
                  <Megaphone className="size-4" aria-hidden />
                  {t('cl.post')}
                </Button>
              </Link>
            )}
          </>
        }
      />
      {c.description && <p className="mb-2 max-w-2xl text-sm">{c.description}</p>}
      {c.usualPlace && (
        <p className="mb-4 flex items-center gap-1 text-sm text-muted">
          <MapPin className="size-4" aria-hidden />
          {c.usualPlace}
        </p>
      )}
      <FormError message={error} />

      <Card className="mb-6 overflow-x-auto">
        <CardHeader title={t('cl.meetups')} />
        {c.meetups.length === 0 ? (
          <Empty>{t('cl.noMeetups')}</Empty>
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('cl.col.meetup')}</Th>
                <Th>{t('cl.col.when')}</Th>
                <Th>{t('cl.col.place')}</Th>
                <Th>{t('cl.col.going')}</Th>
                <Th>
                  <span className="sr-only">{t('common.actions')}</span>
                </Th>
              </Tr>
            </thead>
            <tbody>
              {c.meetups.map((m) => (
                <Tr key={m.id}>
                  <Td>
                    <span className="font-semibold">{m.title}</span>
                    {m.playersPerTeam ? (
                      <span className="block text-xs font-semibold">
                        {t('cl.teams', { n: m.playersPerTeam })}
                      </span>
                    ) : null}
                    <span className="block text-xs text-muted">
                      {t('cl.proposedBy', { name: m.createdBy })}
                    </span>
                    {m.cancelled && (
                      <span className="mt-1 block">
                        <Badge tone="danger">{t('cl.cancelled')}</Badge>
                        {m.cancelReason && (
                          <span className="ms-2 text-xs text-muted">{m.cancelReason}</span>
                        )}
                      </span>
                    )}
                    {!m.cancelled && m.past && (
                      <span className="mt-1 block">
                        <Badge tone="neutral">{t('cl.past')}</Badge>
                      </span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-sm">{fmtDateTime(m.startsAt, locale)}</Td>
                  <Td className="text-sm">
                    {m.place}
                    {m.mapUrl && (
                      <a
                        href={m.mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ms-2 font-semibold text-ink underline underline-offset-2"
                      >
                        {t('cl.map')}
                      </a>
                    )}
                  </Td>
                  <Td className="text-sm">
                    <span className="font-semibold">
                      {m.capacity ? `${m.goingCount} / ${m.capacity}` : m.goingCount}
                    </span>
                    {m.going.length > 0 && (
                      <span className="block text-xs text-muted">
                        {m.going.map((g) => g.name).join(', ')}
                      </span>
                    )}
                  </Td>
                  <Td className="text-right">
                    {!m.cancelled && !m.past && (
                      <Button variant="secondary" onClick={() => setCancelling(m)}>
                        <XCircle className="size-4" aria-hidden />
                        {t('cl.cancel')}
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="overflow-x-auto">
        <CardHeader title={t('cl.members', { count: c.members.length })} />
        <p className="px-5 pb-3 text-sm text-muted">{t('cl.leaderHelp')}</p>
        {c.members.length === 0 ? (
          <Empty>{t('cl.noMembers')}</Empty>
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('ev.col.person')}</Th>
                <Th>{t('ev.col.team')}</Th>
                <Th>{t('cl.joined')}</Th>
                <Th>{t('cl.col.role')}</Th>
                <Th>
                  <span className="sr-only">{t('common.actions')}</span>
                </Th>
              </Tr>
            </thead>
            <tbody>
              {c.members.map((m) => (
                <Tr key={m.personId}>
                  <Td>{m.name}</Td>
                  <Td className="text-sm">{m.team ?? '—'}</Td>
                  <Td className="text-sm">{fmtDate(m.joinedAt, locale)}</Td>
                  <Td>
                    {m.leader ? (
                      <Badge tone="warning">{t('cl.leader')}</Badge>
                    ) : (
                      <span className="text-sm text-muted">{t('cl.member')}</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Button
                      variant="secondary"
                      disabled={busy === m.personId}
                      onClick={() => toggleLeader(m.personId, !m.leader)}
                      aria-label={`${m.leader ? t('cl.removeLeader') : t('cl.makeLeader')} · ${m.name}`}
                    >
                      <Crown className="size-4" aria-hidden />
                      {m.leader ? t('cl.removeLeader') : t('cl.makeLeader')}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <ClubDialog open club={c} onClose={() => setEditing(false)} />}
      {cancelling && (
        <CancelMeetupDialog clubId={c.id} meetup={cancelling} onClose={() => setCancelling(null)} />
      )}
    </div>
  );
}

function CancelMeetupDialog({
  clubId,
  meetup,
  onClose,
}: {
  clubId: string;
  meetup: Meetup;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        client.POST('/api/v1/admin/clubs/{id}/meetups/{meetupId}/cancel', {
          params: { path: { id: clubId, meetupId: meetup.id } },
          body: { reason: reason.trim() },
        }),
      );
      await qc.invalidateQueries({ queryKey: clubsKey });
      onClose();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('cl.cancelTitle', { title: meetup.title })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" disabled={busy || !reason.trim()} onClick={confirm}>
            {t('cl.cancelConfirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('cl.cancelReason')} required>
          <Textarea
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        <FormError message={error} />
      </div>
    </Dialog>
  );
}
