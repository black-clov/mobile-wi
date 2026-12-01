'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPostSchema,
  MAX_UPLOAD_BYTES,
  STAFF_POST_KINDS,
  type StaffPostKind,
} from '@wirky/shared';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { BackLink } from '@/components/back-link';
import { PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useT, type MessageKey } from '@/i18n';
import { client, errorMessage, fieldErrors, http, unwrap, uploadFile } from '@/lib/api';
import type { Page, PersonRow } from '@/lib/types';

const IMAGE_TYPES = ['image/jpeg', 'image/png'];

/** People matching the search, for the "person welcomed" picker. */
function usePeopleSearch(search: string) {
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(id);
  }, [search]);
  return useQuery({
    queryKey: ['lookup', 'people', debounced],
    queryFn: () =>
      http<Page<PersonRow>>('GET', '/admin/people', { query: { search: debounced, limit: 20 } }),
  });
}

/** V1 step 1 · HR publishes a post; a new-joiner post needs the person and their recorded consent. */
function NewPostForm() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [kind, setKind] = useState<StaffPostKind>(
    params.get('kind') === 'club' ? 'club' : 'new_joiner',
  );
  const [clubId, setClubId] = useState(params.get('clubId') ?? '');
  const clubs = useQuery({
    queryKey: ['clubs', 'list'],
    queryFn: () => unwrap(client.GET('/api/v1/admin/clubs')),
  });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [search, setSearch] = useState('');
  const [subjectPersonId, setSubjectPersonId] = useState('');
  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'uploading' | 'publishing'>(null);
  const people = usePeopleSearch(search);
  const newJoiner = kind === 'new_joiner';

  useEffect(() => {
    if (!photo) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function pickPhoto(file: File | undefined) {
    setErrors((e) => ({ ...e, photoFileId: '' }));
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES) {
      setErrors((e) => ({ ...e, photoFileId: t('feed.form.photoInvalid') }));
      return;
    }
    setPhoto(file);
  }

  async function publish() {
    setFormError(null);
    const candidate = {
      kind,
      title: title.trim() || null,
      body,
      subjectPersonId: newJoiner ? subjectPersonId || null : null,
      photoFileId: null as string | null,
      clubId: kind === 'club' ? clubId || null : null,
      consentConfirmed: newJoiner ? consent : false,
    };
    const check = createPostSchema.safeParse(candidate);
    if (!check.success) {
      const errs: Record<string, string> = {};
      for (const i of check.error.issues) errs[String(i.path[0] ?? '')] ??= i.message;
      return setErrors(errs);
    }
    setErrors({});
    try {
      if (photo) {
        setBusy('uploading');
        candidate.photoFileId = await uploadFile(photo);
      }
      setBusy('publishing');
      const post = await unwrap(
        client.POST('/api/v1/admin/posts', { body: createPostSchema.parse(candidate) }),
      );
      await qc.invalidateQueries({ queryKey: ['feed'] });
      router.push(`/feed/${post.id}`);
    } catch (e) {
      setFormError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader title={t('feed.new')} back={<BackLink href="/feed" label={t('feed.title')} />} />
      <Card>
        <CardBody>
          <form
            noValidate
            className="grid gap-5 lg:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void publish();
            }}
          >
            <Field label={t('feed.form.kind')} error={errors.kind}>
              <Select value={kind} onChange={(e) => setKind(e.target.value as StaffPostKind)}>
                {STAFF_POST_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`feed.kind.${k}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`${t('feed.form.title')} (${t('common.optional')})`} error={errors.title}>
              <Input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
            </Field>

            {kind === 'club' && (
              <Field label={t('feed.form.club')} error={errors.clubId} required>
                <Select value={clubId} onChange={(e) => setClubId(e.target.value)}>
                  <option value="">{t('feed.form.clubNone')}</option>
                  {clubs.data
                    ?.filter((c) => !c.archived)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
            {newJoiner && (
              <>
                <Field label={t('feed.form.subjectSearch')}>
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('feed.form.subjectSearch')}
                  />
                </Field>
                <Field label={t('feed.form.subject')} error={errors.subjectPersonId} required>
                  <Select
                    value={subjectPersonId}
                    onChange={(e) => setSubjectPersonId(e.target.value)}
                  >
                    <option value="">{t('feed.form.subjectNone')}</option>
                    {people.data?.data.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {t(`personStatus.${p.status}` as MessageKey)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}

            <Field
              label={t('feed.form.body')}
              error={errors.body}
              required
              className="lg:col-span-2"
            >
              <Textarea
                value={body}
                rows={6}
                maxLength={4000}
                onChange={(e) => setBody(e.target.value)}
              />
            </Field>

            <div className="flex flex-col gap-3 lg:col-span-2">
              <Field label={t('feed.form.photo')} error={errors.photoFileId}>
                <Input
                  type="file"
                  accept="image/jpeg,image/png"
                  className="py-2"
                  onChange={(e) => pickPhoto(e.target.files?.[0])}
                />
              </Field>
              {preview && (
                <div className="flex flex-wrap items-end gap-3">
                  <img
                    src={preview}
                    alt={t('feed.photo')}
                    className="h-40 w-full max-w-xs rounded-xl object-cover"
                  />
                  <Button variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                    <Trash2 className="size-4" aria-hidden />
                    {t('feed.form.removePhoto')}
                  </Button>
                </div>
              )}
              {!preview && (
                <p className="inline-flex items-center gap-2 text-xs text-muted">
                  <ImagePlus className="size-4" aria-hidden />
                  JPG / PNG
                </p>
              )}
            </div>

            {newJoiner && (
              <div className="lg:col-span-2">
                <Checkbox label={t('feed.form.consent')} checked={consent} onChange={setConsent} />
                {errors.consentConfirmed && (
                  <p className="text-xs font-medium text-danger">{errors.consentConfirmed}</p>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 lg:col-span-2">
              <FormError message={formError} />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" loading={!!busy}>
                  {t('feed.form.publish')}
                </Button>
                {busy === 'uploading' && (
                  <span className="text-sm text-muted">{t('feed.form.uploading')}</span>
                )}
              </div>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

export default function NewPostPage() {
  return (
    <Suspense>
      <NewPostForm />
    </Suspense>
  );
}
