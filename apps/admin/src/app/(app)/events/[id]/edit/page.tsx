'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { EventForm } from '@/components/event-form';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { useT } from '@/i18n';
import { client, unwrap } from '@/lib/api';
import { eventsKey, useEvent } from '@/lib/events';

/** V1 step 3 · HR edits an event; people registered are told when the date or place changes. */
export default function EditEventPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useEvent(id);
  return (
    <div>
      <PageHeader
        title={t('ev.edit')}
        back={<BackLink href={`/events/${id}`} label={q.data?.title ?? t('ev.title')} />}
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <EventForm
          event={q.data}
          submitLabel={t('common.save')}
          onSubmit={async ({ announce: _announce, ...body }) => {
            await unwrap(
              client.PUT('/api/v1/admin/events/{id}', { params: { path: { id } }, body }),
            );
            await qc.invalidateQueries({ queryKey: eventsKey });
            router.push(`/events/${id}`);
          }}
        />
      )}
    </div>
  );
}
