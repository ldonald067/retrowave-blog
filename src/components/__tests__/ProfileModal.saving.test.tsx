import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import type { Profile } from '../../types/profile';

// Turning the page on checks every entry first, which can take a minute. The
// editor used to be locked for all of it, with nothing to say why.

vi.mock('framer-motion', async () => {
  const React = await import('react');
  const strip = ({
    whileTap: _whileTap,
    whileHover: _whileHover,
    initial: _initial,
    animate: _animate,
    exit: _exit,
    transition: _transition,
    drag: _drag,
    dragConstraints: _dragConstraints,
    dragElastic: _dragElastic,
    dragSnapToOrigin: _dragSnapToOrigin,
    onDragEnd: _onDragEnd,
    ...rest
  }: Record<string, unknown>) => rest;
  // One component per tag (see ProfileSetup.test.tsx for why).
  const cache = new Map<string, React.ForwardRefExoticComponent<Record<string, unknown>>>();
  const component = (tag: string) => {
    if (!cache.has(tag)) {
      cache.set(
        tag,
        React.forwardRef(
          ({ children, ...props }: { children?: React.ReactNode } & Record<string, unknown>, ref) =>
            React.createElement(tag, { ...strip(props), ref }, children)
        ) as React.ForwardRefExoticComponent<Record<string, unknown>>
      );
    }
    return cache.get(tag)!;
  };
  return {
    motion: new Proxy({}, { get: (_t, tag: string) => component(tag) }),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
  };
});

vi.mock('../../hooks/useBlocks', () => {
  // The same functions on every render, or the effect that loads the list never settles.
  const blocks = {
    toggleBlock: vi.fn(),
    fetchBlockedUsers: () => Promise.resolve({ data: [], error: null }),
  };
  return { useBlocks: () => blocks };
});
vi.mock('../../lib/celebrations', () => ({ sparkleBurst: vi.fn(), emojiRain: vi.fn() }));
vi.mock('../../lib/username', () => ({ isUsernameAvailable: vi.fn().mockResolvedValue(true) }));
vi.mock('../../lib/themes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/themes')>()),
  applyTheme: vi.fn(),
}));

import ProfileModal, { type ProfileSaveOptions } from '../ProfileModal';
import { applyTheme } from '../../lib/themes';

const profile: Profile = {
  id: 'user-1',
  username: 'glitterkid',
  display_name: 'Glitter',
  bio: null,
  avatar_url: null,
  birth_year: 2000,
  age_verified: true,
  tos_accepted: true,
  theme: 'cottage-core',
  current_mood: null,
  current_music: null,
  status_message: null,
  is_admin: false,
  is_public: false,
  private_chapters: [],
  username_changed_at: null,
  created_at: '2026-08-01T00:00:00Z',
  updated_at: '2026-09-26T00:00:00Z',
};

describe('closing the profile editor during a save', () => {
  let options: ProfileSaveOptions;
  let finish: (result: { error: string | null }) => void;
  const onClose = vi.fn();
  const onError = vi.fn();
  const onSuccess = vi.fn();
  const editor = (loaded: Profile) => (
    <ProfileModal
      profile={loaded}
      userId="user-1"
      onSave={(_, given) => {
        options = given!;
        return new Promise((resolve) => (finish = resolve));
      }}
      onClose={onClose}
      onSuccess={onSuccess}
      onError={onError}
    />
  );
  beforeEach(() => vi.clearAllMocks());
  const save = () => act(async () => void fireEvent.click(screen.getByText('~ save changes ~')));
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }));

  it('calls the checks off, and says that nothing was saved', async () => {
    render(editor(profile));
    await save();
    expect(screen.getByText('checking...')).toBeInTheDocument();

    close();
    expect(options.cancel!.aborted).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith('~ stopped, so nothing was saved ~');
    expect(applyTheme).toHaveBeenLastCalledWith('cottage-core');

    await act(async () => finish({ error: null }));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('waits for the write, and shows that it cannot be closed', async () => {
    render(editor(profile));
    await save();
    act(() => options.onWrite!());
    expect(screen.getByText('saving...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'cancel' })).toBeDisabled();

    await act(async () => finish({ error: null }));
    expect(options.cancel!.aborted).toBe(false);
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it('calls the checks off when the editor goes away by itself', async () => {
    const { unmount } = render(editor(profile));
    await save();
    unmount(); // a switch to another account
    expect(options.cancel!.aborted).toBe(true);
  });

  it('keeps what is being typed when the profile is read again', () => {
    const { rerender } = render(editor(profile));
    const name = screen.getByDisplayValue('Glitter');
    fireEvent.change(name, { target: { value: 'typing...' } });
    rerender(editor({ ...profile, display_name: 'saved', bio: 'from the laptop' }));
    expect(name).toHaveValue('typing...');
    expect(screen.getByDisplayValue('from the laptop')).toBeInTheDocument();
  });
});
