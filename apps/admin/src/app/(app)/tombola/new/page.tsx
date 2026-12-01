'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { PageHeader } from '@/components/states';
import { TombolaForm } from '@/components/tombola-form';
import { useT } from '@/i18n';
import { client, unwrap } from '@/lib/api';
import { tombolasKey } from '@/lib/tombola';

/** V1 step 3 · HR prepares a tombola; it stays a draft until opened. */
export default function NewTombolaPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div>
      <PageHeader
        title={t('tb.new')}
        subtitle={t('tb.newHelp')}
        back={<BackLink href="/tombola" label={t('tb.title')} />}
      />
      <TombolaForm
        submitLabel={t('tb.form.save')}
        onSubmit={async (body) => {
          const created = await unwrap(client.POST('/api/v1/admin/tombolas', { body }));
          await qc.invalidateQueries({ queryKey: tombolasKey });
          router.push(`/tombola/${created.id}`);
        }}
      />
    </div>
  );
}
