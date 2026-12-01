import { useQuery } from '@tanstack/react-query';
import { Linking, Platform } from 'react-native';
import { currentLocale } from '@/i18n';
import { api, unwrap, type Res } from './api';

export type RequestType = Res<'MyRequests_catalogue'>[number];
export type RequestView = Res<'MyRequests_mine'>[number];
export type RequestDetail = Res<'MyRequests_get'>;
export type RequestCategory = RequestType['category'];

/** Display order of the request areas. */
export const CATEGORIES: RequestCategory[] = ['hr', 'it', 'admin'];

export const requestTypesKey = ['request-types'] as const;
export const myRequestsKey = ['requests'] as const;
export const requestKey = (id: string) => ['requests', id] as const;

/** Active request catalogue (labels and steps come in the user's language). */
export function useRequestTypes() {
  return useQuery({
    queryKey: [...requestTypesKey, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/request-types')),
  });
}

export function useMyRequests() {
  return useQuery({
    queryKey: [...myRequestsKey, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/requests')),
  });
}

/** Opens the request's document (short-lived link) in a new tab or the system viewer. */
export async function openRequestDocument(id: string) {
  const { url } = await unwrap(
    api.GET('/api/v1/me/requests/{id}/document', { params: { path: { id } } }),
  );
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else await Linking.openURL(url);
}

/** Label shown for a request: the current step while open, otherwise its outcome. */
export function statusLabel(
  r: Pick<RequestView, 'status' | 'step' | 'steps'>,
  t: (k: string) => string,
) {
  if (r.status === 'open') return r.steps[r.step] ?? '';
  return t(`requests.status.${r.status}`);
}

export function statusTone(r: Pick<RequestView, 'status'>) {
  return r.status === 'done'
    ? ('success' as const)
    : r.status === 'open'
      ? ('warning' as const)
      : ('neutral' as const);
}
