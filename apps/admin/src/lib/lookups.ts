'use client';

import { useQuery } from '@tanstack/react-query';
import { http } from './api';
import type { ClientRow, DocumentType, OnboardingTemplate, Page, UserRow } from './types';

/** Small reference lists used by filters and form selects. */
export function useClients(enabled = true) {
  return useQuery({
    queryKey: ['lookup', 'clients'],
    queryFn: () => http<Page<ClientRow>>('GET', '/admin/clients', { query: { limit: 100 } }),
    enabled,
  });
}

export function useDeliveryManagers(enabled = true) {
  return useQuery({
    queryKey: ['lookup', 'managers'],
    queryFn: () => http<UserRow[]>('GET', '/admin/users', { query: { role: 'delivery_manager' } }),
    enabled,
  });
}

export function useDocumentTypes(enabled = true) {
  return useQuery({
    queryKey: ['document-types'],
    queryFn: () => http<DocumentType[]>('GET', '/admin/document-types'),
    enabled,
  });
}

export function useTemplates(enabled = true) {
  return useQuery({
    queryKey: ['onboarding-templates'],
    queryFn: () => http<OnboardingTemplate[]>('GET', '/admin/onboarding-templates'),
    enabled,
  });
}
