'use client';

import { useEffect, useState } from 'react';
import { AuditTable } from '@/components/audit-table';
import { PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { useT } from '@/i18n';

const ENTITIES = [
  'person',
  'client',
  'assignment',
  'timesheet',
  'document',
  'file',
  'user',
  'settings',
  'import',
  'export',
  'notification',
];

/** BO-03: audit log viewer. */
export default function AuditPage() {
  const t = useT();
  const [entity, setEntity] = useState('');
  const [entityId, setEntityId] = useState('');
  const [debouncedId, setDebouncedId] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebouncedId(entityId.trim()), 300);
    return () => clearTimeout(h);
  }, [entityId]);
  return (
    <div>
      <PageHeader title={t('audit.title')} />
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-2">
        <Field label={t('audit.entity')}>
          <Select value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">{t('common.all')}</option>
            {ENTITIES.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('audit.entityId')}>
          <Input
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
            className="font-mono"
          />
        </Field>
      </Card>
      <Card>
        <AuditTable entity={entity || undefined} entityId={debouncedId || undefined} />
      </Card>
    </div>
  );
}
