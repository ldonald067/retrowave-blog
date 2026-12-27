import { afterEach, expect, it, vi } from 'vitest';
import { isUsernameAvailable } from '../username';

vi.mock('../supabase', () => ({ supabase: { rpc: () => new Promise(() => {}) } }));
afterEach(() => void vi.useRealTimers());

it('stops waiting on a stalled connection, and leaves the answer to the database', async () => {
  vi.useFakeTimers();
  const free = isUsernameAvailable('glitterkid');
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await free).toBeNull();
});
