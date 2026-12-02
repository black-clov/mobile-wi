'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ENTITIES, onboardingTemplateSchema, type Entity } from '@wirky/shared';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { errorMessage, http } from '@/lib/api';
import { useDocumentTypes, useTemplates } from '@/lib/lookups';
import type { OnboardingTemplate } from '@/lib/types';
import { useZodForm } from '@/lib/use-form';
import { MULTI_ENTITY } from '@/lib/entities';

type Item = {
  kind: 'document' | 'task';
  documentTypeId: string;
  taskLabel: string;
  dueOffsetDays: string;
};

function TemplateDialog({
  template,
  onClose,
}: {
  template: OnboardingTemplate | 'new';
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const types = useDocumentTypes();
  const existing = template === 'new' ? null : template;
  const form = useZodForm(onboardingTemplateSchema, {
    name: existing?.name ?? '',
    entity: (existing?.entity ?? '') as Entity | '',
    items: (existing?.items ?? []).map<Item>((it) => ({
      kind: it.documentTypeId ? 'document' : 'task',
      documentTypeId: it.documentTypeId ?? '',
      taskLabel: it.taskLabel ?? '',
      dueOffsetDays: String(it.dueOffsetDays),
    })),
  });
  const v = form.values;
  const setItem = (i: number, patch: Partial<Item>) =>
    form.set(
      'items',
      v.items.map((it, j) => (j === i ? { ...it, ...patch } : it)),
    );
  const move = (i: number, d: -1 | 1) => {
    const items = [...v.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j]!, items[i]!];
    form.set('items', items);
  };
  const save = () =>
    form.submit(
      async (data) => {
        if (existing)
          await http('PATCH', `/admin/onboarding-templates/${existing.id}`, { body: data });
        else await http('POST', '/admin/onboarding-templates', { body: data });
        await qc.invalidateQueries({ queryKey: ['onboarding-templates'] });
        onClose();
      },
      t('common.error'),
      (x) => ({
        name: x.name,
        entity: x.entity || null,
        items: x.items.map((it) => ({
          documentTypeId: it.kind === 'document' ? it.documentTypeId || null : null,
          taskLabel: it.kind === 'task' ? it.taskLabel.trim() || null : null,
          dueOffsetDays: Number(it.dueOffsetDays || 0),
        })),
      }),
    );
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      className="max-w-3xl"
      title={existing ? t('common.edit') : t('tpl.new')}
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('tpl.name')} error={form.errors.name} required>
            <Input value={v.name} onChange={(e) => form.set('name', e.target.value)} />
          </Field>
          {MULTI_ENTITY && (
            <Field label={t('tpl.entity')}>
              <Select
                value={v.entity}
                onChange={(e) => form.set('entity', e.target.value as Entity | '')}
              >
                <option value="">{t('tpl.anyEntity')}</option>
                {ENTITIES.map((en) => (
                  <option key={en} value={en}>
                    {t(`entity.${en}`)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        <p className="text-sm font-semibold">{t('tpl.items')}</p>
        {form.errors.items && (
          <p className="text-xs font-medium text-danger">{form.errors.items}</p>
        )}
        <ol className="flex flex-col gap-3">
          {v.items.map((it, i) => (
            <li key={i} className="rounded-xl border border-line bg-bg p-3">
              <div className="grid gap-3 sm:grid-cols-[9rem_1fr_9rem]">
                <Field label={`${t('tpl.item')} ${i + 1}`}>
                  <Select
                    value={it.kind}
                    onChange={(e) => setItem(i, { kind: e.target.value as Item['kind'] })}
                  >
                    <option value="document">{t('tpl.document')}</option>
                    <option value="task">{t('tpl.task')}</option>
                  </Select>
                </Field>
                {it.kind === 'document' ? (
                  <Field label={t('tpl.document')}>
                    <Select
                      value={it.documentTypeId}
                      onChange={(e) => setItem(i, { documentTypeId: e.target.value })}
                    >
                      <option value="">—</option>
                      {types.data?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {locale === 'fr' ? d.labelFr : d.labelEn}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : (
                  <Field label={t('tpl.taskLabel')}>
                    <Input
                      value={it.taskLabel}
                      onChange={(e) => setItem(i, { taskLabel: e.target.value })}
                    />
                  </Field>
                )}
                <Field label={t('tpl.offset')}>
                  <Input
                    type="number"
                    min={-90}
                    max={90}
                    value={it.dueOffsetDays}
                    onChange={(e) => setItem(i, { dueOffsetDays: e.target.value })}
                  />
                </Field>
              </div>
              <div className="mt-2 flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label={t('tpl.moveUp')}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => move(i, 1)}
                  disabled={i === v.items.length - 1}
                  aria-label={t('tpl.moveDown')}
                >
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    form.set(
                      'items',
                      v.items.filter((_, j) => j !== i),
                    )
                  }
                  aria-label={t('tpl.remove')}
                >
                  <Trash2 className="size-4 text-danger" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ol>
        <Button
          variant="secondary"
          onClick={() =>
            form.set('items', [
              ...v.items,
              { kind: 'document', documentTypeId: '', taskLabel: '', dueOffsetDays: '-3' },
            ])
          }
        >
          <Plus className="size-4" aria-hidden />
          {t('tpl.addItem')}
        </Button>
        <p className="text-xs text-muted">{t('tpl.note')}</p>
        <FormError message={form.formError} />
      </div>
    </Dialog>
  );
}

/** B8 / DO-02: onboarding templates. */
export default function TemplatesPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const q = useTemplates();
  const [editing, setEditing] = useState<OnboardingTemplate | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<OnboardingTemplate | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => http('DELETE', `/admin/onboarding-templates/${id}`),
    onSuccess: () => {
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: ['onboarding-templates'] });
    },
  });
  return (
    <div>
      <PageHeader
        title={t('tpl.title')}
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            {t('tpl.new')}
          </Button>
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <Empty />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data.map((tpl) => (
            <Card key={tpl.id}>
              <CardHeader
                title={tpl.name}
                subtitle={tpl.entity ? t(`entity.${tpl.entity}`) : t('tpl.anyEntity')}
                actions={
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(tpl)}
                      aria-label={`${t('common.edit')} ${tpl.name}`}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setToDelete(tpl)}
                      aria-label={`${t('common.delete')} ${tpl.name}`}
                    >
                      <Trash2 className="size-4 text-danger" aria-hidden />
                    </Button>
                  </>
                }
              />
              <ol className="divide-y divide-line">
                {tpl.items.map((it, i) => (
                  <li key={it.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="grid size-6 place-items-center rounded-full bg-neutral-soft text-xs font-bold">
                      {i + 1}
                    </span>
                    <span className="flex-1">
                      {it.documentType
                        ? locale === 'fr'
                          ? it.documentType.labelFr
                          : it.documentType.labelEn
                        : it.taskLabel}
                    </span>
                    <Badge tone={it.documentType ? 'info' : 'neutral'}>
                      {it.documentType ? t('tpl.document') : t('tpl.task')}
                    </Badge>
                    <span className="w-12 text-right text-xs text-muted">
                      {it.dueOffsetDays > 0 ? `+${it.dueOffsetDays}` : it.dueOffsetDays} j
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      )}
      {editing && <TemplateDialog template={editing} onClose={() => setEditing(null)} />}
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
        <p className="text-sm">{t('tpl.deleteConfirm')}</p>
        <FormError message={del.error ? errorMessage(del.error, t('common.error')) : null} />
      </Dialog>
    </div>
  );
}
