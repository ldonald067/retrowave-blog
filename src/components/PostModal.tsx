import { useState, useEffect, useCallback, useId, useRef, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import MarkdownContent from './ui/MarkdownContent';
import {
  Input,
  ModalFooter,
  ModalFrame,
  ModalHeader,
  ModalOverlay,
  Textarea,
  Select,
  YouTubeCard,
  Pepicon,
} from './ui';
import ConfirmDialog from './ConfirmDialog';
import EntryLinkForm, { LINK_ADDRESS_ID } from './EntryLinkForm';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useYouTubeInfo } from '../hooks/useYouTubeInfo';
import type { Chapter } from '../hooks/useChapters';
import type { Post, CreatePostInput } from '../types/post';
import { MOOD_SELECT_OPTIONS, SWIPE_DISMISS_THRESHOLD } from '../lib/constants';
import { formatDate } from '../utils/formatDate';
import { quickContentCheck } from '../lib/moderation';
import { draftKey, LEGACY_DRAFT_KEY } from '../lib/drafts';
import {
  aimLink,
  followEdit,
  insertLink,
  isLinkWaiting,
  linkAddress,
  newLink,
  type EntryLink,
  type Spot,
} from '../lib/entry-link';
import { POST_LIMITS } from '../lib/validation';
import { chapterChangeRepublishes, entryVisibility } from '../utils/chapterPrivacy';

interface PostModalProps {
  post?: Post | null;
  onSave: (postData: CreatePostInput) => Promise<void>;
  onClose: () => void;
  mode?: 'create' | 'edit' | 'view';
  /** Current user id for account-scoped draft storage. */
  draftUserId?: string | null;
  /** Fetches a post with full content for view/edit modes. */
  fetchFullPost?: (id: string) => Promise<Post | null>;
  /** Existing chapters for autocomplete — passed from App to avoid duplicate RPC calls. */
  chapters?: Chapter[];
  /** Owner-only: delete the current post. */
  onDelete?: (post: Post) => void;
  /** Owner-only: switch the read modal into edit mode. */
  onEdit?: (post: Post) => void;
  /** Whether the current user owns this post. */
  isOwner?: boolean;
  /** Owner's private chapter names — used to warn before a rename republishes. */
  privateChapters?: readonly string[];
  /** Whether the owner's journal has a public page at all. */
  profileIsPublic?: boolean;
}

export default function PostModal({
  post,
  onSave,
  onClose,
  mode = 'create',
  draftUserId,
  fetchFullPost,
  chapters = [],
  onDelete,
  onEdit,
  isOwner,
  privateChapters = [],
  profileIsPublic = false,
}: PostModalProps) {
  const draftStorageKey = draftUserId ? draftKey(draftUserId) : null;
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [author, setAuthor] = useState('');
  const [chapter, setChapter] = useState('');
  const [showChapterPicker, setShowChapterPicker] = useState(false);
  const [chapterHighlight, setChapterHighlight] = useState(-1);
  const [mood, setMood] = useState('');
  const [music, setMusic] = useState('');
  const existingChapters = chapters;
  const [isPrivate, setIsPrivate] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  // Required-field errors, shown under the field. Checked here because the
  // footer button submits outside the <form>, so the browser's own required
  // check never runs, and the save path's validation message never reached
  // the person (it became "couldnt post that").
  const [fieldErrors, setFieldErrors] = useState<{ content?: string }>({});
  // The link being added ("link a post"), or null while its form is closed.
  const [link, setLink] = useState<EntryLink | null>(null);
  // Where the cursor was when the writing box was left; null before it is touched.
  const cursorRef = useRef<Spot | null>(null);
  const titleInputId = useId();
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftSaveState, setDraftSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<Date | null>(null);
  // Full content is fetched only when the list row is truncated.
  const [fullContent, setFullContent] = useState<string | undefined>(undefined);
  const [loadingFullContent, setLoadingFullContent] = useState(false);
  const [fullContentError, setFullContentError] = useState(false);
  const [fullContentReloadKey, setFullContentReloadKey] = useState(0);
  // What closing asks: keep or delete a new entry's draft, or lose an edit.
  const [closePrompt, setClosePrompt] = useState<'draft' | 'unsaved' | null>(null);
  const [showRepublishConfirm, setShowRepublishConfirm] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftRestoredTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hadDraftRef = useRef(false);
  // The date a blank title took when a save was first tried. A failed post is
  // matched by title and text when it is sent again (usePosts), and midnight would
  // change it, so it is kept, in the draft too: only a composer opened again is
  // matched by its title.
  const [triedDateTitle, setTriedDateTitle] = useState<string | null>(null);
  const hasDraftData = Boolean(title || content || author || chapter || mood || music);

  const isDirty = useCallback(() => {
    if (loadingFullContent || mode === 'view') return false;
    const baseContent = fullContent ?? post?.content ?? '';
    return mode === 'create'
      ? hasDraftData
      : !!post &&
          (title !== (post.title || '') ||
            content !== baseContent ||
            author !== (post.author || '') ||
            chapter !== (post.chapter || '') ||
            mood !== (post.mood || '') ||
            music !== (post.music || '') ||
            isPrivate !== (post.is_private ?? false));
  }, [
    loadingFullContent,
    mode,
    title,
    content,
    author,
    chapter,
    mood,
    music,
    isPrivate,
    post,
    fullContent,
    hasDraftData,
  ]);

  const storeDraft = useCallback((): boolean => {
    if (!draftStorageKey) return false;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          title,
          content,
          author,
          chapter,
          mood,
          music,
          isPrivate,
          dateTitle: triedDateTitle,
        })
      );
      hadDraftRef.current = true;
      setLastDraftSavedAt(new Date());
      setDraftSaveState('saved');
      return true;
    } catch {
      setDraftSaveState('idle');
      return false;
    }
  }, [draftStorageKey, title, content, author, chapter, mood, music, isPrivate, triedDateTitle]);

  const deleteDraft = useCallback(() => {
    // An autosave still waiting would write the draft straight back.
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    try {
      if (draftStorageKey) localStorage.removeItem(draftStorageKey);
      localStorage.removeItem(LEGACY_DRAFT_KEY);
      hadDraftRef.current = false;
    } catch {
      // Private browsing — ignore
    }
  }, [draftStorageKey]);

  // A link typed in the form but not added yet would be lost without a word, so
  // saving and closing both go back to it. "never mind" is the way out.
  const linkWaiting = isLinkWaiting(link);
  const backToLink = (error: string) => {
    setLink((l) => l && { ...l, error });
    setShowPreview(false);
    document.getElementById(LINK_ADDRESS_ID)?.focus();
  };

  // Check for unsaved changes before closing. A new entry is stored first, so the
  // question can offer to keep it, and the last half second of typing is in it.
  // Where the device will not store it, the only choice is to discard.
  const handleClose = useCallback(() => {
    if (saving) return;
    if (linkWaiting) return backToLink('add this link b4 u go, or tap never mind');
    if (isDirty()) {
      setClosePrompt(mode === 'create' && storeDraft() ? 'draft' : 'unsaved');
      return;
    }
    // Everything was cleared out: the autosave that would drop the stored draft
    // may still be waiting, and closing cancels it.
    if (mode === 'create' && !hasDraftData) deleteDraft();
    onClose();
  }, [saving, linkWaiting, isDirty, onClose, mode, storeDraft, hasDraftData, deleteDraft]);

  /** Where the cursor is in the writing box, or was when it was left. */
  const cursor = (): Spot | null => {
    const box = document.activeElement;
    return box instanceof HTMLTextAreaElement
      ? [box.selectionStart, box.selectionEnd]
      : cursorRef.current;
  };

  // Back to the writing, in the same moment as the tap, so a phone keeps its keyboard.
  const closeLink = (text: string, [start, end]: Spot) => {
    flushSync(() => {
      setContent(text);
      setLink(null);
    });
    const box = document.getElementById('post-content') as HTMLTextAreaElement | null;
    box?.focus();
    box?.setSelectionRange(start, end);
  };

  const cancelLink = () => closeLink(content, cursor() ?? [content.length, content.length]);

  const addLink = () => {
    if (!link) return;
    const next = insertLink(content, link);
    const check = quickContentCheck(`${link.words} ${linkAddress(link.address) ?? ''}`);
    const error = !next
      ? "that doesn't look like a link. copy it from the post + paste it here"
      : !check.allowed
        ? check.reason
        : next.text.length > POST_LIMITS.content.max
          ? 'this entry is 2 full 4 a link'
          : undefined;
    if (!next || error) {
      setLink({ ...link, error });
      document.getElementById(LINK_ADDRESS_ID)?.focus();
      return;
    }
    if (fieldErrors.content) setFieldErrors((f) => ({ ...f, content: undefined }));
    closeLink(next.text, [next.cursor, next.cursor]);
  };

  // Escape leaves the link form first, and the entry after that. The preview hides
  // the form, and there Escape would have thrown the link away unseen.
  useFocusTrap(dialogRef, true, link && !showPreview ? cancelLink : handleClose);

  useEffect(() => {
    if (mode === 'view') return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirty() && !linkWaiting) return;
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, linkWaiting, mode]);

  // Restore draft on mount (create mode only)
  useEffect(() => {
    if (mode === 'create' && draftStorageKey) {
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (raw) {
          const draft = JSON.parse(raw) as Partial<
            Record<
              'title' | 'content' | 'author' | 'chapter' | 'mood' | 'music' | 'dateTitle',
              string
            >
          > & { isPrivate?: boolean };
          if (draft.title) setTitle(draft.title);
          if (draft.content) setContent(draft.content);
          if (draft.author) setAuthor(draft.author);
          if (draft.chapter) setChapter(draft.chapter);
          if (draft.mood) setMood(draft.mood);
          if (draft.music) setMusic(draft.music);
          if (draft.isPrivate === false) setIsPrivate(false);
          if (draft.dateTitle) setTriedDateTitle(draft.dateTitle);
          setDraftRestored(true);
          hadDraftRef.current = true;
          setDraftSaveState('saved');
          setLastDraftSavedAt(new Date());
          // Auto-dismiss the restored banner after 3s (cleaned up on unmount)
          draftRestoredTimerRef.current = setTimeout(() => setDraftRestored(false), 3000);
        }
      } catch {
        // Ignore malformed draft
      }
    }
    return () => {
      if (draftRestoredTimerRef.current) clearTimeout(draftRestoredTimerRef.current);
    };
  }, [draftStorageKey, mode]);

  useEffect(() => {
    if (post) {
      setTitle(post.title || '');
      // Wait for full content before editing a truncated entry.
      if (mode === 'edit' && post.content_truncated) {
        setContent('');
      } else {
        setContent(post.content || '');
      }
      setAuthor(post.author || '');
      setChapter(post.chapter || '');
      setIsPrivate(post.is_private ?? false);
      setMood(post.mood || '');
      setMusic(post.music || '');
    }
  }, [post, mode]);

  // Fetch full content for view/edit modes when content is truncated.
  useEffect(() => {
    let cancelled = false;
    setFullContent(undefined);
    setFullContentError(false);
    if (mode !== 'create' && post?.content_truncated && fetchFullPost) {
      setLoadingFullContent(true);
      void fetchFullPost(post.id)
        .then((fullPost) => {
          if (cancelled) return;
          if (fullPost) {
            setFullContent(fullPost.content);
            // In edit mode, populate the textarea once full content arrives
            if (mode === 'edit') {
              setContent(fullPost.content || '');
            }
          } else if (mode === 'edit') {
            // Fetch failed in EDIT mode. We must NOT fall back to the
            // truncated feed snapshot — saving it would silently overwrite the
            // real (longer) entry with its preview. Flag an error that blocks
            // saving and offers a retry instead.
            setFullContentError(true);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingFullContent(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [mode, post?.id, post?.content_truncated, fetchFullPost, fullContentReloadKey]);

  // Auto-save draft (create mode only) — debounced 500ms
  useEffect(() => {
    if (mode !== 'create' || !draftStorageKey) return;
    if (!hasDraftData && !hadDraftRef.current) return;
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    setDraftSaveState('saving');
    draftTimerRef.current = setTimeout(() => {
      if (hasDraftData) {
        storeDraft();
      } else {
        try {
          localStorage.removeItem(draftStorageKey);
          hadDraftRef.current = false;
          setLastDraftSavedAt(new Date());
          setDraftSaveState('saved');
        } catch {
          setDraftSaveState('idle');
        }
      }
    }, 500);
    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, [hasDraftData, mode, draftStorageKey, storeDraft]);

  // A rename out of a private chapter publishes the entry the moment it saves.
  // Computed from the SAVED chapter, not the draft, so it stays true while the
  // confirmation is open and the user is looking at what they typed.
  const republishesEntry =
    mode === 'edit' &&
    !!post &&
    chapterChangeRepublishes({
      privateChapters,
      previousChapter: post.chapter,
      nextChapter: chapter.trim() || null,
      nextIsPrivate: isPrivate,
      profileIsPublic,
    });

  // Every entry needs a title in the database and in the feed, so a blank one
  // takes the entry's own date.
  const dateTitle = () =>
    triedDateTitle ?? formatDate(post?.created_at ?? new Date(), 'EEEE, MMMM d');

  const performSave = async () => {
    setModerationError(null);
    setSaving(true);

    // Run content moderation check. Include every user-authored field that can
    // appear publicly (author name, music, chapter) — not just title/content.
    const moderationResult = quickContentCheck(
      [title, content, chapter, author, music].filter(Boolean).join(' ')
    );
    if (!moderationResult.allowed) {
      setModerationError(moderationResult.reason || 'Content violates community guidelines');
      setSaving(false);
      return;
    }

    const savedTitle = title.trim() ? title : dateTitle();
    if (!title.trim()) setTriedDateTitle(savedTitle);

    const postData: CreatePostInput = {
      title: savedTitle,
      content,
      author: author || 'Anonymous',
      chapter: chapter.trim() || null,
      mood,
      music,
      is_private: isPrivate,
    };

    try {
      await onSave(postData);
      // An edit must not take the new entry someone kept for later with it.
      if (mode === 'create') deleteDraft();
      setDraftSaveState('idle');
      setLastDraftSavedAt(null);
    } catch {
      // Error already shown by App.tsx (toast). Keep modal open so user can
      // revise. Draft is preserved since we only clear it on success above.
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    // Never save while the full entry hasn't loaded — the textarea may hold
    // only the truncated preview, and saving it would clobber the real entry.
    if (fullContentError || loadingFullContent) return;
    if (linkWaiting) return backToLink('add this link b4 u save, or tap never mind');
    if (!content.trim()) {
      setFieldErrors({ content: 'write something first' });
      // Focus scrolls the field into view — on a phone the button sits at the
      // bottom of a scrolled form.
      if (showPreview) {
        setShowPreview(false);
      } else {
        document.getElementById('post-content')?.focus();
      }
      return;
    }
    // Confirm before the write, not after: once updatePost lands the entry is
    // already on the public page, and there is no undo for having been seen.
    if (republishesEntry) {
      setShowRepublishConfirm(true);
      return;
    }
    void performSave();
  };

  const isViewMode = mode === 'view';
  const visibility = entryVisibility(post?.is_private, post?.chapter, privateChapters);
  const privacyLabelId = useId();
  // The ⋮ menu holds exactly one item — delete — so it has nothing to open
  // when that item is unavailable. Gate the button on the item, not the mode,
  // or create mode shows an affordance that opens an empty box.
  const canDelete = mode === 'edit' && isOwner && !!onDelete && !!post;
  const privacyDetail = isPrivate ? 'only u can see this entry' : 'can show up on ur public page';
  const draftStatusText =
    draftSaveState === 'saving'
      ? 'saving local draft...'
      : draftSaveState === 'saved'
        ? lastDraftSavedAt
          ? `saved on this device at ${lastDraftSavedAt.toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            })}`
          : 'saved on this device'
        : 'draft autosaves privately on this device';
  const submitButtonText =
    mode === 'edit'
      ? saving
        ? 'saving changes...'
        : '~ save changes ~'
      : loadingFullContent
        ? 'loading...'
        : saving
          ? isPrivate
            ? 'saving private entry...'
            : 'publishing...'
          : isPrivate
            ? '~ save private entry ~'
            : '~ publish entry ~';

  useEffect(() => {
    if (!showMoreMenu) return;
    const handler = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMoreMenu]);

  // YouTube info for view mode — hook called unconditionally, returns null when not applicable
  const viewModeYtInfo = useYouTubeInfo(isViewMode ? post?.music : null);

  return (
    <AnimatePresence>
      <ModalOverlay style={{ perspective: 1200 }} onClick={handleClose}>
        <ModalFrame
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={
            isViewMode ? `Viewing: ${title}` : mode === 'edit' ? 'Edit entry' : 'New entry'
          }
          initial={{ scale: 0.9, y: 30, rotateX: 6, opacity: 0 }}
          animate={{ scale: 1, y: 0, rotateX: 0, opacity: 1 }}
          exit={{ scale: 0.9, y: 30, rotateX: 6, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 26 }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={{ left: 0, right: 0.5 }}
          dragSnapToOrigin
          onDragEnd={(_, info) => {
            if (info.offset.x > SWIPE_DISMISS_THRESHOLD) {
              handleClose();
            }
          }}
          className="max-w-3xl flex flex-col"
        >
          <ModalHeader>
            {/* View mode stacks; the editor does not.
                A title can be 200 characters, and sharing a row with the
                controls gave it a narrow column to wrap down — eleven lines
                beside a button squeezed to one word wide. The title now owns the
                full width, so it wraps across the panel and takes far fewer
                lines, and the two things you can do sit together in a row
                beneath it. The editor keeps the side-by-side layout: its heading
                is a fixed short string, so nothing can squeeze anything. */}
            {isViewMode ? (
              <div>
                {/* A sparkle at each corner rather than one inline before the
                    title. Inline, it sat alone above a long title's first line
                    and read as lopsided; as a pair it frames the heading.

                    `✦` rather than the ✨ emoji, because an emoji renders in its
                    own colours and cannot be tinted — pale gold on a light header
                    band was barely visible. A text glyph takes `color`, and
                    --text-body is the only candidate that stays strong on the
                    header gradient across all eight themes: 6.10 at worst,
                    against 2.20 for --text-title and 2.38 for --accent-primary.

                    Decorative, so the row is aria-hidden — a screen reader gets
                    the title and nothing else. */}
                <div
                  className="flex items-start justify-between text-lg sm:text-xl mb-1"
                  style={{ color: 'var(--text-body)' }}
                  aria-hidden="true"
                >
                  <span>✦</span>
                  <span>✦</span>
                </div>
                <h2 className="xanga-title glitter-text text-xl sm:text-2xl break-words">
                  {post?.title}
                </h2>
                <div className="flex items-center justify-center gap-4 mt-8">
                  {isOwner && onEdit && post && (
                    <button
                      type="button"
                      onClick={() => onEdit(post)}
                      className="xanga-button text-xs px-3 py-2 whitespace-nowrap"
                    >
                      ~ edit entry ~
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClose}
                    className="xanga-button-ghost text-xs px-3 py-2 min-h-[44px] whitespace-nowrap"
                  >
                    close
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <h2 className="xanga-title glitter-text text-xl sm:text-2xl min-w-0 pr-2">
                  {mode === 'edit' ? '✏️ ~ edit entry ~' : '✨ ~ new entry ~'}
                </h2>
                {canDelete && (
                  <div className="relative" ref={moreMenuRef}>
                    <button
                      onClick={() => setShowMoreMenu((p) => !p)}
                      aria-label="More options"
                      aria-expanded={showMoreMenu}
                      aria-haspopup="true"
                      className="icon-btn-hover p-2 rounded-full transition min-h-[44px] min-w-[44px] flex items-center justify-center"
                      // --text-title, like the ✕: header controls are never grey.
                      style={{ color: 'var(--text-title)' }}
                    >
                      <span className="text-lg font-bold leading-none">⋮</span>
                    </button>
                    {showMoreMenu && (
                      <div
                        className="absolute right-0 top-full mt-1 z-50 rounded-lg border-2 border-dotted overflow-hidden min-w-[180px] shadow-lg"
                        style={{
                          backgroundColor: 'var(--card-bg)',
                          borderColor: 'var(--border-primary)',
                        }}
                        role="menu"
                      >
                        {onDelete && post && (
                          <button
                            role="menuitem"
                            onClick={() => {
                              setShowMoreMenu(false);
                              onDelete(post);
                            }}
                            className="w-full text-left px-4 py-3 text-xs title-bold flex items-center gap-2 transition min-h-[44px]"
                            // See SettingsModal: --accent-secondary fails 4.5:1
                            // on emo-dark and cottage-core, and this is 12px bold.
                            style={{
                              color: 'var(--link-caution)',
                              borderColor: 'var(--border-primary)',
                            }}
                          >
                            🗑️ delete entry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </ModalHeader>

          {/* Content — flex-1 fills remaining space between header and footer */}
          <div
            className="overflow-y-auto keyboard-safe-scroll flex-1 min-h-0"
            style={{
              backgroundColor: 'var(--modal-bg)',
            }}
          >
            {isViewMode ? (
              <div className="p-4 sm:p-6">
                {/* Date, privacy and author on one muted line.
                    The date was missing entirely — the feed card shows it and
                    the detail view did not, so opening an entry to read it lost
                    the one piece of metadata a journal is organised by. Privacy
                    was missing too: is_private is read here for editing but was
                    never shown, so while reading you could not tell whether the
                    entry was public, in an app whose premise is private by
                    default with optional sharing.
                    The author moved in from a standalone bold accent-primary
                    line, which made "~ Anonymous" louder than the entry text
                    underneath it. One muted row costs less height than that line
                    did and inverts nothing. */}
                {/* One size and one colour; style carries the differences.
                    Size separates this band from the entry above it, so nothing
                    here needs to get bigger or darker to be found. Within the
                    band, weight and slant encode *what kind of fact each one is*
                    rather than decorating them at random:

                      context — date, byline    regular, --text-muted
                      status  — private/public  bold,    --text-body / --accent-primary
                      name    — chapter         italic,  --text-subtitle

                    Colour encodes the *same* three kinds that weight and slant
                    do, so the signals reinforce each other instead of competing.
                    A reader does not have to learn three separate systems: one
                    kind of fact always looks one way.

                    All three colours are verified ≥4.5:1 on --card-bg across the
                    eight themes — --text-subtitle bottoms out at 5.03 on
                    emo-dark. `public` takes the accent because it is the one
                    state here worth actively noticing; `private` is the default.

                    Whitespace separates rather than `·`, which orphaned onto a
                    second line when the chapter was long. */}
                {/* `gap-y-4` is doing real work: once the chapter is long enough
                    to wrap the band onto two lines, 12px text on consecutive
                    rows reads as one block. The row gap is what keeps them
                    reading as two lines of metadata. `mb-6` below separates the
                    band from the entry. */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-4 text-xs mt-4 mb-6">
                  {post?.created_at && (
                    <span
                      className="flex items-center gap-1.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span aria-hidden="true">📅</span>
                      {formatDate(post.created_at, 'MMM dd, yyyy')}
                    </span>
                  )}
                  {post && (
                    /* Effective visibility, not is_private alone. A public entry
                       in a private chapter used to read `🌐 public` while the
                       public page served it zero times — and gave no hint that
                       renaming the chapter would publish it. It keeps the body
                       colour of `private`, because nobody can see it, but takes
                       the private-chapter 🤫 and names the chapter as the reason,
                       because that is the part that can change. */
                    <span
                      className="flex items-center gap-1.5 font-bold"
                      style={{
                        color:
                          visibility === 'public' ? 'var(--accent-primary)' : 'var(--text-body)',
                      }}
                    >
                      <span aria-hidden="true">
                        {visibility === 'public'
                          ? '🌐'
                          : visibility === 'hidden-by-chapter'
                            ? '🤫'
                            : '🔒'}
                      </span>
                      {visibility === 'private'
                        ? 'private'
                        : visibility === 'hidden-by-chapter'
                          ? 'hidden by chapter'
                          : 'public'}
                    </span>
                  )}
                  {post?.chapter && (
                    /* `min-w-0` + `truncate`: a chapter can be 100 characters
                       with no spaces, and a flex item will not shrink below its
                       content without min-w-0 — it ran off the right edge and was
                       clipped without an ellipsis, while the feed card truncated
                       the same value correctly. */
                    <span
                      className="flex items-center gap-1.5 min-w-0 max-w-[14rem]"
                      style={{ color: 'var(--text-subtitle)' }}
                    >
                      <span aria-hidden="true" className="flex-shrink-0">
                        📖
                      </span>
                      <span className="truncate italic">{post.chapter}</span>
                    </span>
                  )}
                  {post?.author && (
                    <span style={{ color: 'var(--text-muted)' }}>~ {post.author}</span>
                  )}
                </div>

                {post?.mood && (
                  <div className="xanga-box p-3 mb-3">
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      current mood:{' '}
                    </span>
                    <span className="text-sm">{post.mood}</span>
                  </div>
                )}

                {/* The chapter moved into the metadata row above. It used to sit
                    here as a bordered, rounded, bold pill in the accent colour —
                    the same visual language as the chapter chips in the feed,
                    which ARE tappable filters. So the app taught "📖 pill means
                    tap to filter" and then put an inert `<span>` wearing that
                    costume on the next screen. It is metadata here, and now it
                    reads as metadata. */}

                {post?.music && (
                  <div
                    className="xanga-box p-3 mb-3"
                    style={{ borderColor: 'var(--accent-secondary)' }}
                  >
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      🎵 currently listening 2:{' '}
                    </span>
                    {viewModeYtInfo ? (
                      <div className="mt-2">
                        <YouTubeCard ytInfo={viewModeYtInfo} />
                      </div>
                    ) : (
                      <span className="text-xs italic" style={{ color: 'var(--accent-secondary)' }}>
                        {post.music}
                      </span>
                    )}
                  </div>
                )}

                {/* `.prose` goes on the text itself: its spacing reaches direct children
                    only, so a wrapper in between switched it off. */}
                {loadingFullContent ? (
                  <p className="text-xs italic" style={{ color: 'var(--text-muted)' }}>
                    loading full entry...
                  </p>
                ) : (
                  <MarkdownContent className="prose prose-reading max-w-none">
                    {fullContent ?? post?.content ?? ''}
                  </MarkdownContent>
                )}
              </div>
            ) : (
              <fieldset disabled={saving || loadingFullContent}>
                <form
                  onSubmit={handleSubmit}
                  className="p-4 sm:p-6 space-y-4"
                  aria-busy={saving || loadingFullContent}
                >
                  {/* Draft Restored Banner */}
                  <AnimatePresence>
                    {draftRestored && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.2 }}
                        className="xanga-box p-2 text-center"
                        style={{ borderColor: 'var(--accent-primary)' }}
                      >
                        <p
                          className="text-xs"
                          style={{
                            color: 'var(--accent-primary)',
                            fontFamily: 'var(--title-font)',
                          }}
                        >
                          ✨ picked up ur local draft from this device
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Moderation Error Alert */}
                  {moderationError && (
                    <div
                      role="alert"
                      className="xanga-box p-3"
                      style={{ borderColor: 'var(--accent-secondary)' }}
                    >
                      <p
                        className="text-xs title-bold mb-1"
                        style={{
                          color: 'var(--accent-secondary)',
                        }}
                      >
                        ❌ content not allowed
                      </p>
                      <p className="text-xs" style={{ color: 'var(--text-body)' }}>
                        {moderationError}
                      </p>
                      <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                        pls revise ur post 2 comply w/ our community guidelines
                      </p>
                    </div>
                  )}

                  {/* One control, one description. The selected side of the
                      toggle already states which way this entry is set, so the
                      badge that used to sit here only repeated it, and the
                      description reads as consequence rather than status when
                      it follows the choice instead of preceding it. */}
                  <div className="xanga-box p-3 sm:p-4">
                    <h3
                      id={privacyLabelId}
                      className="xanga-title text-base flex items-center gap-2"
                    >
                      {isPrivate ? '🔒' : '🔓'} entry privacy
                    </h3>
                    <div
                      className="mt-2 grid grid-cols-2 gap-2"
                      role="group"
                      aria-labelledby={privacyLabelId}
                    >
                      <button
                        type="button"
                        aria-pressed={isPrivate}
                        onClick={() => setIsPrivate(true)}
                        className="rounded border-2 border-dotted px-3 py-2 text-xs title-bold transition min-h-[44px]"
                        style={{
                          backgroundColor: isPrivate
                            ? 'color-mix(in srgb, var(--accent-primary) 14%, var(--card-bg))'
                            : 'var(--card-bg)',
                          borderColor: isPrivate
                            ? 'var(--accent-primary)'
                            : 'var(--border-primary)',
                          // Body text, not the accent: accent on its own 14% tint
                          // measured 3.92:1. The border and fill carry the state.
                          color: 'var(--text-body)',
                        }}
                      >
                        private
                      </button>
                      <button
                        type="button"
                        aria-pressed={!isPrivate}
                        onClick={() => setIsPrivate(false)}
                        className="rounded border-2 border-dotted px-3 py-2 text-xs title-bold transition min-h-[44px]"
                        style={{
                          backgroundColor: !isPrivate
                            ? 'color-mix(in srgb, var(--accent-primary) 14%, var(--card-bg))'
                            : 'var(--card-bg)',
                          borderColor: !isPrivate
                            ? 'var(--accent-primary)'
                            : 'var(--border-primary)',
                          color: 'var(--text-body)',
                        }}
                      >
                        public
                      </button>
                    </div>
                    <p
                      className="text-xs mt-2"
                      style={{ color: 'var(--text-muted)' }}
                      aria-live="polite"
                    >
                      {privacyDetail}
                    </p>
                  </div>

                  {/* Title */}
                  <div>
                    <Input
                      id={titleInputId}
                      label="entry title (optional):"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="what's on ur mind 2day?"
                      maxLength={200}
                      aria-describedby={`${titleInputId}-hint`}
                    />
                    <div
                      className="flex justify-between gap-3 text-xs mt-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <p id={`${titleInputId}-hint`}>leave it blank 2 use the date</p>
                      <p>{title.length}/200</p>
                    </div>
                  </div>

                  {/* The writing comes straight after the title. It used to be last,
                      below five optional fields, so a phone opened a new entry
                      with the box to write in off the bottom of the screen. */}
                  {loadingFullContent && (
                    <div
                      className="xanga-box p-2 text-center"
                      style={{ borderColor: 'var(--accent-primary)' }}
                    >
                      <p
                        className="text-xs"
                        style={{ color: 'var(--text-muted)', fontFamily: 'var(--title-font)' }}
                      >
                        loading full entry content...
                      </p>
                    </div>
                  )}

                  {fullContentError && (
                    <div
                      className="xanga-box p-3 text-center"
                      style={{ borderColor: 'var(--accent-primary)' }}
                      role="alert"
                    >
                      <p
                        className="text-xs mb-2"
                        style={{ color: 'var(--text-body)', fontFamily: 'var(--title-font)' }}
                      >
                        ⚠️ couldn't load ur full entry... editing now could cut it short. try again
                        b4 saving!
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setFullContentError(false);
                          setFullContentReloadKey((k) => k + 1);
                        }}
                        className="xanga-button text-xs py-1.5 px-3"
                      >
                        ~ retry ~
                      </button>
                    </div>
                  )}

                  {/* Content */}
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <label
                        htmlFor="post-content"
                        className="block text-xs title-bold"
                        style={{ color: 'var(--text-title)' }}
                      >
                        ur thoughts: * (markdown supported)
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPreview(!showPreview)}
                        className="xanga-link text-xs whitespace-nowrap flex-shrink-0"
                      >
                        {showPreview ? '~ edit ~' : '~ preview ~'}
                      </button>
                    </div>

                    <AnimatePresence mode="wait">
                      {showPreview ? (
                        <motion.div
                          key="preview"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="xanga-box p-0 min-h-[200px] sm:min-h-[250px] overflow-hidden"
                        >
                          <div
                            className="p-3 border-b-2 border-dotted"
                            style={{
                              background:
                                'linear-gradient(to right, var(--header-gradient-from), var(--header-gradient-via), var(--header-gradient-to))',
                              borderColor: 'var(--border-primary)',
                            }}
                          >
                            <h3 className="xanga-title text-lg sm:text-xl">
                              {title.trim() || dateTitle()}
                            </h3>
                          </div>

                          <div className="p-3 sm:p-4">
                            {mood && (
                              <div
                                className="mb-3 pb-3 border-b border-dotted"
                                style={{ borderColor: 'var(--border-primary)' }}
                              >
                                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                  current mood:{' '}
                                </span>
                                <span className="text-sm">{mood}</span>
                              </div>
                            )}

                            {music && (
                              <div
                                className="xanga-box p-2 mb-3"
                                style={{ borderColor: 'var(--accent-secondary)' }}
                              >
                                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                  🎵 currently listening 2:{' '}
                                </span>
                                <span
                                  className="text-xs italic"
                                  style={{ color: 'var(--accent-secondary)' }}
                                >
                                  {music}
                                </span>
                              </div>
                            )}

                            <MarkdownContent
                              className="prose prose-sm max-w-none"
                              style={{ color: 'var(--text-body)' }}
                            >
                              {content || '_start typing 2 see ur post preview..._'}
                            </MarkdownContent>
                          </div>

                          <div
                            className="px-3 sm:px-4 py-2 border-t border-dotted text-xs"
                            style={{
                              backgroundColor:
                                'color-mix(in srgb, var(--bg-primary) 50%, var(--card-bg))',
                              borderColor: 'var(--border-primary)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {author && (
                              <span
                                className="title-bold"
                                style={{
                                  color: 'var(--accent-primary)',
                                }}
                              >
                                ~ {author}
                              </span>
                            )}
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="editor"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                        >
                          <Textarea
                            id="post-content"
                            value={content}
                            error={fieldErrors.content}
                            onChange={(e) => {
                              const text = e.target.value;
                              setContent(text);
                              setLink((l) => l && followEdit(l, content, text));
                              if (fieldErrors.content) {
                                setFieldErrors((f) => ({ ...f, content: undefined }));
                              }
                            }}
                            onBlur={(e) => {
                              const at: Spot = [e.target.selectionStart, e.target.selectionEnd];
                              cursorRef.current = at;
                              setLink((l) => l && aimLink(l, content, at));
                            }}
                            className="h-[200px] sm:h-[250px]"
                            placeholder="dear diary... 2day i..."
                            required
                            maxLength={50000}
                            charCount={{ current: content.length, max: 50000 }}
                            hint="use **bold** or *italic* 4 formatting"
                          />
                          {link ? (
                            <EntryLinkForm
                              link={link}
                              onChange={setLink}
                              onAdd={addLink}
                              onCancel={cancelLink}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setLink(newLink(content, cursor()))}
                              className="xanga-button-ghost mt-3 px-4 py-2 text-xs title-bold min-h-[44px]"
                            >
                              <span aria-hidden="true">🔗</span> link a post
                            </button>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Chapter (optional) */}
                  <div className="relative">
                    <Input
                      label="📖 chapter (optional):"
                      value={chapter}
                      onChange={(e) => {
                        setChapter(e.target.value);
                        setChapterHighlight(-1);
                      }}
                      onFocus={() => {
                        setShowChapterPicker(true);
                        setChapterHighlight(-1);
                      }}
                      onBlur={() => setTimeout(() => setShowChapterPicker(false), 150)}
                      onKeyDown={(e) => {
                        if (!showChapterPicker) return;
                        const filtered = existingChapters.filter(
                          (c) => !chapter || c.chapter.toLowerCase().includes(chapter.toLowerCase())
                        );
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setChapterHighlight((prev) => Math.min(prev + 1, filtered.length - 1));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setChapterHighlight((prev) => Math.max(prev - 1, -1));
                        } else if (
                          e.key === 'Enter' &&
                          chapterHighlight >= 0 &&
                          filtered[chapterHighlight]
                        ) {
                          e.preventDefault();
                          setChapter(filtered[chapterHighlight].chapter);
                          setShowChapterPicker(false);
                          setChapterHighlight(-1);
                        } else if (e.key === 'Escape') {
                          setShowChapterPicker(false);
                          setChapterHighlight(-1);
                        }
                      }}
                      placeholder="name a chapter for this entry..."
                      maxLength={POST_LIMITS.chapter.max}
                      role="combobox"
                      aria-expanded={showChapterPicker && existingChapters.length > 0}
                      aria-autocomplete="list"
                      aria-controls="chapter-listbox"
                      aria-activedescendant={
                        chapterHighlight >= 0 ? `chapter-option-${chapterHighlight}` : undefined
                      }
                    />
                    {/* Chapter autocomplete dropdown */}
                    <AnimatePresence>
                      {showChapterPicker && existingChapters.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.15 }}
                          id="chapter-listbox"
                          role="listbox"
                          aria-label="Existing chapters"
                          className="absolute z-10 left-0 right-0 mt-1 rounded-lg border-2 border-dotted overflow-hidden max-h-[140px] overflow-y-auto"
                          style={{
                            backgroundColor: 'var(--card-bg)',
                            borderColor: 'var(--border-primary)',
                          }}
                        >
                          {existingChapters
                            .filter(
                              (c) =>
                                !chapter || c.chapter.toLowerCase().includes(chapter.toLowerCase())
                            )
                            .map((c, idx) => (
                              <button
                                key={c.chapter}
                                id={`chapter-option-${idx}`}
                                type="button"
                                role="option"
                                aria-selected={idx === chapterHighlight}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setChapter(c.chapter);
                                  setShowChapterPicker(false);
                                  setChapterHighlight(-1);
                                }}
                                className="w-full text-left px-3 py-2 text-xs transition hover:brightness-95 min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2"
                                style={{
                                  backgroundColor:
                                    idx === chapterHighlight
                                      ? 'color-mix(in srgb, var(--accent-primary) 15%, var(--card-bg))'
                                      : 'var(--card-bg)',
                                  color: 'var(--text-body)',
                                }}
                              >
                                <span className="truncate">📖 {c.chapter}</span>
                                <span
                                  className="text-xs flex-shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {c.post_count} {c.post_count === 1 ? 'entry' : 'entries'}
                                </span>
                              </button>
                            ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Author + Mood row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="ur name:"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="anonymous"
                      maxLength={50}
                    />
                    <Select
                      label="current mood:"
                      value={mood}
                      onChange={(e) => setMood(e.target.value)}
                      placeholder="select a mood..."
                      options={MOOD_SELECT_OPTIONS}
                      aria-label="Select your current mood"
                    />
                  </div>

                  {/* Music */}
                  <div>
                    <Input
                      label="🎵 currently listening 2:"
                      value={music}
                      onChange={(e) => setMusic(e.target.value)}
                      placeholder="song, artist, or youtube link..."
                      maxLength={200}
                    />
                    <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                      tip: paste a youtube link 2 share the song!
                    </p>
                  </div>
                </form>
              </fieldset>
            )}
          </div>

          {!isViewMode && (
            <ModalFooter className="flex flex-col items-center gap-2 flex-shrink-0">
              {/* Draft status is create-only; the row it sat in held a second
                  🔒 private chip that repeated the toggle above it, so the
                  wrapper is gated rather than left to render empty in edit
                  mode and take footer height for nothing. */}
              {mode === 'create' && (
                <span
                  className="tuck-while-typing text-xs text-center"
                  style={{ color: 'var(--text-muted)' }}
                  aria-live="polite"
                >
                  {draftStatusText}
                </span>
              )}
              {/* cancel + save, centred as a pair. .editor-actions keeps them on
                  one row at max Dynamic Type on a 375pt phone. flex-wrap stays
                  for a label too long even for that: without it both buttons
                  were clipped at the panel's edges. */}
              <div className="editor-actions flex flex-wrap w-full justify-center gap-x-4 gap-y-2">
                <motion.button
                  whileHover={{ y: -2, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={handleClose}
                  className="xanga-button-ghost px-4 py-2 text-xs title-bold min-h-[44px]"
                >
                  cancel
                </motion.button>
                <button
                  onClick={handleSubmit}
                  disabled={saving || loadingFullContent || fullContentError}
                  className="xanga-button flex items-center gap-2 text-sm min-h-[44px] whitespace-nowrap flex-shrink-0"
                >
                  <span className="title-flourish flex">
                    <Pepicon name="floppyDisk" size={14} />
                  </span>
                  <span>{submitButtonText}</span>
                </button>
              </div>
            </ModalFooter>
          )}
        </ModalFrame>

        {closePrompt === 'draft' && (
          <ConfirmDialog
            title="~ keep this draft? ~"
            message="it's saved on this device, so u can finish it later. deleting it can't be undone."
            confirmLabel="~ keep it 4 later ~"
            cancelLabel="keep writing"
            onConfirm={() => {
              setClosePrompt(null);
              onClose();
            }}
            dangerOption={{
              label: '~ delete draft ~',
              onSelect: () => {
                deleteDraft();
                setClosePrompt(null);
                onClose();
              },
            }}
            onCancel={() => setClosePrompt(null)}
          />
        )}

        {/* An edit keeps no draft, so leaving really does lose it. */}
        {closePrompt === 'unsaved' && (
          <ConfirmDialog
            title="~ unsaved changes ~"
            message="u have unsaved changes! r u sure u want 2 leave?"
            confirmLabel="~ yes, discard ~"
            tone="danger"
            onConfirm={() => {
              setClosePrompt(null);
              onClose();
            }}
            onCancel={() => setClosePrompt(null)}
          />
        )}

        {/* Renaming a chapter is a real content move and stays allowed, but it
            drops the entry out of private_chapters and onto the public page —
            so it gets confirmed rather than blocked. See chapterPrivacy.ts. */}
        {showRepublishConfirm && post && (
          <ConfirmDialog
            title="~ this goes public ~"
            message={
              <div className="space-y-3 break-words">
                <p>
                  <em style={{ color: 'var(--text-subtitle)' }}>{post.chapter}</em> is a private
                  chapter, so this entry never showed up on ur public page.
                </p>
                <p>
                  saving moves it{' '}
                  {chapter.trim() ? (
                    <>
                      2 <em style={{ color: 'var(--text-subtitle)' }}>{chapter.trim()}</em>, which
                      isnt private
                    </>
                  ) : (
                    <>out of every chapter</>
                  )}{' '}
                  — so anyone who visits ur page will be able 2 read it.
                </p>
                <p>
                  want it hidden? go back and set the entry itself 2{' '}
                  <strong style={{ color: 'var(--accent-primary)' }}>private</strong>.
                </p>
              </div>
            }
            confirmLabel="~ yes, publish it ~"
            cancelLabel="go back"
            onConfirm={() => {
              setShowRepublishConfirm(false);
              void performSave();
            }}
            onCancel={() => setShowRepublishConfirm(false)}
          />
        )}
      </ModalOverlay>
    </AnimatePresence>
  );
}
