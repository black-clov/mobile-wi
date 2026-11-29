'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createStaffUserSchema, STAFF_ROLES, type RoleCode } from '@wirky/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { DateText } from '@/components/format';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useT, type MessageKey } from '@/i18n';
import { errorMessage, http } from '@/lib/api';
import { useCan, useSession } from '@/lib/auth';
import type { UserRow } from '@/lib/types';
import { useZodForm } from '@/lib/use-form';

function NewUserDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT();
  const form = useZodForm(createStaffUserSchema, {
    email: '',
    firstName: '',
    lastName: '',
    roles: [] as RoleCode[],
    locale: 'fr' as 'fr' | 'en',
  });
  const v = form.values;
  const save = () =>
    form.submit(async (data) => {
      await http('POST', '/admin/users', { body: data });
      onDone();
    }, t('common.error'));
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      title={t('users.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} loading={form.submitting}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('people.firstName')} error={form.errors.firstName} required>
            <Input value={v.firstName} onChange={(e) => form.set('firstName', e.target.value)} />
          </Field>
          <Field label={t('people.lastName')} error={form.errors.lastName} required>
            <Input value={v.lastName} onChange={(e) => form.set('lastName', e.target.value)} />
          </Field>
        </div>
        <Field label={t('common.email')} error={form.errors.email} required>
          <Input type="email" value={v.email} onChange={(e) => form.set('email', e.target.value)} />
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
        <fieldset>
          <legend className="text-sm font-medium">{t('users.roles')}</legend>
          <div className="grid sm:grid-cols-2">
            {STAFF_ROLES.map((r) => (
              <Checkbox
                key={r}
                label={t(`role.${r}` as MessageKey)}
                checked={v.roles.includes(r)}
                onChange={(on) =>
                  form.set('roles', on ? [...v.roles, r] : v.roles.filter((x) => x !== r))
                }
              />
            ))}
          </div>
          {form.errors.roles && (
            <p className="text-xs font-medium text-danger">{form.errors.roles}</p>
          )}
        </fieldset>
        <FormError message={form.formError} />
      </div>
    </Dialog>
  );
}

function RolesDialog({
  user,
  onClose,
  onDone,
}: {
  user: UserRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const [roles, setRoles] = useState<RoleCode[]>(user.roles);
  const [scopeAll, setScopeAll] = useState(user.scopeAll.length > 0);
  const save = useMutation({
    mutationFn: () => http('PATCH', `/admin/users/${user.id}`, { body: { roles, scopeAll } }),
    onSuccess: onDone,
  });
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      title={`${t('users.roles')} · ${user.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!roles.length}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {STAFF_ROLES.map((r) => (
          <Checkbox
            key={r}
            label={t(`role.${r}` as MessageKey)}
            checked={roles.includes(r)}
            onChange={(on) => setRoles(on ? [...roles, r] : roles.filter((x) => x !== r))}
          />
        ))}
        <div className="mt-2 border-t border-line pt-2">
          <Checkbox label={t('users.scopeAll')} checked={scopeAll} onChange={setScopeAll} />
        </div>
        <FormError message={save.error ? errorMessage(save.error, t('common.error')) : null} />
      </div>
    </Dialog>
  );
}

/** B10: users and roles (super admin). */
export default function UsersPage() {
  const t = useT();
  const can = useCan();
  const { user: me } = useSession();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = can('users.manage');
  const q = useQuery({
    queryKey: ['users'],
    queryFn: () => http<UserRow[]>('GET', '/admin/users', { query: { staffOnly: true } }),
    enabled: allowed,
  });
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      http(path.endsWith('/') ? 'PATCH' : 'POST', path.replace(/\/$/, ''), { body }),
    onSuccess: () => {
      setNotice(t('users.done'));
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => setError(errorMessage(e, t('common.error'))),
  });
  const refresh = () => {
    setCreating(false);
    setEditing(null);
    setNotice(t('users.done'));
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  if (!allowed) return <p className="text-sm text-muted">{t('users.onlySuperAdmin')}</p>;
  return (
    <div>
      <PageHeader
        title={t('users.title')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            {t('users.new')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-2">
        <FormSuccess message={notice} />
        <FormError message={error} />
      </div>
      <Card>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('common.name')}</Th>
                <Th>{t('users.roles')}</Th>
                <Th>{t('common.status')}</Th>
                <Th>{t('users.twoFactor')}</Th>
                <Th>{t('users.lastLogin')}</Th>
                <Th>
                  <span className="sr-only">{t('common.actions')}</span>
                </Th>
              </Tr>
            </thead>
            <tbody>
              {q.data?.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <p className="font-semibold">{u.name}</p>
                    <p className="text-xs text-muted">{u.email}</p>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <Badge key={r} tone="info">
                          {t(`role.${r}` as MessageKey)}
                        </Badge>
                      ))}
                      {u.scopeAll.length > 0 && <Badge tone="warning">{t('users.scopeAll')}</Badge>}
                    </div>
                  </Td>
                  <Td>
                    {u.isActive ? (
                      <Badge tone="success">{t('users.active')}</Badge>
                    ) : (
                      <Badge tone="danger">{t('users.inactive')}</Badge>
                    )}
                  </Td>
                  <Td>{u.totpEnabled ? <Badge tone="success">✓</Badge> : <Badge>—</Badge>}</Td>
                  <Td>
                    <DateText value={u.lastLoginAt} withTime />
                  </Td>
                  <Td>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>
                        {t('users.roles')}
                      </Button>
                      {u.id !== me?.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            action.mutate({
                              path: `/admin/users/${u.id}/`,
                              body: { isActive: !u.isActive },
                            })
                          }
                        >
                          {u.isActive ? t('users.deactivate') : t('users.activate')}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          action.mutate({ path: `/admin/users/${u.id}/revoke-sessions` })
                        }
                      >
                        {t('users.revoke')}
                      </Button>
                      {u.totpEnabled && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => action.mutate({ path: `/admin/users/${u.id}/reset-2fa` })}
                        >
                          {t('users.reset2fa')}
                        </Button>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {creating && <NewUserDialog onClose={() => setCreating(false)} onDone={refresh} />}
      {editing && <RolesDialog user={editing} onClose={() => setEditing(null)} onDone={refresh} />}
    </div>
  );
}
