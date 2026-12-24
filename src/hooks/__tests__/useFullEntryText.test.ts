import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const { mockIn } = vi.hoisted(() => ({ mockIn: vi.fn() }));
vi.mock('../../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ retry: () => ({ in: mockIn }) }) }) },
}));
vi.mock('../../lib/retry', () => ({
  withRetry: vi.fn((fn: () => Promise<unknown>) => fn()),
}));

import { useFullEntryText } from '../useFullEntryText';
import type { Post } from '../../types/post';

const entry = (id: string, over: Partial<Post> = {}) =>
  ({
    id,
    content: 'excerpt',
    content_truncated: true,
    updated_at: '2026-12-01T00:00:00+00:00',
    ...over,
  }) as Post;

const setup = (posts: Post[], enabled = true, userId: string | null = 'me') =>
  renderHook((p) => useFullEntryText(p.posts, p.enabled, p.userId), {
    initialProps: { posts, enabled, userId },
  });

describe('useFullEntryText', () => {
  beforeEach(() => {
    mockIn.mockReset();
    mockIn.mockImplementation((_column: string, ids: string[]) =>
      Promise.resolve({ data: ids.map((id) => ({ id, content: `all of ${id}` })), error: null })
    );
  });

  it('fetches nothing until there is a search', () => {
    const { result } = setup([entry('a')], false);
    expect(mockIn).not.toHaveBeenCalled();
    expect(result.current.incomplete).toBe(false);
    expect(result.current.textOf(entry('a'))).toBe('excerpt');
  });

  it('fetches only the entries that were cut short', async () => {
    const short = entry('b', { content: 'short one', content_truncated: false });
    const { result } = setup([entry('a'), short]);
    expect(result.current.incomplete).toBe(true);
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    expect(mockIn).toHaveBeenCalledExactlyOnceWith('id', ['a']);
    expect(result.current.textOf(entry('a'))).toBe('all of a');
    expect(result.current.textOf(short)).toBe('short one');
  });

  it('works through a long journal in batches', async () => {
    const { result } = setup(Array.from({ length: 45 }, (_, i) => entry(`p${i}`)));
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    expect(mockIn.mock.calls.map((call) => (call[1] as string[]).length)).toEqual([20, 20, 5]);
  });

  it('keeps what it has for the next search, and refetches an edited entry', async () => {
    const { result, rerender } = setup([entry('a')]);
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    rerender({ posts: [entry('a')], enabled: false, userId: 'me' });
    rerender({ posts: [entry('a')], enabled: true, userId: 'me' });
    expect(result.current.incomplete).toBe(false);
    expect(mockIn).toHaveBeenCalledTimes(1);

    const edited = entry('a', { updated_at: '2026-12-02T00:00:00+00:00' });
    rerender({ posts: [edited], enabled: true, userId: 'me' });
    expect(result.current.incomplete).toBe(true);
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    expect(mockIn).toHaveBeenCalledTimes(2);
  });

  it('stops on a failure and stays incomplete until retried', async () => {
    mockIn.mockResolvedValueOnce({ data: null, error: { message: 'boom', code: '500' } });
    const { result } = setup([entry('a')]);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.incomplete).toBe(true);
    expect(mockIn).toHaveBeenCalledTimes(1);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it('asks once for an entry deleted elsewhere, and falls back to its excerpt', async () => {
    mockIn.mockResolvedValue({ data: [], error: null });
    const { result } = setup([entry('a')]);
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    expect(mockIn).toHaveBeenCalledTimes(1);
    expect(result.current.textOf(entry('a'))).toBe('excerpt');
  });

  it('drops the text when the account changes', async () => {
    const { result, rerender } = setup([entry('a')]);
    await waitFor(() => expect(result.current.incomplete).toBe(false));
    rerender({ posts: [entry('a')], enabled: false, userId: 'someone-else' });
    expect(result.current.textOf(entry('a'))).toBe('excerpt');
  });
});
