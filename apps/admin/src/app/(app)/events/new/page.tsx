'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { EventForm } from '@/components/event-form';
import { PageHeader } from '@/components/states';
import { useT } from '@/i18n';
import { client, unwrap } from '@/lib/api';
import { eventsKey } from '@/lib/events';

/** V1 step 3 · HR creates an event, optionally announced in the feed. */
export default function NewEventPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div>
      <PageHeader title={t('ev.new')} back={<BackLink href="/events" label={t('ev.title')} />} />
      <EventForm
        submitLabel={t('ev.form.create')}
        onSubmit={async (body) => {
          const created = await unwrap(client.POST('/api/v1/admin/events', { body }));
          await qc.invalidateQueries({ queryKey: eventsKey });
          if (body.announce) await qc.invalidateQueries({ queryKey: ['feed'] });
          router.push(`/events/${created.id}`);
        }}
      />
    </div>
  );
}
