import { afterEach, expect, it, vi } from 'vitest';
import { blockUserByUsername } from '../reporting';

const { abortSignal } = vi.hoisted(() => ({
  abortSignal: vi.fn((_: AbortSignal) => new Promise(() => {})),
}));
vi.mock('../supabase', () => ({ supabase: { rpc: () => ({ abortSignal }) } }));
afterEach(() => void vi.useRealTimers());

// The "block?" dialog cannot be closed while it works.
it('gives up on a block that never answers, and stops the request', async () => {
  vi.useFakeTimers();
  const block = blockUserByUsername('glitterkid');
  await vi.advanceTimersByTimeAsync(15_000);
  expect((await block).error).toMatch(/network error/i);
  expect(abortSignal.mock.lastCall![0].aborted).toBe(true);
});
