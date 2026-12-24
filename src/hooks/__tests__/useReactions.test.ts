import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock supabase
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

// Mock auth-guard
vi.mock('../../lib/auth-guard', () => ({
  requireAuth: vi.fn(),
}));

// Mock haptic (no-op in tests)
vi.mock('../../lib/capacitor', () => ({
  hapticImpact: vi.fn().mockResolvedValue(undefined),
}));

import { useReactions } from '../useReactions';
import { supabase } from '../../lib/supabase';
import { requireAuth } from '../../lib/auth-guard';

const mockUser = { id: 'user-1', email: 'test@example.com' };

// Helper to set up supabase.from() chain for insert or delete
function mockInsertChain(error: unknown = null) {
  const insertMock = vi.fn().mockResolvedValue({ error });
  vi.mocked(supabase.from).mockReturnValue({ insert: insertMock });
  return insertMock;
}

function mockDeleteChain(error: unknown = null) {
  const eqReactionType = vi.fn().mockResolvedValue({ error });
  const eqUserId = vi.fn().mockReturnValue({ eq: eqReactionType });
  const eqPostId = vi.fn().mockReturnValue({ eq: eqUserId });
  const deleteMock = vi.fn().mockReturnValue({ eq: eqPostId });
  vi.mocked(supabase.from).mockReturnValue({ delete: deleteMock });
  return deleteMock;
}

describe('useReactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue({ user: mockUser, error: null } as never);
  });

  it('inserts a new reaction when emoji is not active', async () => {
    const insertMock = mockInsertChain();

    const { result } = renderHook(() => useReactions());

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.toggleReaction('post-1', '❤️', []);
    });

    expect(supabase.from).toHaveBeenCalledWith('post_reactions');
    expect(insertMock).toHaveBeenCalledWith({
      post_id: 'post-1',
      user_id: 'user-1',
      reaction_type: '❤️',
    });
    expect(response.error).toBeNull();
  });

  it('deletes an existing reaction when emoji is active', async () => {
    mockDeleteChain();

    const { result } = renderHook(() => useReactions());

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.toggleReaction('post-1', '🔥', ['🔥']);
    });

    expect(supabase.from).toHaveBeenCalledWith('post_reactions');
    expect(response.error).toBeNull();
  });

  it('calls onOptimisticUpdate before server round-trip', async () => {
    mockInsertChain();
    const onOptimisticUpdate = vi.fn();

    const { result } = renderHook(() => useReactions({ onOptimisticUpdate }));

    await act(async () => {
      await result.current.toggleReaction('post-1', '✨', []);
    });

    expect(onOptimisticUpdate).toHaveBeenCalledWith('post-1', '✨', 'user-1', false);
  });

  it('rolls back optimistic update on server error', async () => {
    mockInsertChain({ message: 'insert failed', code: '500' });
    const onOptimisticUpdate = vi.fn();

    const { result } = renderHook(() => useReactions({ onOptimisticUpdate }));

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.toggleReaction('post-1', '😂', []);
    });

    // First call: optimistic (wasActive=false)
    expect(onOptimisticUpdate).toHaveBeenCalledWith('post-1', '😂', 'user-1', false);
    // Second call: rollback (wasActive flipped to true)
    expect(onOptimisticUpdate).toHaveBeenCalledWith('post-1', '😂', 'user-1', true);
    expect(response.error).toBeTruthy();
  });

  // The per-minute limit is an RLS check, so it arrives as 42501 and read
  // "You do not have permission" (finding 114).
  // A refused insert, then the entry lookup the hook makes to tell a vanished
  // entry from the limit. `lookup` is what posts' select resolves to.
  function mockRefusedInsert(lookup: { data: unknown; error: unknown }) {
    const insertMock = vi.fn().mockResolvedValue({
      error: {
        message: 'new row violates row-level security policy for table "post_reactions"',
        code: '42501',
      },
    });
    const maybeSingle = vi.fn().mockResolvedValue(lookup);
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    vi.mocked(supabase.from).mockImplementation(
      (table: string) => (table === 'posts' ? { select } : { insert: insertMock }) as never
    );
    return { eq };
  }

  async function reactTo(postId: string) {
    const { result } = renderHook(() => useReactions());
    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.toggleReaction(postId, '😂', []);
    });
    return response;
  }

  it('keeps a reaction the server already has', async () => {
    // A retry after a lost reply, or the same reaction made on another device.
    mockInsertChain({ code: '23505', message: 'duplicate key value' });
    const onOptimisticUpdate = vi.fn();

    const { result } = renderHook(() => useReactions({ onOptimisticUpdate }));
    let response: { error: string | null } = { error: 'unset' };
    await act(async () => {
      response = await result.current.toggleReaction('post-1', '❤️', []);
    });

    expect(response.error).toBeNull();
    expect(onOptimisticUpdate).toHaveBeenCalledOnce();
  });

  it('names the reaction limit when the insert is refused by RLS', async () => {
    const { eq } = mockRefusedInsert({ data: { id: 'post-1' }, error: null });
    const response = await reactTo('post-1');
    expect(eq).toHaveBeenCalledWith('id', 'post-1');
    expect(response.error).toBe("You're reacting too fast. Wait a minute and try again.");
  });

  // can_react_to_post is false for a missing entry and RLS runs before the
  // foreign key, so an entry deleted elsewhere is a 42501 too (finding 120).
  it('says the entry is gone when a refused insert was for a deleted entry', async () => {
    mockRefusedInsert({ data: null, error: null });
    const response = await reactTo('post-1');
    expect(response.error).toBe('~ that entry is gone ~');
  });

  it('falls back to the limit when the entry lookup itself fails', async () => {
    mockRefusedInsert({ data: null, error: { message: 'Failed to fetch' } });
    const response = await reactTo('post-1');
    expect(response.error).toBe("You're reacting too fast. Wait a minute and try again.");
  });

  it('returns auth error when not logged in', async () => {
    vi.mocked(requireAuth).mockResolvedValueOnce({
      user: null,
      error: 'You must be logged in to do that.',
    });

    const { result } = renderHook(() => useReactions());

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.toggleReaction('post-1', '❤️', []);
    });

    expect(response.error).toBe('You must be logged in to do that.');
    // Should not have called supabase
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('cooldown prevents rapid double-taps within 400ms window', async () => {
    // First insert resolves immediately
    mockInsertChain();

    const { result } = renderHook(() => useReactions());

    // First call completes normally
    await act(async () => {
      await result.current.toggleReaction('post-1', '❤️', []);
    });

    // Second call immediately after — within the 400ms cooldown window
    // Reset the from mock so we can track if it's called again
    vi.mocked(supabase.from).mockClear();

    let secondResponse: { error: string | null } = { error: 'not set' };
    await act(async () => {
      secondResponse = await result.current.toggleReaction('post-1', '❤️', []);
    });

    // Should be silently ignored by cooldown guard (returns null error)
    expect(secondResponse.error).toBeNull();
    // Supabase should NOT have been called for the second request
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
