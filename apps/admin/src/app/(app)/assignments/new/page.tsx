'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AssignmentForm } from '@/components/assignment-form';
import { BackLink } from '@/components/back-link';
import { PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { AssignmentView } from '@/lib/types';

export default function NewAssignmentPage() {
  const t = useT();
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div>
      <BackLink href="/assignments" label={t('asg.title')} />
      <PageHeader title={t('asg.new')} />
      <Card className="p-5 sm:p-6">
        {can('assignments.edit') ? (
          <AssignmentForm
            submitLabel={t('common.create')}
            onCancel={() => router.back()}
            onSave={async (data) => {
              const a = await http<AssignmentView>('POST', '/admin/assignments', { body: data });
              await qc.invalidateQueries({ queryKey: ['assignments'] });
              router.push(`/assignments/${a.id}`);
            }}
          />
        ) : (
          <p className="text-sm text-muted">{t('asg.onlyDm')}</p>
        )}
      </Card>
    </div>
  );
}
