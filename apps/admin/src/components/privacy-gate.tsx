'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { FormError } from './ui/field';

/** Section 10: privacy notice accepted at first login and again when its version changes. */
export function PrivacyGate() {
  const t = useT();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => unwrap(client.GET('/api/v1/me')) });
  const accept = useMutation({
    mutationFn: (version: string) =>
      unwrap(client.POST('/api/v1/me/privacy/accept', { body: { version } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
  });
  const privacy = me.data?.privacy;
  if (!privacy?.mustAccept) return null;
  return (
    <Dialog
      open
      dismissible={false}
      onClose={() => undefined}
      title={t('privacy.title')}
      footer={
        <Button onClick={() => accept.mutate(privacy.requiredVersion)} loading={accept.isPending}>
          {t('privacy.accept')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 text-sm leading-relaxed">
        <p>{t('privacy.body1')}</p>
        <p>{t('privacy.body2')}</p>
        <p>{t('privacy.body3')}</p>
        <p className="text-xs text-muted">Version {privacy.requiredVersion}</p>
        <FormError message={accept.error ? errorMessage(accept.error, t('common.error')) : null} />
      </div>
    </Dialog>
  );
}
