'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clientContactSchema } from '@wirky/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ClientForm } from '@/components/client-form';
import { DateText } from '@/components/format';
import { Empty, ErrorState, Loading } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, HeroCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useT } from '@/i18n';
import { errorMessage, http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { ClientContact, ClientDetail } from '@/lib/types';
import { orNull, useZodForm } from '@/lib/use-form';

function ContactDialog({
  clientId,
  contact,
  onClose,
}: {
  clientId: string;
  contact: ClientContact | 'new';
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const existing = contact === 'new' ? null : contact;
  const form = useZodForm(clientContactSchema, {
    name: existing?.name ?? '',
    email: existing?.email ?? '',
    phone: existing?.phone ?? '',
    jobTitle: existing?.jobTitle ?? '',
    isApprover: existing?.isApprover ?? true,
  });
  const v = form.values;
  const save = () =>
    form.submit(
      async (data) => {
        if (existing)
          await http('PATCH', `/admin/clients/${clientId}/contacts/${existing.id}`, { body: data });
        else await http('POST', `/admin/clients/${clientId}/contacts`, { body: data });
        await qc.invalidateQueries({ queryKey: ['client', clientId] });
        onClose();
      },
      t('common.error'),
      (x) => ({ ...x, phone: orNull(x.phone), jobTitle: orNull(x.jobTitle) }),
    );
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      title={existing ? t('common.edit') : t('clients.addContact')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} loading={form.submitting}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('common.name')} error={form.errors.name} required>
          <Input value={v.name} onChange={(e) => form.set('name', e.target.value)} />
        </Field>
        <Field label={t('common.email')} error={form.errors.email} required>
          <Input type="email" value={v.email} onChange={(e) => form.set('email', e.target.value)} />
        </Field>
        <Field label={t('common.phone')} error={form.errors.phone}>
          <Input type="tel" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} />
        </Field>
        <Field label={t('clients.jobTitle')} error={form.errors.jobTitle}>
          <Input value={v.jobTitle} onChange={(e) => form.set('jobTitle', e.target.value)} />
        </Field>
        <Checkbox
          label={t('clients.isApprover')}
          checked={v.isApprover}
          onChange={(c) => form.set('isApprover', c)}
        />
        <FormError message={form.formError} />
      </div>
    </Dialog>
  );
}

/** B4: client detail – company data, contacts and approvers, assignments. */
export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const can = useCan();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [contact, setContact] = useState<ClientContact | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<ClientContact | null>(null);
  const q = useQuery({
    queryKey: ['client', id],
    queryFn: () => http<ClientDetail>('GET', `/admin/clients/${id}`),
  });
  const del = useMutation({
    mutationFn: (contactId: string) => http('DELETE', `/admin/clients/${id}/contacts/${contactId}`),
    onSuccess: () => {
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: ['client', id] });
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const edit = can('clients.edit');

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/clients" label={t('clients.title')} />
      <HeroCard>
        <h1 className="text-2xl font-bold sm:text-3xl">{c.name}</h1>
        <p className="mt-1 text-on-dark-muted">
          {c.legalName ?? ''} {c.legalName ? '·' : ''} {c.country}{' '}
          {c.billingEmail ? `· ${c.billingEmail}` : ''}
        </p>
      </HeroCard>

      <Card>
        <CardHeader
          title={t('common.details')}
          actions={
            edit &&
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
            <ClientForm
              initial={c}
              submitLabel={t('common.save')}
              onCancel={() => setEditing(false)}
              onSave={async (data) => {
                await http('PATCH', `/admin/clients/${id}`, { body: data });
                await qc.invalidateQueries({ queryKey: ['client', id] });
                setEditing(false);
              }}
            />
          ) : (
            <p className="whitespace-pre-wrap text-sm text-muted">{c.notes || t('common.none')}</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t('clients.contacts')}
          actions={
            edit && (
              <Button size="sm" onClick={() => setContact('new')}>
                <Plus className="size-4" aria-hidden />
                {t('clients.addContact')}
              </Button>
            )
          }
        />
        {c.contacts.length === 0 ? (
          <Empty>{t('clients.noContacts')}</Empty>
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('common.name')}</Th>
                <Th>{t('common.email')}</Th>
                <Th>{t('clients.jobTitle')}</Th>
                <Th>{t('clients.approver')}</Th>
                {edit && (
                  <Th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </Th>
                )}
              </Tr>
            </thead>
            <tbody>
              {c.contacts.map((ct) => (
                <Tr key={ct.id}>
                  <Td className="font-semibold">{ct.name}</Td>
                  <Td>{ct.email}</Td>
                  <Td>{ct.jobTitle ?? '—'}</Td>
                  <Td>
                    {ct.isApprover ? (
                      <Badge tone="success">{t('common.yes')}</Badge>
                    ) : (
                      <Badge>{t('common.no')}</Badge>
                    )}
                  </Td>
                  {edit && (
                    <Td className="whitespace-nowrap text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setContact(ct)}
                        aria-label={`${t('common.edit')} ${ct.name}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setToDelete(ct)}
                        aria-label={`${t('common.delete')} ${ct.name}`}
                      >
                        <Trash2 className="size-4 text-danger" aria-hidden />
                      </Button>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title={t('asg.title')} />
        {c.assignments.length === 0 ? (
          <Empty />
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('asg.consultant')}</Th>
                <Th>{t('asg.role')}</Th>
                <Th>{t('common.from')}</Th>
                <Th>{t('common.to')}</Th>
                <Th>{t('common.status')}</Th>
              </Tr>
            </thead>
            <tbody>
              {c.assignments.map((a) => (
                <Tr key={a.id}>
                  <Td>
                    <Link href={`/people/${a.personId}`} className="font-semibold hover:underline">
                      {a.personName}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={`/assignments/${a.id}`} className="hover:underline">
                      {a.roleTitle}
                    </Link>
                  </Td>
                  <Td>
                    <DateText value={a.startDate} />
                  </Td>
                  <Td>
                    <DateText value={a.endDate} />
                  </Td>
                  <Td>
                    <StatusBadge kind="asgStatus" value={a.status} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {contact && (
        <ContactDialog clientId={id} contact={contact} onClose={() => setContact(null)} />
      )}
      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        closeLabel={t('common.close')}
        title={t('common.delete')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => toDelete && del.mutate(toDelete.id)}
              loading={del.isPending}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {t('clients.deleteContactConfirm')} <strong>{toDelete?.name}</strong>
        </p>
        <FormError message={del.error ? errorMessage(del.error, t('common.error')) : null} />
      </Dialog>
    </div>
  );
}
