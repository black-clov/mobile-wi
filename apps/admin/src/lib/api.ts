/**
 * API access. `client` is the typed client generated from the OpenAPI document (@wirky/api-client);
 * `http` is a thin JSON helper on the same session/refresh rules for endpoints whose responses are
 * not typed in the OpenAPI document yet (their shapes live in ./types.ts).
 */
import { ApiError, createApiClient, unwrap, type Problem } from '@wirky/api-client';
import { getLocale } from '@/i18n';
import { API_URL, getAccessToken, refreshSession } from './session';

export { ApiError, unwrap };

export const client = createApiClient({
  baseUrl: API_URL,
  client: 'admin',
  getAccessToken,
  getLocale,
  refresh: refreshSession,
});

type Query = Record<string, string | number | boolean | undefined | null>;

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${API_URL}/api/v1${path}`);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  return url.toString();
}

async function send(
  method: string,
  path: string,
  opts: { query?: Query; body?: unknown },
  retry = true,
): Promise<Response> {
  const headers: Record<string, string> = { 'X-Client': 'admin', 'X-Locale': getLocale() };
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(buildUrl(path, opts.query), {
    method,
    headers,
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && retry) {
    const fresh = await refreshSession();
    if (fresh) return send(method, path, opts, false);
  }
  return res;
}

async function toError(res: Response): Promise<ApiError> {
  let p: Partial<Problem> = {};
  try {
    p = (await res.json()) as Partial<Problem>;
  } catch {
    // not JSON
  }
  return new ApiError({
    type: p.type ?? 'about:blank',
    title: p.title ?? res.statusText,
    status: res.status,
    detail: p.detail,
    code: p.code,
    errors: p.errors,
  });
}

/** JSON request on /api/v1. Throws ApiError with the RFC 9457 problem on failure. */
export async function http<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  opts: { query?: Query; body?: unknown } = {},
): Promise<T> {
  const res = await send(method, path, opts);
  if (!res.ok) throw await toError(res);
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('json')) return (await res.json()) as T;
  return (await res.text()) as unknown as T;
}

/** Downloads a file endpoint (e.g. the finance export) with the Bearer token and saves it. */
export async function download(path: string, query: Query, fallbackName: string): Promise<void> {
  const res = await send('GET', path, { query });
  if (!res.ok) throw await toError(res);
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  saveBlob(blob, name);
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a short-lived presigned file URL returned by the API ({url}). */
export async function openFile(fileId: string): Promise<void> {
  // Open the tab synchronously (popup blockers), then point it at the presigned URL.
  const win = window.open('', '_blank');
  if (win) win.opener = null;
  try {
    const { url } = await unwrap(
      client.GET('/api/v1/files/{id}/download-url', { params: { path: { id: fileId } } }),
    );
    if (win) win.location.href = url;
    else window.location.assign(url);
  } catch (e) {
    win?.close();
    throw e;
  }
}

/** Upload flow (DO-03): presigned PUT, returns the fileId to register. */
export async function uploadFile(file: File): Promise<string> {
  const mimeType = file.type as 'image/jpeg' | 'image/png' | 'application/pdf';
  const target = await unwrap(
    client.POST('/api/v1/files/upload-url', {
      body: { fileName: file.name, mimeType, sizeBytes: file.size },
    }),
  );
  const put = await fetch(target.uploadUrl, { method: 'PUT', headers: target.headers, body: file });
  if (!put.ok)
    throw new ApiError({
      type: 'about:blank',
      title: `Upload failed (${put.status})`,
      status: put.status,
    });
  return target.fileId;
}

export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError)
    return e.problem.detail ? `${e.problem.title} ${e.problem.detail}` : e.problem.title;
  if (e instanceof Error) return e.message;
  return fallback;
}

export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.problem.errors) return {};
  return Object.fromEntries(e.problem.errors.map((x) => [x.field, x.message]));
}
