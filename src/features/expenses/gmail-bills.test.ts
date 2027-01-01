import { afterEach, expect, test, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { gmailBills } from './gmail-bills';

const scope = vi.hoisted(() => vi.fn());
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    addScope = scope;
    setCustomParameters() {}
    static credentialFromResult() {
      return { accessToken: 'synthetic-test' };
    }
  },
  reauthenticateWithPopup: vi.fn().mockResolvedValue({}),
}));
const user = { uid: 'example', email: 'example@example.test' } as User;
afterEach(() => {
  vi.unstubAllGlobals();
});

test('lists only subjects, scans the selected message and returns a stable account-bound key', async () => {
  const signal = new AbortController().signal;
  const read = vi.fn(async (url: string, options: RequestInit) => {
    expect(options.signal).toBe(signal);
    expect(options.headers).toEqual({ Authorization: 'Bearer synthetic-test' });
    expect(url).toMatch(/^https:\/\/gmail\.googleapis\.com\//);
    expect(url).not.toContain('synthetic-test');
    if (url.includes('maxResults=10')) return Response.json({ messages: [{ id: 'a' }, { id: 'b' }] });
    if (url.includes('format=metadata'))
      return Response.json({ payload: { headers: [{ name: 'Subject', value: 'Dinner' }] } });
    expect(url.endsWith('/b?format=full')).toBe(true);
    return Response.json({
      payload: {
        mimeType: 'text/html',
        body: { data: btoa('<p>Paid 500</p><img src="https://example.test"><script>ignore</script>') },
      },
    });
  });
  vi.stubGlobal('fetch', read);
  const list = await gmailBills(user, signal);
  expect(scope).toHaveBeenCalledWith('https://www.googleapis.com/auth/gmail.readonly');
  expect(read).toHaveBeenCalledTimes(3);
  expect(list[1].title).toBe('Dinner');
  const result = await list[1].scan();
  expect(result.text.trim()).toBe('Paid 500');
  expect(result.key).toMatch(/^[0-9a-f]{64}$/);
  expect((await list[1].scan()).key).toBe(result.key);
  const another = await gmailBills({ ...user, uid: 'different' }, signal);
  expect((await another[1].scan()).key).not.toBe(result.key);
});

test('empty search is distinct from a revoked grant', async () => {
  const signal = new AbortController().signal;
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response(null, { status: 403 })),
  );
  expect(await gmailBills(user, signal)).toEqual([]);
  await expect(gmailBills(user, signal)).rejects.toThrow('Gmail unavailable');
});
