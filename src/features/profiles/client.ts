import type { User } from 'firebase/auth';

export class ProfileError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function profilePath(id: string, resource = '') {
  return '/profiles/' + encodeURIComponent(id) + resource;
}
export async function profileRequest<T>(
  user: User,
  path: string,
  options: { method?: string; payload?: unknown; key?: string; signal?: AbortSignal; binary?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + (await user.getIdToken()) };
  if (options.payload !== undefined) headers['Content-Type'] = 'application/json';
  if (options.key) headers['Idempotency-Key'] = options.key;
  const response = await fetch('/api/v1' + path, {
    headers,
    method: options.method ?? 'GET',
    signal: options.signal,
    body: options.payload === undefined ? undefined : JSON.stringify(options.payload),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (
    !response.ok ||
    (!options.binary &&
      response.status !== 204 &&
      !response.headers.get('content-type')?.includes('application/json'))
  ) {
    const body: unknown = await response.json().catch(() => undefined);
    const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
    throw new ProfileError(
      typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
        ? error.message
        : 'Couldn’t open this profile. Try again.',
      response.status,
    );
  }
  if (options.binary) return (await response.blob()) as T;
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
export async function readProfileList<T>(user: User, id: string, resource: string, signal: AbortSignal) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const page: { items: T[]; nextCursor: string | null } = await profileRequest(
      user,
      profilePath(id, '/' + resource + '?' + params),
      { signal },
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}
export async function receiptBody(file: File) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Couldn’t open this file.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: file.type, bytes: data };
}
