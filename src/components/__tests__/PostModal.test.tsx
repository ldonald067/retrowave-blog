import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PostModal from '../PostModal';
import type { Post } from '../../types/post';

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      whileHover: _wh,
      whileTap: _wt,
      drag: _d,
      dragConstraints: _dc,
      dragElastic: _de,
      dragSnapToOrigin: _ds,
      onDragEnd: _od,
      ...props
    }: React.PropsWithChildren<Record<string, unknown>>) => <div {...props}>{children}</div>,
    button: ({
      children,
      whileHover: _wh,
      whileTap: _wt,
      ...props
    }: React.PropsWithChildren<
      React.ButtonHTMLAttributes<HTMLButtonElement> & Record<string, unknown>
    >) => <button {...props}>{children}</button>,
    // Field errors (Input/Textarea) animate in on a motion.p.
    p: ({
      children,
      initial: _i,
      animate: _a,
      exit: _e,
      transition: _t,
      ...props
    }: React.PropsWithChildren<Record<string, unknown>>) => <p {...props}>{children}</p>,
  },
  AnimatePresence: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('../../hooks/useFocusTrap', () => ({
  useFocusTrap: vi.fn(),
}));

vi.mock('../../hooks/useYouTubeInfo', () => ({
  useYouTubeInfo: vi.fn(() => null),
}));

vi.mock('react-markdown', () => ({
  default: ({ children }: { children: string }) => <p>{children}</p>,
}));

vi.mock('rehype-sanitize', () => ({
  default: vi.fn(),
}));

const mockPost: Post = {
  id: '1',
  user_id: 'user-1',
  title: 'Test Post',
  content: 'Test content here',
  author: 'TestUser',
  chapter: 'test chapter',
  mood: '😊 happy',
  music: 'test song',
  is_private: false,
  has_media: false,
  created_at: '2026-03-15T00:00:00Z',
  updated_at: '2026-03-15T00:00:00Z',
  content_truncated: false,
  reactions: {},
  user_reactions: [],
};

beforeEach(() => {
  localStorage.clear();
});

describe('PostModal ⋮ Menu', () => {
  const defaultProps = {
    post: mockPost,
    onSave: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    mode: 'edit' as const,
    isOwner: true,
    onDelete: vi.fn(),
  };

  it('shows ⋮ button in edit mode', () => {
    render(<PostModal {...defaultProps} />);
    expect(screen.getByLabelText('More options')).toBeInTheDocument();
  });

  it('does not show ⋮ button in create mode', () => {
    // Delete is the menu's only item, so create mode has nothing to open.
    render(<PostModal {...defaultProps} mode="create" post={null} />);
    expect(screen.queryByLabelText('More options')).not.toBeInTheDocument();
  });

  it('puts the writing straight after the title, before the optional fields', () => {
    render(<PostModal {...defaultProps} mode="create" post={null} />);
    const fields = [...document.querySelectorAll('form input, form textarea, form select')];
    const placeholders = fields.map((field) => field.getAttribute('placeholder'));
    expect(placeholders.slice(0, 3)).toEqual([
      "what's on ur mind 2day?",
      'dear diary... 2day i...',
      'name a chapter for this entry...',
    ]);
  });

  it('does not show ⋮ button when the viewer is not the owner', () => {
    render(<PostModal {...defaultProps} isOwner={false} />);
    expect(screen.queryByLabelText('More options')).not.toBeInTheDocument();
  });

  it('does not show ⋮ button in view mode', () => {
    render(<PostModal {...defaultProps} mode="view" />);
    expect(screen.queryByLabelText('More options')).not.toBeInTheDocument();
  });

  it('opens dropdown menu when ⋮ is clicked', () => {
    render(<PostModal {...defaultProps} />);
    fireEvent.click(screen.getByLabelText('More options'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('does not duplicate the privacy control in the dropdown', () => {
    // Privacy lives in one place — the toggle in the editor body. The menu
    // used to carry a second control for the same state, visible at the same
    // time as the toggle it duplicated.
    render(<PostModal {...defaultProps} />);
    fireEvent.click(screen.getByLabelText('More options'));
    expect(
      screen.queryByRole('menuitem', { name: /make (private|public)/ })
    ).not.toBeInTheDocument();
  });

  it('shows entry privacy in the editor body', () => {
    render(<PostModal {...defaultProps} mode="create" post={null} />);

    expect(screen.getByText(/entry privacy/i)).toBeInTheDocument();
    expect(screen.getByText('only u can see this entry')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^public$/i }));

    expect(screen.getByText('can show up on ur public page')).toBeInTheDocument();
  });

  it('states privacy exactly once in the editor', () => {
    // Guards the redundancy this pass removed: heading, badge, toggle pair and
    // a footer chip all asserted the same state on one screen.
    render(<PostModal {...defaultProps} mode="create" post={null} />);
    // The toggle's own "private" button, and nothing else, apart from the
    // heading and the save button which name the action rather than repeat it.
    expect(screen.getAllByText(/^private$/i)).toHaveLength(1);
  });

  it('saves an entry with no title under its date, and the same one on a retry', async () => {
    // usePosts matches a retry to an entry that may already have landed by title
    // and text, so a second try after midnight must not send a new title.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 11, 28, 23, 59));
      const onSave = vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(undefined);
      render(<PostModal {...defaultProps} mode="create" post={null} onSave={onSave} />);
      const save = () =>
        fireEvent.click(screen.getByRole('button', { name: /save private entry/i }));

      fireEvent.change(screen.getByLabelText(/entry title/i), { target: { value: '   ' } });
      fireEvent.change(screen.getByLabelText(/ur thoughts/i), { target: { value: 'body only' } });
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

      vi.setSystemTime(new Date(2026, 11, 29, 0, 1));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /save private entry/i })).toBeEnabled()
      );
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));

      for (const [entry] of onSave.mock.calls) {
        expect(entry).toMatchObject({ title: 'Monday, December 28', content: 'body only' });
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives an entry edited to a blank title its own date, not the date of the edit', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const post = { ...mockPost, created_at: new Date(2026, 5, 3, 12).toISOString() };
    render(<PostModal {...defaultProps} mode="edit" post={post} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/entry title/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save|update/i }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Wednesday, June 3' }))
    );
  });

  it('flags an empty or whitespace-only body', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...defaultProps} mode="create" post={null} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/entry title/i), { target: { value: 'title' } });
    fireEvent.change(screen.getByLabelText(/ur thoughts/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /save private entry/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/ur thoughts/i)).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('write something first');
  });

  it('saves new entries as private by default', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...defaultProps} mode="create" post={null} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/entry title/i), {
      target: { value: 'Private draft' },
    });
    fireEvent.change(screen.getByLabelText(/ur thoughts/i), {
      target: { value: 'This one starts private.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save private entry/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Private draft',
          content: 'This one starts private.',
          is_private: true,
        })
      );
    });
  });

  it('shows delete option in edit mode for owner', () => {
    render(<PostModal {...defaultProps} />);
    fireEvent.click(screen.getByLabelText('More options'));
    expect(screen.getByRole('menuitem', { name: /delete entry/ })).toBeInTheDocument();
  });

  it('toggles privacy from the editor body', () => {
    render(<PostModal {...defaultProps} />);
    // mockPost is public, so the public side starts pressed.
    expect(screen.getByRole('button', { name: /^public$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: /^private$/i }));

    expect(screen.getByRole('button', { name: /^private$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /^public$/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('describes the consequence of the selected privacy side', () => {
    render(<PostModal {...defaultProps} />);
    expect(screen.getByText('can show up on ur public page')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^private$/i }));

    expect(screen.getByText('only u can see this entry')).toBeInTheDocument();
    expect(screen.queryByText('can show up on ur public page')).not.toBeInTheDocument();
  });

  it('labels the privacy toggle as a group', () => {
    render(<PostModal {...defaultProps} />);
    expect(screen.getByRole('group', { name: /entry privacy/i })).toBeInTheDocument();
  });

  it('calls onDelete when delete is clicked', () => {
    const onDelete = vi.fn();
    render(<PostModal {...defaultProps} onDelete={onDelete} />);
    fireEvent.click(screen.getByLabelText('More options'));
    fireEvent.click(screen.getByRole('menuitem', { name: /delete entry/ }));
    expect(onDelete).toHaveBeenCalledWith(mockPost);
  });

  it('has correct aria attributes on ⋮ button', () => {
    render(<PostModal {...defaultProps} />);
    const btn = screen.getByLabelText('More options');
    expect(btn).toHaveAttribute('aria-haspopup', 'true');
    expect(btn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('PostModal Footer', () => {
  const defaultProps = {
    post: mockPost,
    onSave: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    mode: 'edit' as const,
    isOwner: true,
  };

  it('shows cancel and save buttons in edit mode', () => {
    render(<PostModal {...defaultProps} />);
    expect(screen.getByText('cancel')).toBeInTheDocument();
    expect(screen.getByText('~ save changes ~')).toBeInTheDocument();
  });

  it('reflects a private post on the toggle, without a second footer badge', () => {
    render(<PostModal {...defaultProps} post={{ ...mockPost, is_private: true }} />);
    expect(screen.getByRole('button', { name: /^private$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    // The footer used to carry a read-only 🔒 private chip repeating this.
    expect(screen.getAllByText(/^private$/i)).toHaveLength(1);
  });

  it('does not show footer in view mode', () => {
    render(<PostModal {...defaultProps} mode="view" />);
    expect(screen.queryByText('cancel')).not.toBeInTheDocument();
    expect(screen.queryByText('~ save changes ~')).not.toBeInTheDocument();
  });

  it('lets owners switch from read mode into edit mode explicitly', () => {
    const onEdit = vi.fn();
    render(<PostModal {...defaultProps} mode="view" onEdit={onEdit} />);

    fireEvent.click(screen.getByRole('button', { name: /edit entry/i }));

    expect(onEdit).toHaveBeenCalledWith(mockPost);
  });

  it('uses publish/save labels that match the entry privacy in create mode', () => {
    render(<PostModal {...defaultProps} mode="create" post={null} />);

    expect(screen.getByText('~ save private entry ~')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^public$/i }));

    expect(screen.getByText('~ publish entry ~')).toBeInTheDocument();
  });
});

describe('PostModal Draft Storage', () => {
  const createModeProps = {
    post: null,
    onSave: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    mode: 'create' as const,
  };

  it('restores drafts for the matching user only', () => {
    localStorage.setItem(
      'post-draft:user-1',
      JSON.stringify({ title: 'User One Draft', content: 'Private draft body' })
    );

    render(<PostModal {...createModeProps} draftUserId="user-1" />);

    expect(screen.getByLabelText(/entry title/i)).toHaveValue('User One Draft');
    expect(screen.getByLabelText(/ur thoughts/i)).toHaveValue('Private draft body');
  });

  it('does not restore another user’s draft', () => {
    localStorage.setItem(
      'post-draft:user-1',
      JSON.stringify({ title: 'User One Draft', content: 'Private draft body' })
    );

    render(<PostModal {...createModeProps} draftUserId="user-2" />);

    expect(screen.getByLabelText(/entry title/i)).toHaveValue('');
    expect(screen.getByLabelText(/ur thoughts/i)).toHaveValue('');
  });

  // "yes, discard" used to close the window and leave the words on the device.
  const typeThenClose = (onClose: () => void) => {
    render(<PostModal {...createModeProps} onClose={onClose} draftUserId="user-1" />);
    fireEvent.change(screen.getByLabelText(/ur thoughts/i), { target: { value: 'dear diary' } });
    // Straight away, inside the autosave's half second.
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(onClose).not.toHaveBeenCalled();
  };

  it('deletes the draft for good, and no late autosave brings it back', () => {
    vi.useFakeTimers();
    try {
      const onClose = vi.fn();
      typeThenClose(onClose);
      fireEvent.click(screen.getByRole('button', { name: /delete draft/i }));

      expect(onClose).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(2000);
      expect(localStorage.getItem('post-draft:user-1')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the draft, down to the last words typed', () => {
    const onClose = vi.fn();
    typeThenClose(onClose);
    fireEvent.click(screen.getByRole('button', { name: /keep it 4 later/i }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(localStorage.getItem('post-draft:user-1')).toContain('dear diary');
  });

  const stored = () => localStorage.getItem('post-draft:user-1');

  it('leaves a kept draft alone when an older entry is edited', async () => {
    localStorage.setItem('post-draft:user-1', JSON.stringify({ content: 'half a thought' }));
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <PostModal
        {...createModeProps}
        mode="edit"
        post={mockPost}
        onSave={onSave}
        draftUserId="user-1"
      />
    );
    fireEvent.change(screen.getByLabelText(/entry title/i), { target: { value: 'typo fixed' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()
    );
    expect(stored()).toContain('half a thought');
  });

  it('does not bring back a draft that was cleared out just before closing', () => {
    localStorage.setItem('post-draft:user-1', JSON.stringify({ content: 'never mind' }));
    const onClose = vi.fn();
    render(<PostModal {...createModeProps} onClose={onClose} draftUserId="user-1" />);
    fireEvent.change(screen.getByLabelText(/ur thoughts/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(stored()).toBeNull();
  });

  it('asks about a draft that is only a song, and keeps that it was public', () => {
    const { unmount } = render(<PostModal {...createModeProps} draftUserId="user-1" />);
    fireEvent.change(screen.getByLabelText(/currently listening/i), { target: { value: 'halo' } });
    fireEvent.click(screen.getByRole('button', { name: /^public$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    fireEvent.click(screen.getByRole('button', { name: /keep it 4 later/i }));
    unmount();

    render(<PostModal {...createModeProps} draftUserId="user-1" />);
    expect(screen.getByLabelText(/currently listening/i)).toHaveValue('halo');
    expect(screen.getByRole('button', { name: /^public$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('sends an untitled entry under the same date from a composer opened again', async () => {
    // Closed, only the same title and text count as the entry that may have landed
    // (usePosts), so a new date after midnight posted it twice.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 11, 28, 23, 58));
      const onSave = vi.fn().mockRejectedValueOnce(new Error('no answer'));
      const open = () =>
        render(<PostModal {...createModeProps} onSave={onSave} draftUserId="user-1" />);
      const save = () =>
        fireEvent.click(screen.getByRole('button', { name: /save private entry/i }));

      const first = open();
      fireEvent.change(screen.getByLabelText(/ur thoughts/i), { target: { value: 'body only' } });
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByRole('button', { name: /^cancel$/i })).toBeEnabled());
      await waitFor(() => {
        fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
        fireEvent.click(screen.getByRole('button', { name: /keep it 4 later/i }));
      });
      first.unmount();

      vi.setSystemTime(new Date(2026, 11, 29, 0, 5));
      open();
      expect(screen.getByLabelText(/entry title/i)).toHaveValue('');
      fireEvent.click(screen.getByRole('button', { name: /preview/i }));
      expect(screen.getByText('Monday, December 28')).toBeInTheDocument();
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
      expect(onSave.mock.calls[1]![0]).toMatchObject({ title: 'Monday, December 28' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not offer to keep a draft the device will not store', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      typeThenClose(vi.fn());
      expect(screen.queryByRole('button', { name: /keep it 4 later/i })).toBeNull();
      expect(screen.getByRole('button', { name: /yes, discard/i })).toBeInTheDocument();
    } finally {
      setItem.mockRestore();
    }
  });
});

describe('PostModal chapter-rename confirmation', () => {
  // mockPost sits in "test chapter" and is public at the post level, so the
  // chapter rule is the only thing keeping it off the public page.
  const renameProps = {
    post: mockPost,
    onClose: vi.fn(),
    mode: 'edit' as const,
    isOwner: true,
    privateChapters: ['test chapter'],
    profileIsPublic: true,
  };

  const renameChapterTo = (value: string) =>
    fireEvent.change(screen.getByLabelText(/chapter/i), { target: { value } });

  const save = () => fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

  it('does not write the rename until it is confirmed', async () => {
    // The whole point: once updatePost lands the entry is already public, so
    // the dialog has to sit in front of onSave, not after it.
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('test chapter 2026');
    save();

    expect(await screen.findByText(/this goes public/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('writes the rename once confirmed', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('test chapter 2026');
    save();
    fireEvent.click(await screen.findByRole('button', { name: /yes, publish it/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ chapter: 'test chapter 2026', is_private: false })
      );
    });
  });

  it('leaves the entry alone when the rename is cancelled', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('test chapter 2026');
    save();
    fireEvent.click(await screen.findByRole('button', { name: /go back/i }));

    await waitFor(() => {
      expect(screen.queryByText(/this goes public/i)).not.toBeInTheDocument();
    });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('asks when the chapter is cleared, which publishes just as surely', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('');
    save();

    expect(await screen.findByText(/this goes public/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not ask when the entry is saved private', async () => {
    // is_private outranks the chapter rule, so the rename publishes nothing.
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('test chapter 2026');
    fireEvent.click(screen.getByRole('button', { name: /^private$/i }));
    save();

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.queryByText(/this goes public/i)).not.toBeInTheDocument();
  });

  it('does not ask on a case variant, which the server still hides', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    renameChapterTo('TEST CHAPTER');
    save();

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.queryByText(/this goes public/i)).not.toBeInTheDocument();
  });

  it('does not ask when the journal has no public page', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} profileIsPublic={false} onSave={onSave} />);

    renameChapterTo('test chapter 2026');
    save();

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.queryByText(/this goes public/i)).not.toBeInTheDocument();
  });

  it('does not ask for an edit that leaves the chapter alone', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PostModal {...renameProps} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/entry title/i), { target: { value: 'New title' } });
    save();

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.queryByText(/this goes public/i)).not.toBeInTheDocument();
  });
});

describe('PostModal entry view privacy badge', () => {
  // mockPost: chapter "test chapter", is_private false.
  const viewProps = {
    post: mockPost,
    onSave: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    mode: 'view' as const,
    isOwner: true,
  };

  it('does not call an entry public when its chapter hides it', () => {
    render(<PostModal {...viewProps} privateChapters={['Test Chapter']} />);
    expect(screen.getByText('hidden by chapter')).toBeInTheDocument();
    expect(screen.queryByText(/^public$/)).not.toBeInTheDocument();
  });

  it('calls an entry public when nothing hides it', () => {
    render(<PostModal {...viewProps} privateChapters={['something else']} />);
    expect(screen.getByText(/^public$/)).toBeInTheDocument();
  });

  it('calls a private entry private even inside a private chapter', () => {
    render(
      <PostModal
        {...viewProps}
        post={{ ...mockPost, is_private: true }}
        privateChapters={['test chapter']}
      />
    );
    expect(screen.getByText(/^private$/)).toBeInTheDocument();
    expect(screen.queryByText('hidden by chapter')).not.toBeInTheDocument();
  });
});
