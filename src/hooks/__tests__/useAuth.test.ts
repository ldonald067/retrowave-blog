import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { Profile } from '../../types/profile';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
    rpc: vi.fn(),
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      retry: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    }),
  },
}));

vi.mock('../../lib/auth-guard', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('../../lib/themes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/themes')>()),
  applyTheme: vi.fn(),
}));

import { useAuth } from '../useAuth';
import { supabase } from '../../lib/supabase';
import { requireAuth } from '../../lib/auth-guard';
import { applyTheme } from '../../lib/themes';

const mockUser = { id: 'user-1', email: 'test@example.com' };

const savedProfile: Profile = {
  id: 'user-1',
  username: 'testuser',
  display_name: 'New Name',
  bio: null,
  avatar_url: null,
  birth_year: 2000,
  age_verified: true,
  tos_accepted: true,
  theme: 'default',
  current_mood: null,
  current_music: null,
  status_message: null,
  is_admin: false,
  is_public: false,
  private_chapters: [],
  username_changed_at: null,
  created_at: '2026-04-17T00:00:00Z',
  updated_at: '2026-04-17T00:00:00Z',
};

describe('useAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
    } as never);
    vi.mocked(requireAuth).mockResolvedValue({
      user: null,
      error: 'You must be logged in to do that.',
    });
  });

  it('starts in loading state then resolves', async () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.profile).toBeNull();
  });

  it('signOut calls supabase auth signOut', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signOut();
    });

    expect(supabase.auth.signOut).toHaveBeenCalled();
  });

  it('updateProfile returns error when not logged in', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.updateProfile({ display_name: 'Test' });
    });

    expect(response.error).toBe('You must be logged in to do that.');
  });

  it('updateProfile uses the saved row immediately', async () => {
    vi.mocked(requireAuth).mockResolvedValueOnce({
      user: mockUser,
      error: null,
    } as never);

    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: savedProfile, error: null }),
    };
    vi.mocked(supabase.from).mockReturnValueOnce(query);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let response: { error: string | null } = { error: null };
    await act(async () => {
      response = await result.current.updateProfile({ display_name: 'New Name' });
    });

    expect(response.error).toBeNull();
    expect(query.update).toHaveBeenCalledWith({ display_name: 'New Name' });
    expect(query.eq).toHaveBeenCalledWith('id', mockUser.id);
    expect(query.select).toHaveBeenCalled();
    expect(result.current.profile).toEqual(savedProfile);
    expect(result.current.profileError).toBeNull();
  });

  // The screen that is saving cannot be closed, so a save must always end.
  it('updateProfile gives up on a stalled connection, and does not claim to know', async () => {
    vi.mocked(requireAuth).mockResolvedValueOnce({ user: mockUser, error: null } as never);
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      abortSignal: vi.fn((_: AbortSignal) => query),
      single: vi.fn(() => new Promise(() => {})),
    };
    vi.mocked(supabase.from).mockReturnValueOnce(query);
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    vi.useFakeTimers();
    try {
      const save = result.current.updateProfile({ display_name: 'New Name' });
      await vi.advanceTimersByTimeAsync(20_000);
      expect((await save).error).toMatch(/couldnt tell if that saved/);
      expect(query.abortSignal.mock.lastCall![0].aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refetchProfile bypasses the cooldown for the current user', async () => {
    const initialProfile: Profile = { ...savedProfile, display_name: 'Old Name' };
    const updatedProfile: Profile = { ...savedProfile, display_name: 'Updated Name' };

    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: mockUser } },
    } as never);

    let nextProfile = initialProfile;
    const query = {
      select: vi.fn().mockReturnThis(),
      retry: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockImplementation(() => Promise.resolve({ data: nextProfile, error: null })),
    };
    vi.mocked(supabase.from).mockReturnValue(query);

    const { result } = renderHook(() => useAuth());

    await waitFor(() => {
      expect(result.current.profile?.display_name).toBe('Old Name');
    });

    nextProfile = updatedProfile;

    await act(async () => {
      await result.current.refetchProfile();
    });

    expect(query.single).toHaveBeenCalledTimes(2);
    expect(result.current.profile?.display_name).toBe('Updated Name');
  });
});

describe('a save that got no answer', () => {
  const noAnswer = { data: null, error: { message: 'TypeError: Load failed', code: '' } };
  let row: Profile;
  /** How many reads fail before one gets through. */
  let failedReads: number;
  /** Whether the save reached the database before the connection went. */
  let lands: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    row = savedProfile;
    failedReads = 0;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(requireAuth).mockResolvedValue({ user: mockUser, error: null } as never);
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: mockUser } },
    } as never);
    vi.mocked(supabase.from).mockImplementation(() => {
      let updates: Partial<Profile> | null = null;
      const query = {
        select: () => query,
        retry: () => query,
        eq: () => query,
        abortSignal: () => query,
        update: (changes: Partial<Profile>) => ((updates = changes), query),
        single: () => {
          if (updates) {
            if (lands) row = { ...row, ...updates };
            return Promise.resolve(noAnswer);
          }
          if (failedReads > 0) {
            failedReads -= 1;
            return Promise.resolve(noAnswer);
          }
          return Promise.resolve({ data: { ...row }, error: null });
        },
      };
      return query as never;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function publish(readsLost = 0) {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.profile).not.toBeNull());
    failedReads = readsLost;
    vi.useFakeTimers();
    let error: string | null = '';
    await act(async () => {
      const save = result.current.updateProfile({ is_public: true });
      await vi.advanceTimersByTimeAsync(5000);
      error = (await save).error;
    });
    return { result, error };
  }

  it('counts as saved when the profile turns out to hold it', async () => {
    lands = true;
    const { result, error } = await publish();
    expect(error).toBeNull();
    expect(result.current.profile?.is_public).toBe(true);
  });

  it('is a network error when the profile does not hold it', async () => {
    lands = false;
    const { result, error } = await publish();
    expect(error).toMatch(/could not reach|network error|something went wrong/i);
    expect(result.current.profile?.is_public).toBe(false);
  });

  it('never leaves a public page shown as private once the connection is back', async () => {
    lands = true;
    const { result, error } = await publish(4); // more than one read's three tries
    expect(error).toMatch(/couldnt tell if that saved/);
    expect(result.current.profile?.is_public).toBe(false);

    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    expect(result.current.profile?.is_public).toBe(true);
  });
});

describe('the age check', () => {
  it('lets them in with what was saved, without reading the profile again', async () => {
    vi.clearAllMocks();
    const single = vi.fn().mockResolvedValue({
      data: { ...savedProfile, age_verified: false, tos_accepted: false, birth_year: null },
      error: null,
    });
    const query = { select: () => query, retry: () => query, eq: () => query, single };
    vi.mocked(supabase.from).mockReturnValue(query);
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    vi.mocked(requireAuth).mockResolvedValue({ user: mockUser, error: null } as never);
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: mockUser } },
    } as never);
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.profile?.age_verified).toBe(false));
    single.mockResolvedValue({ data: null, error: { message: 'TypeError: Load failed' } });

    await act(async () => {
      expect(await result.current.verifyAge(2000, true)).toEqual({ error: null });
    });
    expect(result.current.profile).toMatchObject({
      age_verified: true,
      tos_accepted: true,
      birth_year: 2000,
    });
  });
});

describe('session expiry reporting', () => {
  type AuthCallback = (event: string, session: { user: { id: string } } | null) => void;

  const captureAuthCallback = () => {
    let callback: AuthCallback | null = null;
    vi.mocked(supabase.auth.onAuthStateChange).mockImplementation((cb) => {
      callback = cb as unknown as AuthCallback;
      return { data: { subscription: { unsubscribe: vi.fn() } } } as never;
    });
    return () => callback!;
  };

  it('shows one message for one expiry, however many signals announce it', async () => {
    const { AUTH_SESSION_EXPIRED } = await import('../../lib/constants');
    const auth = captureAuthCallback();
    const { result } = renderHook(() => useAuth());

    // The resume check notices first; App shows the message and clears it.
    act(() => {
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED));
    });
    expect(result.current.sessionExpired).toBe(true);
    act(() => result.current.clearSessionExpired());

    // Then the client's own SIGNED_OUT (twice, as it can) for the same expiry.
    act(() => {
      auth()('SIGNED_OUT', null);
      auth()('SIGNED_OUT', null);
    });
    expect(result.current.sessionExpired).toBe(false);
  });

  it('a sign-out that fails offline says so, and a later expiry is still reported', async () => {
    const { AuthRetryableFetchError } = await import('@supabase/supabase-js');
    const auth = captureAuthCallback();
    vi.mocked(supabase.auth.signOut).mockResolvedValueOnce({
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const { result } = renderHook(() => useAuth());

    let outcome: { error: string | null; offline?: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.signOut({ scope: 'local' });
    });
    expect(outcome?.error).not.toBeNull();
    expect(outcome?.offline).toBe(true);

    // The failed attempt must not mark the next SIGNED_OUT as deliberate.
    act(() => auth()('SIGNED_OUT', null));
    expect(result.current.sessionExpired).toBe(true);
  });

  // supabase-js uses the same error class for a 503 from the server, which
  // read "ur offline" to someone who was online (finding 117).
  it('a sign-out that fails on a server outage is not called offline', async () => {
    const { AuthRetryableFetchError } = await import('@supabase/supabase-js');
    vi.mocked(supabase.auth.signOut).mockResolvedValueOnce({
      error: new AuthRetryableFetchError('Service Unavailable', 503),
    });
    const { result } = renderHook(() => useAuth());

    let outcome: { error: string | null; offline?: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.signOut({ scope: 'local' });
    });
    expect(outcome?.error).not.toBeNull();
    expect(outcome?.offline).toBe(false);
  });

  it('reports again after a real sign-in starts a new session', async () => {
    const auth = captureAuthCallback();
    const { result } = renderHook(() => useAuth());

    act(() => auth()('SIGNED_OUT', null));
    expect(result.current.sessionExpired).toBe(true);
    act(() => result.current.clearSessionExpired());

    act(() => auth()('SIGNED_IN', { user: { id: 'user-1' } }));
    act(() => auth()('SIGNED_OUT', null));
    expect(result.current.sessionExpired).toBe(true);
  });
});

describe('returning to the app', () => {
  // supabase-js reports SIGNED_IN each time the page becomes visible again, and
  // useAuth refetches the profile for it (finding 80: typed edits in the profile
  // editor, and the theme being tried, were wiped by leaving the app for 5s).
  type AuthCallback = (event: string, session: { user: typeof mockUser } | null) => void;

  let auth: AuthCallback | null = null;
  let row: Profile = savedProfile;
  const query = {
    select: vi.fn().mockReturnThis(),
    retry: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    // A fresh object per fetch, as PostgREST returns.
    single: vi.fn().mockImplementation(() => Promise.resolve({ data: { ...row }, error: null })),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    row = savedProfile;
    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: { user: mockUser } },
    } as never);
    vi.mocked(supabase.auth.onAuthStateChange).mockImplementation((cb) => {
      auth = cb as unknown as AuthCallback;
      return { data: { subscription: { unsubscribe: vi.fn() } } } as never;
    });
    vi.mocked(supabase.from).mockReturnValue(query);
  });

  const comeBackToTheApp = async () => {
    // Past the 2s refetch cooldown, as any real trip away from the app is.
    const later = Date.now() + 10_000;
    const now = vi.spyOn(Date, 'now').mockReturnValue(later);
    const fetches = query.single.mock.calls.length;
    act(() => auth!('SIGNED_IN', { user: mockUser }));
    await waitFor(() => expect(query.single).toHaveBeenCalledTimes(fetches + 1));
    await act(async () => {});
    now.mockRestore();
  };

  it('keeps the loaded profile, and the theme on screen, when nothing changed', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.profile).not.toBeNull());
    const loaded = result.current.profile;
    vi.mocked(applyTheme).mockClear();

    await comeBackToTheApp();

    expect(result.current.profile).toBe(loaded);
    expect(applyTheme).not.toHaveBeenCalled();
  });

  it('still takes a profile that changed elsewhere', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.profile).not.toBeNull());

    row = { ...savedProfile, theme: 'emo-dark', updated_at: '2026-09-30T00:00:00Z' };
    await comeBackToTheApp();

    expect(result.current.profile?.theme).toBe('emo-dark');
    expect(applyTheme).toHaveBeenLastCalledWith('emo-dark');
  });

  it('keeps the loaded profile when a refresh fails', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.profile).not.toBeNull());
    const loaded = result.current.profile;

    query.single.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST301', message: 'JWT expired' },
    });
    await comeBackToTheApp();

    expect(quiet).toHaveBeenCalled();
    expect(result.current.profile).toBe(loaded);
    expect(result.current.profileError).toBeNull();
    quiet.mockRestore();
  });

  it('reports a first load that fails, since there is no profile to keep', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    query.single.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST301', message: 'JWT expired' },
    });
    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.profileError).toMatch(/couldnt load/));
    expect(result.current.profile).toBeNull();
    quiet.mockRestore();
  });
});
