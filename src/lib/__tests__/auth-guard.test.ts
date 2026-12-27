import { afterEach, expect, it, vi } from 'vitest';
import { requireAuth } from '../auth-guard';

vi.mock('../supabase', () => ({
  supabase: { auth: { getSession: () => new Promise(() => {}) } },
}));
afterEach(() => void vi.useRealTimers());

it('stops waiting for a session that cannot be renewed on a stalled connection', async () => {
  vi.useFakeTimers();
  const auth = requireAuth();
  await vi.advanceTimersByTimeAsync(15_000);
  expect((await auth).error).toMatch(/could not reach the server/i);
});
