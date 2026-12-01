'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { TombolaForm } from '@/components/tombola-form';
import { useT } from '@/i18n';
import { client, unwrap } from '@/lib/api';
import { tombolasKey, useTombola } from '@/lib/tombola';

/** V1 step 3 · HR edits a tombola until entries close. */
export default function EditTombolaPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useTombola(id);
  return (
    <div>
      <PageHeader
        title={t('tb.edit')}
        back={<BackLink href={`/tombola/${id}`} label={q.data?.title ?? t('tb.title')} />}
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <TombolaForm
          tombola={q.data}
          submitLabel={t('common.save')}
          onSubmit={async (body) => {
            await unwrap(
              client.PUT('/api/v1/admin/tombolas/{id}', { params: { path: { id } }, body }),
            );
            await qc.invalidateQueries({ queryKey: tombolasKey });
            router.push(`/tombola/${id}`);
          }}
        />
      )}
    </div>
  );
}
