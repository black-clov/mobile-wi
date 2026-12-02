'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ENTITIES, PERSON_STATUSES, updatePersonSchema } from '@wirky/shared';
import { Check, Mail, MessagesSquare, Paperclip, Pencil, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AuditTable } from '@/components/audit-table';
import { BackLink } from '@/components/back-link';
import { DateText, Money } from '@/components/format';
import { Empty, ErrorState, Loading } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { WelcomeSection } from '@/components/welcome-section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, HeroCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n } from '@/i18n';
import { client, errorMessage, http, openFile, unwrap, uploadFile } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { TIMESHEETS_ENABLED } from '@/lib/features';
import { fmtDate, fmtNumber, initials } from '@/lib/format';
import { useDeliveryManagers, useDocumentTypes, useTemplates } from '@/lib/lookups';
import type { PersonDetail } from '@/lib/types';
import { orNull, useZodForm } from '@/lib/use-form';
import { MULTI_ENTITY } from '@/lib/entities';

function ProfileForm({ person, onDone }: { person: PersonDetail; onDone: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const managers = useDeliveryManagers();
  const form = useZodForm(updatePersonSchema, {
    firstName: person.firstName,
    lastName: person.lastName,
    phone: person.phone ?? '',
    employeeNumber: person.employeeNumber ?? '',
    status: person.status,
    entity: person.entity,
    managerId: person.managerId ?? '',
    locale: person.locale,
  });
  const v = form.values;
  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        void form.submit(
          async (data) => {
            await http('PATCH', `/admin/people/${person.id}`, { body: data });
            await qc.invalidateQueries({ queryKey: ['person', person.id] });
            onDone();
          },
          t('common.error'),
          (x) => ({
            ...x,
            phone: orNull(x.phone),
            employeeNumber: orNull(x.employeeNumber),
            managerId: orNull(x.managerId),
          }),
        );
      }}
    >
      <Field label={t('people.firstName')} error={form.errors.firstName}>
        <Input value={v.firstName} onChange={(e) => form.set('firstName', e.target.value)} />
      </Field>
      <Field label={t('people.lastName')} error={form.errors.lastName}>
        <Input value={v.lastName} onChange={(e) => form.set('lastName', e.target.value)} />
      </Field>
      <Field label={t('common.phone')} error={form.errors.phone}>
        <Input value={v.phone} onChange={(e) => form.set('phone', e.target.value)} />
      </Field>
      <Field label={t('people.employeeNumber')} error={form.errors.employeeNumber}>
        <Input
          value={v.employeeNumber}
          onChange={(e) => form.set('employeeNumber', e.target.value)}
        />
      </Field>
      <Field label={t('common.status')}>
        <Select
          value={v.status}
          onChange={(e) => form.set('status', e.target.value as typeof v.status)}
        >
          {PERSON_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`personStatus.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      {MULTI_ENTITY && (
        <Field label={t('people.entity')}>
          <Select
            value={v.entity}
            onChange={(e) => form.set('entity', e.target.value as typeof v.entity)}
          >
            {ENTITIES.map((en) => (
              <option key={en} value={en}>
                {t(`entity.${en}`)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label={t('people.manager')}>
        <Select value={v.managerId} onChange={(e) => form.set('managerId', e.target.value)}>
          <option value="">{t('people.noManager')}</option>
          {managers.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('people.locale')}>
        <Select
          value={v.locale}
          onChange={(e) => form.set('locale', e.target.value as 'fr' | 'en')}
        >
          <option value="fr">Français</option>
          <option value="en">English</option>
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <FormError message={form.formError} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={form.submitting}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

function Onboarding({ personId }: { personId: string }) {
  const { t, locale } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const templates = useTemplates(can('onboarding.manage'));
  const [templateId, setTemplateId] = useState('');
  const [firstDay, setFirstDay] = useState('');
  const q = useQuery({
    queryKey: ['person-onboarding', personId],
    queryFn: () =>
      unwrap(
        client.GET('/api/v1/admin/people/{id}/onboarding', { params: { path: { id: personId } } }),
      ),
  });
  const toggle = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      http('POST', `/admin/onboarding-items/${id}/done`, { body: { done } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['person-onboarding', personId] }),
  });
  const start = useMutation({
    mutationFn: () =>
      http('POST', `/admin/people/${personId}/onboarding`, {
        body: { templateId, firstDayDate: firstDay || null },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['person-onboarding', personId] }),
  });
  const cl = q.data?.checklist;
  return (
    <Card>
      <CardHeader
        title={t('people.onboarding')}
        subtitle={
          cl
            ? `${t('people.progress', { done: cl.done, total: cl.total })}${cl.firstDayDate ? ` · ${t('people.firstDay')} ${fmtDate(cl.firstDayDate, locale)}` : ''}`
            : undefined
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !cl ? (
        <CardBody className="flex flex-col gap-4">
          <p className="text-sm text-muted">{t('people.noChecklist')}</p>
          {can('onboarding.manage') && (
            <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
              <Field label={t('people.template')}>
                <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="">—</option>
                  {templates.data?.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('people.firstDay')}>
                <Input type="date" value={firstDay} onChange={(e) => setFirstDay(e.target.value)} />
              </Field>
              <Button
                onClick={() => start.mutate()}
                loading={start.isPending}
                disabled={!templateId}
              >
                {t('people.startOnboarding')}
              </Button>
            </div>
          )}
          <FormError message={start.error ? errorMessage(start.error, t('common.error')) : null} />
        </CardBody>
      ) : (
        <div>
          <div className="px-5 pt-4">
            <div
              className="h-2 overflow-hidden rounded-full bg-neutral-soft"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={cl.total}
              aria-valuenow={cl.done}
            >
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${cl.total ? (cl.done / cl.total) * 100 : 0}%` }}
              />
            </div>
          </div>
          <ul className="divide-y divide-line">
            {cl.items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{it.label}</span>
                  {!it.required && (
                    <span className="ml-2 text-xs text-muted">({t('common.optional')})</span>
                  )}
                  {it.rejectionReason && (
                    <span className="block text-xs text-danger">{it.rejectionReason}</span>
                  )}
                </span>
                <StatusBadge kind="itemStatus" value={it.status} />
                {it.fileId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void openFile(it.fileId!)}
                    aria-label={`${t('docs.openFile')}: ${it.label}`}
                  >
                    <Paperclip className="size-4" aria-hidden />
                  </Button>
                )}
                {!it.documentTypeId && can('onboarding.manage') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggle.mutate({ id: it.id, done: it.status !== 'done' })}
                    loading={toggle.isPending && toggle.variables?.id === it.id}
                  >
                    {it.status === 'done' ? t('people.markUndone') : t('people.markDone')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Documents({ personId }: { personId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const types = useDocumentTypes(can('documents.staffUpload'));
  const [typeId, setTypeId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['person-documents', personId],
    queryFn: () =>
      unwrap(
        client.GET('/api/v1/admin/people/{id}/documents', { params: { path: { id: personId } } }),
      ),
  });
  const upload = useMutation({
    mutationFn: async () => {
      const fileId = await uploadFile(file!);
      return unwrap(
        client.POST('/api/v1/admin/people/{id}/documents', {
          params: { path: { id: personId } },
          body: { documentTypeId: typeId, fileId },
        }),
      );
    },
    onSuccess: () => {
      setMessage(t('people.uploaded'));
      setFile(null);
      setTypeId('');
      void qc.invalidateQueries({ queryKey: ['person-documents', personId] });
      void qc.invalidateQueries({ queryKey: ['person-onboarding', personId] });
    },
  });
  const staffTypes = types.data?.filter((d) => d.uploader === 'staff') ?? [];
  return (
    <Card>
      <CardHeader title={t('people.documents')} />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !q.data?.length ? (
        <Empty>{t('people.noDocuments')}</Empty>
      ) : (
        <Table>
          <thead>
            <Tr>
              <Th>{t('docs.type')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('docs.uploadedAt')}</Th>
              <Th>{t('docs.expiresAt')}</Th>
              <Th>
                <span className="sr-only">{t('common.actions')}</span>
              </Th>
            </Tr>
          </thead>
          <tbody>
            {q.data.map((d) => (
              <Tr key={d.id}>
                <Td className="font-medium">
                  {d.typeLabel}
                  {d.rejectionReason && (
                    <span className="block text-xs text-danger">{d.rejectionReason}</span>
                  )}
                </Td>
                <Td>
                  <StatusBadge kind="docStatus" value={d.status} />
                </Td>
                <Td>
                  <DateText value={d.uploadedAt} />
                </Td>
                <Td>
                  <DateText value={d.expiresAt} />
                </Td>
                <Td className="text-right">
                  {d.fileId && (
                    <Button variant="ghost" size="sm" onClick={() => void openFile(d.fileId!)}>
                      <Paperclip className="size-4" aria-hidden />
                      {t('common.open')}
                    </Button>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {can('documents.staffUpload') && (
        <CardBody className="border-t border-line">
          <p className="mb-3 font-semibold">{t('people.uploadForPerson')}</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label={t('people.documentType')}>
              <Select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                <option value="">—</option>
                {staffTypes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.labelFr} / {d.labelEn}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('people.file')} help="PDF, JPG, PNG · 10 MB">
              <Input
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>
            <Button
              onClick={() => upload.mutate()}
              loading={upload.isPending}
              disabled={!typeId || !file}
            >
              <Upload className="size-4" aria-hidden />
              {t('people.upload')}
            </Button>
          </div>
          <div className="mt-3">
            <FormError
              message={upload.error ? errorMessage(upload.error, t('common.error')) : null}
            />
            <FormSuccess message={message} />
          </div>
        </CardBody>
      )}
    </Card>
  );
}

function PersonTimesheets({ personId }: { personId: string }) {
  const { t, locale } = useI18n();
  const can = useCan();
  const q = useQuery({
    queryKey: ['person-timesheets', personId],
    enabled: can('timesheets.view'),
    queryFn: async () => {
      const page = await unwrap(
        client.GET('/api/v1/admin/timesheets', { params: { query: { limit: 100 } } }),
      );
      return page.data.filter((r) => r.personId === personId).slice(0, 12);
    },
  });
  if (!can('timesheets.view')) return null;
  return (
    <Card>
      <CardHeader title={t('people.timesheets')} />
      {q.isLoading ? (
        <Loading />
      ) : !q.data?.length ? (
        <Empty />
      ) : (
        <ul className="divide-y divide-line">
          {q.data.map((r) => (
            <li key={r.id}>
              <Link
                href={`/timesheets/${r.id}`}
                className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-bg"
              >
                <span className="flex-1 font-medium">
                  {fmtDate(r.periodStart, locale, { day: 'numeric', month: 'short' })} –{' '}
                  {fmtDate(r.periodEnd, locale)}
                </span>
                <span className="text-sm text-muted">{fmtNumber(r.daysWorked, locale)} j</span>
                <StatusBadge kind="tsStatus" value={r.status} />
                {r.overdue && <StatusBadge kind="tsStatus" value="overdue" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** B3: person detail – profile, assignment history, documents, onboarding, timesheets, audit. */
export default function PersonPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmAnon, setConfirmAnon] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['person', id],
    queryFn: () => http<PersonDetail>('GET', `/admin/people/${id}`),
  });
  const invite = useMutation({
    mutationFn: () => http('POST', `/admin/people/${id}/invite`),
    onSuccess: () => setNotice(t('people.inviteSent')),
  });
  const anonymise = useMutation({
    mutationFn: () => http('POST', `/admin/people/${id}/anonymise`),
    onSuccess: () => {
      setConfirmAnon(false);
      setNotice(t('people.anonymised'));
      void qc.invalidateQueries({ queryKey: ['person', id] });
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;
  const name = `${p.firstName} ${p.lastName}`;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/people" label={t('people.title')} />
      <HeroCard>
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid size-14 place-items-center rounded-full bg-navy-soft font-heading text-xl font-bold">
            {initials(name)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold sm:text-3xl">{name}</h1>
            <p className="text-on-dark-muted">
              {p.email}
              {p.employeeNumber ? ` · ${p.employeeNumber}` : ''}
              {MULTI_ENTITY && ` · ${t(`entity.${p.entity}`)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge kind="personStatus" value={p.status} />
            {p.invitationAccepted ? (
              <Badge tone="success">{t('people.active')}</Badge>
            ) : (
              <Badge tone="warning">{t('people.invited')}</Badge>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 border-t border-navy-line pt-4 text-sm">
          <span>
            <span className="text-on-dark-muted">{t('people.manager')} : </span>
            {p.managerName ?? '—'}
          </span>
          <span>
            <span className="text-on-dark-muted">{t('common.phone')} : </span>
            {p.phone ?? '—'}
          </span>
          <span>
            <span className="text-on-dark-muted">{t('people.lastLogin')} : </span>
            <DateText value={p.lastLoginAt} withTime />
          </span>
        </div>
      </HeroCard>

      <FormSuccess message={notice} />
      {p.deletionRequestedAt && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft px-5 py-4 text-sm text-danger">
          <span className="flex-1 font-medium">
            {t('people.deletionRequested', { date: fmtDate(p.deletionRequestedAt, locale) })}
          </span>
          {can('people.anonymise') && (
            <Button variant="danger" size="sm" onClick={() => setConfirmAnon(true)}>
              <Trash2 className="size-4" aria-hidden />
              {t('people.anonymise')}
            </Button>
          )}
        </div>
      )}

      <Card>
        <CardHeader
          title={t('people.profile')}
          actions={
            <>
              {can('messages.view') && !editing && (
                <Link
                  href={`/messages/${p.id}`}
                  className="inline-flex min-h-9 items-center gap-2 rounded-full border-[1.5px] border-accent bg-surface px-3 text-sm font-semibold text-accent-text hover:bg-accent-soft max-md:min-h-11"
                >
                  <MessagesSquare className="size-4" aria-hidden />
                  {t('msg.write', { name: p.firstName })}
                </Link>
              )}
              {can('people.edit') && !editing && (
                <>
                  {!p.invitationAccepted && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => invite.mutate()}
                      loading={invite.isPending}
                    >
                      <Mail className="size-4" aria-hidden />
                      {t('people.resendInvite')}
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                    <Pencil className="size-4" aria-hidden />
                    {t('common.edit')}
                  </Button>
                </>
              )}
            </>
          }
        />
        <CardBody>
          {editing ? (
            <ProfileForm person={p} onDone={() => setEditing(false)} />
          ) : (
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-muted">{t('people.locale')}</dt>
                <dd className="font-medium">{p.locale === 'fr' ? 'Français' : 'English'}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('users.active')}</dt>
                <dd className="font-medium">{p.isActive ? t('common.yes') : t('common.no')}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('people.employeeNumber')}</dt>
                <dd className="font-medium">{p.employeeNumber ?? '—'}</dd>
              </div>
            </dl>
          )}
          <FormError
            message={invite.error ? errorMessage(invite.error, t('common.error')) : null}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t('people.assignments')} />
        {p.assignments.length === 0 ? (
          <Empty>{t('people.noAssignments')}</Empty>
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('asg.role')}</Th>
                <Th>{t('asg.client')}</Th>
                <Th>{t('common.from')}</Th>
                <Th>{t('common.to')}</Th>
                <Th>{t('asg.dailyRate')}</Th>
                <Th>{t('common.status')}</Th>
              </Tr>
            </thead>
            <tbody>
              {p.assignments.map((a) => (
                <Tr key={a.id}>
                  <Td>
                    <Link href={`/assignments/${a.id}`} className="font-semibold hover:underline">
                      {a.roleTitle}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={`/clients/${a.clientId}`} className="hover:underline">
                      {a.clientName}
                    </Link>
                  </Td>
                  <Td>
                    <DateText value={a.startDate} />
                  </Td>
                  <Td>
                    <DateText value={a.endDate} />
                  </Td>
                  <Td>
                    <Money minor={a.dailyRateMinor} currency={a.currency} />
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

      <WelcomeSection personId={p.id} />

      <div className={TIMESHEETS_ENABLED ? 'grid gap-6 xl:grid-cols-2' : 'grid gap-6'}>
        <Onboarding personId={p.id} />
        {TIMESHEETS_ENABLED && <PersonTimesheets personId={p.id} />}
      </div>
      {can('people.documents') && <Documents personId={p.id} />}
      {can('audit.view') && (
        <Card>
          <CardHeader title={t('people.history')} />
          <AuditTable entity="person" entityId={p.id} compact />
        </Card>
      )}

      <Dialog
        open={confirmAnon}
        onClose={() => setConfirmAnon(false)}
        title={t('people.anonymise')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAnon(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => anonymise.mutate()}
              loading={anonymise.isPending}
            >
              <Check className="size-4" aria-hidden />
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-sm">{t('people.anonymiseConfirm')}</p>
        <FormError
          message={anonymise.error ? errorMessage(anonymise.error, t('common.error')) : null}
        />
      </Dialog>
    </div>
  );
}
