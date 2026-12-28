import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { useAuth } from '../hooks/useAuth';
import type { usePosts } from '../hooks/usePosts';
import type { Post } from '../types/post';
import type { Profile } from '../types/profile';

// The two hooks that talk to the server are stood in for, so each test can put
// App in a state that is hard to reach for real: a failed feed, a failed profile.
const server = vi.hoisted(() => ({ auth: {}, feed: {}, chapters: [] as unknown[] }));
const check = vi.hoisted(() => ({
  readSavedPage: vi.fn(),
  checkChapterEntries: vi.fn(),
  checkPageSave: vi.fn(),
}));
vi.mock('../lib/publish-check', async (original) => ({
  ...(await original<typeof import('../lib/publish-check')>()),
  ...check,
}));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => server.auth }));
vi.mock('../hooks/usePosts', () => ({ usePosts: () => server.feed }));
vi.mock('../hooks/useChapters', () => ({
  useChapters: () => ({ chapters: server.chapters, loading: false, refetch: vi.fn() }),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn(),
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
  },
}));

import App from '../App';

const profile: Profile = {
  id: 'user-1',
  username: 'jane',
  display_name: 'Jane',
  bio: null,
  avatar_url: null,
  birth_year: 2000,
  age_verified: true,
  tos_accepted: true,
  theme: null,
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

const post = {
  id: 'post-1',
  user_id: 'user-1',
  title: 'first entry',
  content: 'hi',
  author: 'Jane',
  mood: '🎧 vibing',
  is_private: false,
  created_at: '2026-04-17T00:00:00Z',
  updated_at: '2026-04-17T00:00:00Z',
} as Post;

function setAuth(overrides: Partial<ReturnType<typeof useAuth>> = {}) {
  server.auth = {
    user: { id: 'user-1', email: 'jane@example.com', user_metadata: {} },
    profile,
    profileError: null,
    loading: false,
    sessionUnreachable: false,
    retrySession: vi.fn(),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    verifyAge: vi.fn().mockResolvedValue({ error: null }),
    updateProfile: vi.fn().mockResolvedValue({ error: null }),
    refetchProfile: vi.fn().mockResolvedValue(undefined),
    passwordRecovery: false,
    clearPasswordRecovery: vi.fn(),
    sessionExpired: false,
    clearSessionExpired: vi.fn(),
    ...overrides,
  };
}

function setFeed(overrides: Partial<ReturnType<typeof usePosts>> = {}) {
  server.feed = {
    posts: [],
    loading: false,
    loadingMore: false,
    hasMore: false,
    error: null,
    loadMoreError: null,
    totalCount: null,
    createPost: vi.fn(),
    updatePost: vi.fn(),
    deletePost: vi.fn(),
    loadMore: vi.fn(),
    refetch: vi.fn(),
    applyOptimisticReaction: vi.fn(),
    fetchPost: vi.fn(),
    ...overrides,
  };
}

const press = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]!);

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
    window.scrollTo = vi.fn() as never;
    Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
    server.chapters = [];
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const Observer = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
    vi.stubGlobal('IntersectionObserver', Observer);
    vi.stubGlobal('ResizeObserver', Observer);
    setAuth();
    setFeed();
  });

  it.each(['Open settings', 'Edit profile', 'Create new entry'])(
    'opens "%s" when the feed failed to load',
    async (name) => {
      setFeed({ error: 'Network error. Please check your connection.' });
      render(<App />);
      expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();

      press(name);

      expect(await screen.findByRole('dialog', {}, { timeout: 5000 })).toBeInTheDocument();
    }
  );

  it('says why log out failed when the feed failed to load', async () => {
    setAuth({ signOut: vi.fn().mockResolvedValue({ error: 'x', offline: true }) });
    setFeed({ error: 'Network error. Please check your connection.' });
    render(<App />);

    press('Sign out of your account');

    expect(await screen.findByText(/ur offline, connect 2 log out/)).toBeInTheDocument();
  });

  it('shows a retry and log out, not the journal, when the profile cannot load', () => {
    // The editor used to open blank here and save the blanks over the profile.
    const refetchProfile = vi.fn().mockResolvedValue(undefined);
    setAuth({ profile: null, profileError: '~ couldnt load ur profile :( ~', refetchProfile });
    setFeed({ posts: [post] });
    render(<App />);

    expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    expect(screen.queryByText('first entry')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /log out/ })).toBeInTheDocument();
    press('~ try again ~');
    expect(refetchProfile).toHaveBeenCalledOnce();
  });

  it('offers a retry, not the intro or the sign-in form, when the server cannot be reached', async () => {
    const retrySession = vi.fn();
    setAuth({ user: null, profile: null, sessionUnreachable: true, retrySession });
    render(<App />);
    await act(async () => {}); // the intro flag is read asynchronously

    expect(screen.getByText(/cant connect rn/)).toBeInTheDocument();
    expect(screen.queryByText(/ur personal diary|sign in/)).not.toBeInTheDocument();
    press('~ try again ~');
    expect(retrySession).toHaveBeenCalledOnce();
  });

  it('keeps the saved mood filter through a reload, until no entry has that mood', () => {
    const savedMood = () =>
      (JSON.parse(localStorage.getItem('feed-preferences')!) as { moodFilter: string }).moodFilter;
    localStorage.setItem('feed-preferences', JSON.stringify({ moodFilter: post.mood }));

    // A launch: signed in but not yet asked for entries, loading, then one page of more.
    const { rerender } = render(<App />);
    setFeed({ loading: true, hasMore: true });
    rerender(<App />);
    setFeed({ posts: [{ ...post, mood: null }], hasMore: true });
    rerender(<App />);
    setFeed({ posts: [post] });
    rerender(<App />);
    expect(savedMood()).toBe(post.mood);

    setFeed({ posts: [{ ...post, mood: null }] });
    rerender(<App />);
    expect(savedMood()).toBe('');
  });

  describe('when a different account signs in', () => {
    const other = { ...profile, id: 'user-2', username: 'sam', display_name: 'Sam' };
    const user = (id: string) => ({ id, email: `${id}@example.com`, user_metadata: {} }) as never;

    /** Jane is reading a private entry when her session ends, and `next` signs in. */
    async function readThenSignIn(next: Profile) {
      // The feed only draws the entries that fit, and jsdom gives it no height.
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(800);
      setFeed({ posts: [{ ...post, is_private: true, content: 'my secret', chapter: 'Therapy' }] });
      server.chapters = [{ chapter: 'Therapy', post_count: 1 }];
      const { rerender } = render(<App />);
      fireEvent.click(screen.getAllByRole('button', { name: /chapter: Therapy/ })[0]!);
      fireEvent.click(screen.getByText('first entry'));
      expect(await screen.findByRole('dialog', {}, { timeout: 5000 })).toBeInTheDocument();

      setAuth({ user: null, profile: null });
      setFeed();
      rerender(<App />);
      setAuth({ user: user(next.id), profile: next });
      setFeed({ posts: [{ ...post, user_id: next.id, title: 'their own' }] });
      server.chapters = [];
      rerender(<App />);
      await act(async () => {});
    }

    afterEach(() => void vi.restoreAllMocks());

    it('shows them nothing the last one left open', async () => {
      await readThenSignIn(other);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText(/my secret|Therapy/)).not.toBeInTheDocument();
      expect(screen.getByText('their own')).toBeInTheDocument();
    });

    it('gives the same person their entry back', async () => {
      await readThenSignIn(profile);
      expect(await screen.findByText('my secret')).toBeInTheDocument();
    });
  });

  it('welcomes nobody past the age check until it is saved', async () => {
    const verifyAge = vi.fn().mockResolvedValue({ error: 'Network error.' });
    setAuth({ profile: { ...profile, age_verified: false }, verifyAge });
    render(<App />);
    fireEvent.change(await screen.findByLabelText(/birth year/), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('checkbox'));
    const buttons = screen.getAllByRole('button');
    const enter = buttons[buttons.length - 1]!;

    fireEvent.click(enter);
    expect(await screen.findByText('~ Network error. ~')).toBeInTheDocument();
    expect(screen.queryByText(/verified!/)).not.toBeInTheDocument();

    verifyAge.mockResolvedValue({ error: null });
    fireEvent.click(enter);
    expect(await screen.findByText(/verified!/)).toBeInTheDocument();
    expect(verifyAge).toHaveBeenLastCalledWith(2000, true);
  });

  describe('chapter privacy', () => {
    const updateProfile = vi.fn();
    const saved = () => updateProfile.mock.calls.map(([updates]) => updates as unknown);

    /** Signed in, looking at the chapter "Therapy", with this device's idea of the page. */
    function openChapter(loaded: Partial<Profile>) {
      updateProfile.mockReset().mockResolvedValue({ error: null });
      server.chapters = [{ chapter: 'Therapy', post_count: 1 }];
      setAuth({ profile: { ...profile, ...loaded }, updateProfile });
      setFeed({ posts: [{ ...post, chapter: 'Therapy' }] });
      render(<App />);
      fireEvent.click(screen.getAllByRole('button', { name: /chapter: Therapy/ })[0]!);
    }
    const nowSaved = (is_public: boolean, private_chapters: string[]) =>
      check.readSavedPage.mockResolvedValue({ page: { is_public, private_chapters }, error: null });

    it('publishes nothing once the dialog is cancelled, however the check ends', async () => {
      let finish!: (problem: string | null) => void;
      check.checkChapterEntries.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      nowSaved(true, ['Therapy']);
      openChapter({ is_public: true, private_chapters: ['Therapy'] });
      press('Make chapter public');
      press('~ yes, make it public ~');
      expect(screen.getByText('~ working... ~')).toBeInTheDocument();

      press('cancel');
      expect((check.checkChapterEntries.mock.lastCall![1] as AbortSignal).aborted).toBe(true);
      await act(async () => finish(null));
      expect(saved()).toEqual([]);
    });

    it('opens one chapter without un-hiding another hidden elsewhere since', async () => {
      check.checkChapterEntries.mockResolvedValue(null);
      nowSaved(true, ['therapy', 'Family']);
      openChapter({ is_public: true, private_chapters: ['Therapy'] });
      press('Make chapter public');
      press('~ yes, make it public ~');
      await vi.waitFor(() => expect(saved()).toEqual([{ private_chapters: ['Family'] }]));
    });

    it('asks first when the page was turned on elsewhere', async () => {
      nowSaved(true, ['Therapy']);
      openChapter({ is_public: false, private_chapters: ['Therapy'] });
      press('Make chapter public');
      expect(await screen.findByText('~ this goes public ~')).toBeInTheDocument();
      expect(saved()).toEqual([]);
    });
  });
});
