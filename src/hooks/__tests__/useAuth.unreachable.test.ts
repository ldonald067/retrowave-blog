import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { AUTH_STORAGE_KEY } from '../../lib/auth-link';
import { useAuth } from '../useAuth';

// The real Supabase client on purpose: it retries reads by itself, on top of
// withRetry, and a mocked client cannot show the two multiplying (finding 152).

const inAnHour = Math.floor(Date.now() / 1000) + 3600;
const part = (value: object) => btoa(JSON.stringify(value));
const user = { id: 'user-1', email: 'jane@example.com', user_metadata: {}, app_metadata: {} };

beforeEach(() => {
  localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify({
      access_token: `${part({ alg: 'HS256' })}.${part({ sub: user.id, exp: inAnHour })}.x`,
      refresh_token: 'refresh',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: inAnHour,
      user,
    })
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('says so within a few seconds when the profile cannot be reached', async () => {
  const fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new TypeError('Failed to fetch'));
  const { result } = renderHook(() => useAuth());

  await waitFor(() => expect(result.current.profileError).toMatch(/couldnt load/), {
    timeout: 4000,
  });

  expect(result.current.loading).toBe(false);
  const profileRequests = fetchSpy.mock.calls.filter(
    ([url]) => typeof url === 'string' && url.includes('/profiles')
  );
  expect(profileRequests).toHaveLength(3);
});
