'use client';

import { useState } from 'react';
import type { z, ZodType } from 'zod';
import { errorMessage, fieldErrors } from './api';

/**
 * Minimal form state validated with the shared Zod schemas from @wirky/shared,
 * so the browser applies exactly the API's rules; server field errors are merged in.
 */
export function useZodForm<S extends ZodType, V extends Record<string, unknown>>(
  schema: S,
  initial: V,
) {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof V>(key: K, value: V[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  /** `transform` maps the raw inputs (e.g. '' → null) before validation. */
  async function submit(
    onValid: (data: z.output<S>) => Promise<void>,
    fallback = 'Error',
    transform: (v: V) => unknown = (v) => v,
  ) {
    setFormError(null);
    const parsed = schema.safeParse(transform(values));
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const k = String(i.path[0] ?? '');
        errs[k] ??= i.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onValid(parsed.data);
    } catch (e) {
      setFormError(errorMessage(e, fallback));
      setErrors(fieldErrors(e));
    } finally {
      setSubmitting(false);
    }
  }

  return { values, set, setValues, errors, formError, submitting, submit };
}

/** Empty strings in optional inputs become null for the API. */
export const orNull = (v: string | null | undefined) => (v && v.trim() !== '' ? v.trim() : null);
