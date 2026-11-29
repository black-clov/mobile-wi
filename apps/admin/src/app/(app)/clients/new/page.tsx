'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ClientForm } from '@/components/client-form';
import { PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useT } from '@/i18n';
import { http } from '@/lib/api';

export default function NewClientPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div>
      <BackLink href="/clients" label={t('clients.title')} />
      <PageHeader title={t('clients.new')} />
      <Card className="p-5 sm:p-6">
        <ClientForm
          submitLabel={t('common.create')}
          onCancel={() => router.back()}
          onSave={async (data) => {
            const c = await http<{ id: string }>('POST', '/admin/clients', { body: data });
            await qc.invalidateQueries({ queryKey: ['clients'] });
            await qc.invalidateQueries({ queryKey: ['lookup', 'clients'] });
            router.push(`/clients/${c.id}`);
          }}
        />
      </Card>
    </div>
  );
}
