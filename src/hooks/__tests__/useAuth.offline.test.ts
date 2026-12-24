import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { requireAuth } from '../../lib/auth-guard';
import { AUTH_STORAGE_KEY } from '../../lib/auth-link';
import { useAuth } from '../useAuth';

// The app opened with an expired token and no connection. The real Supabase
// client on purpose: how long it retries, what it returns and that it keeps the
// session are what the app has to live with (finding 153).

const user = { id: 'user-1', email: 'jane@example.com', user_metadata: {}, app_metadata: {} };
const part = (value: object) => btoa(JSON.stringify(value));
const session = (expiresIn: number) => {
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  return {
    access_token: `${part({ alg: 'HS256' })}.${part({ sub: user.id, exp })}.x`,
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: exp,
    user,
  };
};
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const online = (url: unknown) => {
  const isToken = typeof url === 'string' && url.includes('/token');
  return Promise.resolve(
    Response.json(isToken ? session(3600) : { id: user.id, theme: 'classic-xanga' })
  );
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session(-60)));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('never takes a lost connection for a sign-out, and signs back in when it returns', async () => {
  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new TypeError('Failed to fetch'));
  const { result } = renderHook(() => useAuth());
  expect(result.current.loading).toBe(true);

  await advance(5_000);
  expect(result.current).toMatchObject({ loading: false, sessionUnreachable: true, user: null });

  // Past every retry the client makes, when it finally answers "no session".
  const answer = requireAuth();
  await advance(90_000);
  expect(result.current).toMatchObject({ loading: false, sessionUnreachable: true });
  expect((await answer).error).toMatch(/check your connection/i);
  expect(localStorage.getItem(AUTH_STORAGE_KEY)).toContain('refresh');

  fetchSpy.mockImplementation(online);
  act(() => result.current.retrySession());
  expect(result.current).toMatchObject({ loading: true, sessionUnreachable: false });
  await advance(1_000);
  expect(result.current).toMatchObject({ loading: false, sessionUnreachable: false });
  expect(result.current.user?.id).toBe(user.id);
  expect(result.current.profile?.id).toBe(user.id);
});

it('opens the journal by itself when the connection returns first', async () => {
  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new TypeError('Failed to fetch'));
  const { result } = renderHook(() => useAuth());
  await advance(5_000);
  expect(result.current.sessionUnreachable).toBe(true);

  fetchSpy.mockImplementation(online);
  await advance(30_000);
  expect(result.current).toMatchObject({ loading: false, sessionUnreachable: false });
  expect(result.current.user?.id).toBe(user.id);
});

it('still knows someone with no saved session is signed out, offline or not', async () => {
  localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
  const { result } = renderHook(() => useAuth());
  await advance(100);
  expect(result.current).toMatchObject({ loading: false, sessionUnreachable: false, user: null });
});
