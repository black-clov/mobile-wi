'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { firstDayPlanSchema, welcomeProfileSchema } from '@wirky/shared';
import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { client, errorMessage, fieldErrors, http, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { UserRow } from '@/lib/types';
import { DateText } from './format';
import { ErrorState, Loading } from './states';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardBody, CardHeader } from './ui/card';
import { Checkbox, Field, FormError, FormSuccess } from './ui/field';
import { Input, Select } from './ui/input';

interface ItemDraft {
  time: string;
  title: string;
  subtitle: string;
  highlight: boolean;
}

interface PlanDraft {
  date: string;
  locationLabel: string;
  address: string;
  arrivalTime: string;
  meetingPoint: string;
  bring: string[];
  items: ItemDraft[];
}

const EMPTY_PLAN: PlanDraft = {
  date: '',
  locationLabel: '',
  address: '',
  arrivalTime: '09:30',
  meetingPoint: '',
  bring: [],
  items: [],
};

const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

/** Zod issues → "field" or "items.2.time" keys, first message wins. */
function issuesToErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = i.path.map(String).join('.');
    out[key] ??= i.message;
  }
  return out;
}

function useStaff(enabled: boolean) {
  return useQuery({
    queryKey: ['lookup', 'staff'],
    queryFn: () => http<UserRow[]>('GET', '/admin/users', { query: { staffOnly: true } }),
    enabled,
  });
}

/** Person page · "Welcome and first day" (V1 step 1): HR prepares the new joiner's welcome. */
export function WelcomeSection({ personId }: { personId: string }) {
  const { t } = useI18n();
  const can = useCan();
  const editable = can('welcome.edit');
  const q = useQuery({
    queryKey: ['person', personId, 'welcome'],
    queryFn: () =>
      unwrap(
        client.GET('/api/v1/admin/people/{id}/welcome', { params: { path: { id: personId } } }),
      ),
  });
  const staff = useStaff(true);

  if (!can('welcome.view')) return null;
  return (
    <Card>
      <CardHeader
        title={t('welcome.section')}
        actions={!editable && <Badge tone="neutral">{t('welcome.readOnly')}</Badge>}
      />
      <CardBody className="flex flex-col gap-8">
        {q.isLoading && <Loading />}
        {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {q.data && (
          <>
            <ProfileForm
              personId={personId}
              initial={q.data}
              staff={staff.data ?? []}
              editable={editable}
            />
            <PlanEditor
              personId={personId}
              initial={q.data.plan}
              hrContactName={
                staff.data?.find((s) => s.id === q.data.hrContactId)?.name.split(' ')[0] ?? null
              }
              editable={editable}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}

function ProfileForm({
  personId,
  initial,
  staff,
  editable,
}: {
  personId: string;
  initial: {
    jobTitle: string | null;
    team: string | null;
    hrContactId: string | null;
    hireDate: string | null;
  };
  staff: UserRow[];
  editable: boolean;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [jobTitle, setJobTitle] = useState(initial.jobTitle ?? '');
  const [team, setTeam] = useState(initial.team ?? '');
  const [hrContactId, setHrContactId] = useState(initial.hrContactId ?? '');
  const [hireDate, setHireDate] = useState(initial.hireDate ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaved(false);
    setFormError(null);
    const parsed = welcomeProfileSchema.safeParse({
      jobTitle: orNull(jobTitle),
      team: orNull(team),
      hrContactId: orNull(hrContactId),
      hireDate: orNull(hireDate),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    setSaving(true);
    try {
      await unwrap(
        client.PATCH('/api/v1/admin/people/{id}/welcome-profile', {
          params: { path: { id: personId } },
          body: parsed.data,
        }),
      );
      await qc.invalidateQueries({ queryKey: ['person', personId, 'welcome'] });
      setSaved(true);
    } catch (e) {
      setFormError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="welcome-profile">
      <h3 id="welcome-profile" className="mb-3 text-base font-bold">
        {t('welcome.profile')}
      </h3>
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={t('welcome.jobTitle')} error={errors.jobTitle}>
          <Input
            value={jobTitle}
            disabled={!editable}
            maxLength={120}
            onChange={(e) => setJobTitle(e.target.value)}
          />
        </Field>
        <Field label={t('welcome.team')} error={errors.team}>
          <Input
            value={team}
            disabled={!editable}
            maxLength={120}
            onChange={(e) => setTeam(e.target.value)}
          />
        </Field>
        <Field label={t('welcome.hrContact')} error={errors.hrContactId}>
          <Select
            value={hrContactId}
            disabled={!editable}
            onChange={(e) => setHrContactId(e.target.value)}
          >
            <option value="">{t('welcome.noHrContact')}</option>
            {staff
              .filter((s) => s.isActive)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.roles.map((r) => t(`role.${r}` as never)).join(', ')}
                </option>
              ))}
          </Select>
        </Field>
        <Field
          label={t('welcome.hireDate')}
          help={t('welcome.hireDateHelp')}
          error={errors.hireDate}
        >
          <Input
            type="date"
            value={hireDate}
            disabled={!editable}
            onChange={(e) => setHireDate(e.target.value)}
          />
        </Field>
        {editable && (
          <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-4">
            <FormError message={formError} />
            <FormSuccess message={saved ? t('welcome.profileSaved') : null} />
            <div>
              <Button type="submit" loading={saving}>
                {t('common.save')}
              </Button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

type PlanView = {
  date: string;
  locationLabel: string;
  address: string | null;
  arrivalTime: string;
  meetingPoint: string | null;
  bring: string[];
  items: { time: string; title: string; subtitle: string | null; highlight: boolean }[];
} | null;

function toDraft(plan: PlanView): PlanDraft {
  if (!plan) return EMPTY_PLAN;
  return {
    date: plan.date,
    locationLabel: plan.locationLabel,
    address: plan.address ?? '',
    arrivalTime: plan.arrivalTime,
    meetingPoint: plan.meetingPoint ?? '',
    bring: plan.bring,
    items: plan.items.map((i) => ({ ...i, subtitle: i.subtitle ?? '' })),
  };
}

function PlanEditor({
  personId,
  initial,
  hrContactName,
  editable,
}: {
  personId: string;
  initial: PlanView;
  hrContactName: string | null;
  editable: boolean;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<PlanDraft>(() => toDraft(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(toDraft(initial)), [initial]);

  const set = <K extends keyof PlanDraft>(k: K, v: PlanDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));
  const setItem = (i: number, patch: Partial<ItemDraft>) =>
    set(
      'items',
      draft.items.map((it, j) => (j === i ? { ...it, ...patch } : it)),
    );
  const move = (i: number, dir: -1 | 1) => {
    const items = [...draft.items];
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j]!, items[i]!];
    set('items', items);
  };

  function prefill() {
    const who = hrContactName ?? t('welcome.default.yourHr');
    setDraft((d) => ({
      ...d,
      locationLabel: d.locationLabel || t('welcome.default.location'),
      arrivalTime: '09:30',
      meetingPoint: hrContactName
        ? t('welcome.default.meetingPoint', { name: hrContactName })
        : d.meetingPoint,
      bring: [t('welcome.default.bring')],
      items: [
        {
          time: '09:30',
          title: t('welcome.default.welcomeBy', { name: who }),
          subtitle: '',
          highlight: false,
        },
        {
          time: '10:30',
          title: t('welcome.default.cake'),
          subtitle: t('welcome.default.cakeSub'),
          highlight: true,
        },
        { time: '11:30', title: t('welcome.default.it'), subtitle: '', highlight: false },
        { time: '14:00', title: t('welcome.default.meet'), subtitle: '', highlight: false },
      ],
    }));
  }

  async function save() {
    setSaved(false);
    setFormError(null);
    const parsed = firstDayPlanSchema.safeParse({
      date: draft.date,
      locationLabel: draft.locationLabel,
      address: orNull(draft.address),
      arrivalTime: draft.arrivalTime,
      meetingPoint: orNull(draft.meetingPoint),
      bring: draft.bring.map((b) => b.trim()).filter(Boolean),
      items: draft.items.map((i) => ({
        time: i.time,
        title: i.title,
        subtitle: orNull(i.subtitle),
        highlight: i.highlight,
      })),
    });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    setSaving(true);
    try {
      await unwrap(
        client.PUT('/api/v1/admin/people/{id}/first-day', {
          params: { path: { id: personId } },
          body: parsed.data,
        }),
      );
      await qc.invalidateQueries({ queryKey: ['person', personId, 'welcome'] });
      setSaved(true);
    } catch (e) {
      setFormError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setSaving(false);
    }
  }

  if (!editable) {
    if (!initial) return <p className="text-sm text-muted">{t('welcome.noPlan')}</p>;
    return (
      <section aria-labelledby="welcome-plan" className="text-sm">
        <h3 id="welcome-plan" className="mb-3 text-base font-bold">
          {t('welcome.plan')}
        </h3>
        <p className="font-medium">
          <DateText value={initial.date} /> · {initial.arrivalTime} · {initial.locationLabel}
        </p>
        <ul className="mt-2 flex flex-col gap-1">
          {initial.items.map((i, k) => (
            <li key={k} className={i.highlight ? 'font-semibold' : undefined}>
              {i.time} · {i.title}
              {i.subtitle ? ` · ${i.subtitle}` : ''}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section aria-labelledby="welcome-plan">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="welcome-plan" className="text-base font-bold">
          {t('welcome.plan')}
        </h3>
        <Button variant="secondary" size="sm" onClick={prefill}>
          <Sparkles className="size-4" aria-hidden />
          {t('welcome.prefill')}
        </Button>
      </div>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t('welcome.date')} error={errors.date} required>
            <Input type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field
            label={t('welcome.arrival')}
            help={t('welcome.timeHelp')}
            error={errors.arrivalTime}
            required
          >
            <Input
              type="time"
              value={draft.arrivalTime}
              onChange={(e) => set('arrivalTime', e.target.value)}
            />
          </Field>
          <Field label={t('welcome.location')} error={errors.locationLabel} required>
            <Input
              value={draft.locationLabel}
              maxLength={120}
              onChange={(e) => set('locationLabel', e.target.value)}
            />
          </Field>
          <Field label={t('welcome.address')} error={errors.address}>
            <Input
              value={draft.address}
              maxLength={300}
              onChange={(e) => set('address', e.target.value)}
            />
          </Field>
          <Field
            label={t('welcome.meetingPoint')}
            error={errors.meetingPoint}
            className="sm:col-span-2"
          >
            <Input
              value={draft.meetingPoint}
              maxLength={200}
              onChange={(e) => set('meetingPoint', e.target.value)}
            />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('welcome.bring')}</legend>
          {draft.bring.map((b, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field
                label={`${t('welcome.bring')} ${i + 1}`}
                error={errors[`bring.${i}`]}
                className="flex-1"
              >
                <Input
                  value={b}
                  maxLength={120}
                  onChange={(e) =>
                    set(
                      'bring',
                      draft.bring.map((x, j) => (j === i ? e.target.value : x)),
                    )
                  }
                />
              </Field>
              <Button
                variant="ghost"
                aria-label={`${t('welcome.remove')} ${i + 1}`}
                onClick={() =>
                  set(
                    'bring',
                    draft.bring.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <div>
            <Button variant="ghost" size="sm" onClick={() => set('bring', [...draft.bring, ''])}>
              <Plus className="size-4" aria-hidden />
              {t('welcome.addBring')}
            </Button>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-semibold">{t('welcome.schedule')}</legend>
          {draft.items.map((it, i) => (
            <div
              key={i}
              className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-[7rem_1fr_1fr_auto]"
            >
              <Field label={t('welcome.time')} error={errors[`items.${i}.time`]}>
                <Input
                  type="time"
                  value={it.time}
                  onChange={(e) => setItem(i, { time: e.target.value })}
                />
              </Field>
              <Field label={t('welcome.itemTitle')} error={errors[`items.${i}.title`]}>
                <Input
                  value={it.title}
                  maxLength={160}
                  onChange={(e) => setItem(i, { title: e.target.value })}
                />
              </Field>
              <Field label={t('welcome.itemSubtitle')} error={errors[`items.${i}.subtitle`]}>
                <Input
                  value={it.subtitle}
                  maxLength={200}
                  onChange={(e) => setItem(i, { subtitle: e.target.value })}
                />
              </Field>
              <div className="flex flex-wrap items-end gap-1">
                <Checkbox
                  label={t('welcome.highlight')}
                  checked={it.highlight}
                  onChange={(v) => setItem(i, { highlight: v })}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('welcome.moveUp')}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('welcome.moveDown')}
                  disabled={i === draft.items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('welcome.remove')}
                  onClick={() =>
                    set(
                      'items',
                      draft.items.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                set('items', [
                  ...draft.items,
                  { time: '', title: '', subtitle: '', highlight: false },
                ])
              }
            >
              <Plus className="size-4" aria-hidden />
              {t('welcome.addItem')}
            </Button>
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <FormError message={formError} />
          <FormSuccess message={saved ? t('welcome.planSaved') : null} />
          <div>
            <Button type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
