'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createPersonSchema, ENTITIES, PERSON_STATUSES } from '@wirky/shared';
import { useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useDeliveryManagers, useTemplates } from '@/lib/lookups';
import type { PersonDetail } from '@/lib/types';
import { orNull, useZodForm } from '@/lib/use-form';
import { MULTI_ENTITY } from '@/lib/entities';

/** B3 / flow 1: HR creates a person, optionally with an onboarding checklist, and sends the invitation (AU-01). */
export default function NewPersonPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const managers = useDeliveryManagers();
  const templates = useTemplates();
  const form = useZodForm(createPersonSchema, {
    email: '',
    firstName: '',
    lastName: '',
    phone: '',
    employeeNumber: '',
    status: 'onboarding' as (typeof PERSON_STATUSES)[number],
    entity: 'WIRKY_MA' as (typeof ENTITIES)[number],
    managerId: '',
    locale: 'fr' as 'fr' | 'en',
    firstDayDate: '',
    onboardingTemplateId: '',
    sendInvitation: true,
  });
  const v = form.values;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await form.submit(
      async (data) => {
        const created = await http<PersonDetail>('POST', '/admin/people', { body: data });
        await qc.invalidateQueries({ queryKey: ['people'] });
        router.push(`/people/${created.id}`);
      },
      t('common.error'),
      (x) => ({
        ...x,
        phone: orNull(x.phone),
        employeeNumber: orNull(x.employeeNumber),
        managerId: orNull(x.managerId),
        firstDayDate: orNull(x.firstDayDate),
        onboardingTemplateId: orNull(x.onboardingTemplateId),
      }),
    );
  }

  return (
    <div>
      <BackLink href="/people" label={t('people.title')} />
      <PageHeader title={t('people.new')} />
      <Card className="p-5 sm:p-6">
        <form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2" noValidate>
          <Field label={t('people.firstName')} error={form.errors.firstName} required>
            <Input value={v.firstName} onChange={(e) => form.set('firstName', e.target.value)} />
          </Field>
          <Field label={t('people.lastName')} error={form.errors.lastName} required>
            <Input value={v.lastName} onChange={(e) => form.set('lastName', e.target.value)} />
          </Field>
          <Field label={t('common.email')} error={form.errors.email} required>
            <Input
              type="email"
              value={v.email}
              onChange={(e) => form.set('email', e.target.value)}
            />
          </Field>
          <Field label={t('common.phone')} error={form.errors.phone}>
            <Input type="tel" value={v.phone} onChange={(e) => form.set('phone', e.target.value)} />
          </Field>
          <Field label={t('people.employeeNumber')} error={form.errors.employeeNumber}>
            <Input
              value={v.employeeNumber}
              onChange={(e) => form.set('employeeNumber', e.target.value)}
            />
          </Field>
          <Field label={t('common.status')} error={form.errors.status}>
            <Select
              value={v.status}
              onChange={(e) => form.set('status', e.target.value as typeof v.status)}
            >
              {PERSON_STATUSES.filter((s) => s !== 'alumni').map((s) => (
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
          <Field label={t('people.locale')}>
            <Select
              value={v.locale}
              onChange={(e) => form.set('locale', e.target.value as 'fr' | 'en')}
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={t('people.manager')} error={form.errors.managerId}>
            <Select value={v.managerId} onChange={(e) => form.set('managerId', e.target.value)}>
              <option value="">{t('people.noManager')}</option>
              {managers.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('people.template')}>
            <Select
              value={v.onboardingTemplateId}
              onChange={(e) => form.set('onboardingTemplateId', e.target.value)}
            >
              <option value="">{t('people.noTemplate')}</option>
              {templates.data?.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('people.firstDay')} error={form.errors.firstDayDate}>
            <Input
              type="date"
              value={v.firstDayDate}
              onChange={(e) => form.set('firstDayDate', e.target.value)}
            />
          </Field>
          <div className="flex items-end">
            <Checkbox
              label={t('people.sendInvitation')}
              checked={v.sendInvitation}
              onChange={(c) => form.set('sendInvitation', c)}
            />
          </div>
          <div className="sm:col-span-2">
            <FormError message={form.formError} />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={form.submitting}>
              {t('common.create')}
            </Button>
            <Button variant="ghost" onClick={() => router.back()}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
