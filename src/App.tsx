import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  lazy,
  Suspense,
  useSyncExternalStore,
} from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useAuth } from './hooks/useAuth';
import { usePosts } from './hooks/usePosts';
import { useFullEntryText } from './hooks/useFullEntryText';
import { useToast } from './hooks/useToast';
import { useReactions } from './hooks/useReactions';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import CursorSparkle from './components/CursorSparkle';
import ChapterChips from './components/ChapterChips';
import PostCard from './components/PostCard';
import LoadingSpinner from './components/LoadingSpinner';
import PostSkeleton, { SidebarSkeleton } from './components/PostSkeleton';
import EmptyState from './components/EmptyState';
import ErrorMessage from './components/ErrorMessage';
import Toast from './components/Toast';
import ConfirmDialog from './components/ConfirmDialog';
import ErrorBoundary from './components/ErrorBoundary';
import type { Post, CreatePostInput } from './types/post';
import type { Profile } from './types/profile';
import type { ProfileSaveOptions } from './components/ProfileModal';
import { useEmojiStyle, getEmojiAttribution } from './lib/emojiStyles';
import { moderateContent } from './lib/moderation';
import {
  checkChapterEntries,
  checkPageSave,
  entryTextToCheck,
  readSavedPage,
} from './lib/publish-check';
import { FALLBACK_ERROR_MESSAGE } from './lib/errors';
import { SUCCESS_MESSAGES } from './lib/constants';
import { hideSplashScreen, hapticImpact, isNativePlatform } from './lib/capacitor';
import { markAppReady } from './lib/splash';
import SplashCurtain from './components/SplashCurtain';
import {
  AUTH_CALLBACK_ERROR,
  getHeldLink,
  resolveHeldLink,
  subscribeToHeldLink,
  takePendingAuthCallbackError,
} from './lib/auth-callback';
import { hasSeenOnboarding, markOnboardingSeen } from './lib/onboarding';
import NewPasswordModal from './components/NewPasswordModal';
import { sparkleBurst, emojiRain } from './lib/celebrations';
import { Input, Select, Windows95MyComputer, Windows95Notepad } from './components/ui';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useChapters } from './hooks/useChapters';
import {
  isSameChapter,
  isChapterPrivate,
  chapterPublishNeedsConfirm,
  dropEmptyPrivateChapter,
} from './utils/chapterPrivacy';
import { archiveCounts } from './utils/archiveCounts';
import { computeFeedHeight, feedMaxHeight } from './utils/feedHeight';

// Lazy-load heavy modal/overlay components — only fetched when needed
const PostModal = lazy(() => import('./components/PostModal'));
const ProfileModal = lazy(() => import('./components/ProfileModal'));
const ProfileSetup = lazy(() => import('./components/ProfileSetup'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));
const AuthModal = lazy(() => import('./components/AuthModal'));
const AgeVerification = lazy(() => import('./components/AgeVerification'));
const PublicProfileView = lazy(() => import('./components/PublicProfileView'));
const ModerationView = lazy(() => import('./components/ModerationView'));
const OnboardingFlow = lazy(() => import('./components/OnboardingFlow'));

type ModalMode = 'create' | 'edit' | 'view';
type VisibilityFilter = 'all' | 'private' | 'public';
type MusicFilter = 'all' | 'with-music';
type SortFilter = 'newest' | 'recently-edited';

const VISIBILITY_FILTER_OPTIONS = [
  { value: 'all', label: 'all entries' },
  { value: 'private', label: 'private only' },
  { value: 'public', label: 'public only' },
] as const;

const MUSIC_FILTER_OPTIONS = [
  { value: 'all', label: 'all music states' },
  { value: 'with-music', label: 'with music' },
] as const;

const SORT_FILTER_OPTIONS = [
  { value: 'newest', label: 'newest first' },
  { value: 'recently-edited', label: 'recently edited' },
] as const;

type FeedPreferenceState = {
  visibilityFilter: VisibilityFilter;
  musicFilter: MusicFilter;
  moodFilter: string;
  sortFilter: SortFilter;
};

type ActiveFeedFilterKey = 'search' | 'chapter' | 'visibility' | 'music' | 'mood' | 'sort';

const FEED_PREFERENCES_KEY = 'feed-preferences';

function loadFeedPreferences(): Partial<FeedPreferenceState> {
  if (typeof window === 'undefined') return {};

  try {
    const raw = window.localStorage.getItem(FEED_PREFERENCES_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Partial<FeedPreferenceState>;
    return {
      visibilityFilter:
        parsed.visibilityFilter === 'private' || parsed.visibilityFilter === 'public'
          ? parsed.visibilityFilter
          : 'all',
      musicFilter: parsed.musicFilter === 'with-music' ? 'with-music' : 'all',
      moodFilter: typeof parsed.moodFilter === 'string' ? parsed.moodFilter : '',
      sortFilter: parsed.sortFilter === 'recently-edited' ? 'recently-edited' : 'newest',
    };
  } catch {
    return {};
  }
}

/** Parse #/u/username from URL hash */
function getPublicUsername(): string | null {
  const hash = window.location.hash;
  const match = hash.match(/^#\/u\/([a-zA-Z0-9_-]+)$/);
  // Lowercased: usernames are lowercase-only (profiles_username_format), and
  // get_public_profile matches exactly, so /u/GlitterQueen typed by a visitor
  // must still find glitterqueen.
  return match?.[1]?.toLowerCase() ?? null;
}

/**
 * Parse #/report/<uuid> from the URL hash — the link in the report email.
 *
 * The id carries no authority: the screen it opens is gated on the signed-in
 * profile's is_admin, and every RPC behind it re-checks is_admin() server-side.
 * A prefetched or forwarded link therefore grants nothing, which is why this is
 * a plain deep link rather than a signed action URL.
 */
function getReportRoute(): string | null {
  const match = window.location.hash.match(/^#\/report\/([0-9a-fA-F-]{36})$/);
  return match?.[1] ?? null;
}

/** Minimal fallback shown while lazy chunks load */
function LazyFallback() {
  return (
    <div className="fixed inset-0 bg-black/20 backdrop-blur-sm z-50 flex justify-center p-2 sm:p-4 modal-overlay-safe">
      <LoadingSpinner fullScreen={false} />
    </div>
  );
}

/** Virtualized post list — only renders posts visible in viewport */
const VIRTUAL_OVERSCAN = 3;
const ESTIMATED_POST_HEIGHT = 380;

function PostList({
  posts,
  onView,
  onReaction,
  onChapterClick,
  currentUserId,
  onLoadMore,
  loadingMore,
  hasMore,
  loadMoreError,
}: {
  posts: Post[];
  onView: (post: Post) => void;
  onReaction?: (postId: string, emoji: string) => void;
  onChapterClick?: (chapter: string) => void;
  currentUserId?: string;
  onLoadMore: () => void;
  loadingMore: boolean;
  hasMore: boolean;
  loadMoreError?: string | null;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [srAnnouncement, setSrAnnouncement] = useState('');
  const prevCountRef = useRef(posts.length);
  useEffect(() => {
    if (posts.length > prevCountRef.current) {
      const newCount = posts.length - prevCountRef.current;
      setSrAnnouncement(`${newCount} more ${newCount === 1 ? 'post' : 'posts'} loaded`);
    }
    prevCountRef.current = posts.length;
  }, [posts.length]);

  // Measured heights are stored under this key. Without it that is the index, so
  // deleting, adding or filtering entries left each card with the height of the
  // one that used to be there: cards overlapped by up to 148px.
  const getItemKey = useCallback((index: number) => posts[index]?.id ?? index, [posts]);
  // eslint-disable-next-line react-hooks/incompatible-library -- tanstack-virtual is not React Compiler compatible. The compiler is not installed; the lint rules keep the code ready for it
  const virtualizer = useVirtualizer({
    count: posts.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATED_POST_HEIGHT,
    getItemKey,
    overscan: VIRTUAL_OVERSCAN,
  });

  // Infinite scroll: auto-load when sentinel enters viewport
  const handleLoadMore = useCallback(() => {
    if (hasMore && !loadingMore) onLoadMore();
  }, [hasMore, loadingMore, onLoadMore]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) handleLoadMore();
      },
      { root: parentRef.current, rootMargin: '0px 0px 200px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [handleLoadMore]);

  // Dynamically compute available height instead of hardcoding calc(100dvh - 200px).
  // This accounts for variable header/sidebar/chips height above the feed.
  const [containerHeight, setContainerHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    const computeHeight = () => {
      if (!parentRef.current) return;
      const rect = parentRef.current.getBoundingClientRect();
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      setContainerHeight(computeFeedHeight(viewportHeight, rect.top));
    };

    // The feed's top moves with ordinary document scrolling, and none of the
    // other signals fire for that: resize/orientation do not, visualViewport
    // scroll is unreliable for the layout viewport, and ResizeObserver reports
    // size, not position. Without this the height measured at mount — when the
    // feed usually starts below the fold — would never be corrected.
    let queued = 0;
    const scheduleCompute = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        computeHeight();
      });
    };

    const initial = requestAnimationFrame(() => requestAnimationFrame(computeHeight));
    window.addEventListener('scroll', scheduleCompute, { passive: true });
    window.addEventListener('resize', computeHeight);
    window.addEventListener('orientationchange', computeHeight);
    window.visualViewport?.addEventListener('resize', computeHeight);
    window.visualViewport?.addEventListener('scroll', computeHeight);
    const observer = new ResizeObserver(computeHeight);
    if (parentRef.current?.parentElement) observer.observe(parentRef.current.parentElement);
    return () => {
      cancelAnimationFrame(initial);
      if (queued) cancelAnimationFrame(queued);
      window.removeEventListener('scroll', scheduleCompute);
      window.removeEventListener('resize', computeHeight);
      window.removeEventListener('orientationchange', computeHeight);
      window.visualViewport?.removeEventListener('resize', computeHeight);
      window.visualViewport?.removeEventListener('scroll', computeHeight);
      observer.disconnect();
    };
  }, []);

  return (
    <div>
      {/* Screen reader announcement for infinite scroll */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {srAnnouncement}
      </div>
      <div
        ref={parentRef}
        className="overflow-auto"
        style={{
          maxHeight: feedMaxHeight(containerHeight),
          scrollbarWidth: 'thin',
          // Chrome ignores ::-webkit-scrollbar once scrollbar-width is set, so
          // without this the bar was the browser's white one on dark themes.
          scrollbarColor: 'var(--scrollbar-thumb-from) var(--scrollbar-track)',
        }}
      >
        <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const post = posts[virtualRow.index];
            if (!post) return null;
            return (
              <div
                key={post.id}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                className="absolute top-0 left-0 w-full pb-4"
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                <PostCard
                  post={post}
                  onView={onView}
                  onReaction={onReaction}
                  onChapterClick={onChapterClick}
                  currentUserId={currentUserId}
                />
              </div>
            );
          })}
        </div>

        {/* Inline error for pagination failures */}
        {loadMoreError && (
          <div className="xanga-box p-3 mt-4 text-center">
            <p
              className="text-xs"
              style={{ color: 'var(--accent-secondary)', fontFamily: 'var(--title-font)' }}
            >
              ❌ {loadMoreError}
            </p>
            <button onClick={onLoadMore} className="xanga-link text-xs mt-2">
              ~ try again ~
            </button>
          </div>
        )}

        {/* Infinite scroll sentinel + fallback manual button */}
        {hasMore && !loadMoreError && (
          <div ref={loadMoreRef} className="flex justify-center pt-4 pb-2">
            <button onClick={onLoadMore} disabled={loadingMore} className="xanga-button text-sm">
              {loadingMore ? '~ loading... ~' : '~ older entries ~'}
            </button>
          </div>
        )}

        {/* End-of-list indicator */}
        {!hasMore && !loadMoreError && posts.length > 0 && (
          <div className="text-center pt-3 sm:py-6">
            <p
              className="text-xs"
              style={{ color: 'var(--text-muted)', fontFamily: 'var(--title-font)' }}
            >
              ~ that's all for now! ~
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              ✨ u've reached the end of the feed ✨
            </p>
          </div>
        )}

        {/* The feed scrolls inside its own box, which ends just above the bottom
              of the screen, so .page-fab-clearance on the page never reaches it:
              the floating "new entry" button sat over the last post's reactions
              with nothing left to scroll. This lets the end of the list clear it. */}
        <div className="feed-fab-clearance" aria-hidden="true" />
      </div>
    </div>
  );
}

function AppInner() {
  // ── Public profile routing via hash ──────────────────────────────────────
  const [publicUsername, setPublicUsername] = useState<string | null>(getPublicUsername);
  const [reportRoute, setReportRoute] = useState<string | null>(getReportRoute);
  // Filters start closed: expanded they fill a phone's first screen and push
  // the entries below the fold. Active filters stay visible as chips regardless,
  // so a filtered feed is never silently filtered.
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    const onHashChange = () => {
      setPublicUsername(getPublicUsername());
      setReportRoute(getReportRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    // Re-read once, now that the listener exists. On a cold launch from a deep
    // link, initCapacitor's getLaunchUrl() is async and assigns
    // window.location.hash whenever it resolves. If that lands after the initial
    // render — which read the hash as empty — but before this effect attaches
    // the listener, the hashchange fires into nothing and the link is dropped
    // silently. The app shows the feed (or the auth screen) while the hash still
    // says #/report/<id>, which then makes any retry of the SAME url a no-op,
    // because routeDeepLink bails when the hash already matches.
    //
    // That is the emailed "Review in app" link's own case, and any shared
    // #/u/<name> link opened from a cold app. Verified both: cold launch landed
    // on the wrong screen, warm launch with a different hash routed correctly.
    onHashChange();
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Entering or leaving the public view swaps the whole page; reset the scroll
  // so the incoming page starts at the top rather than inheriting the outgoing
  // one's offset. Runs after paint — at effect time the incoming page has not
  // laid out, so the scroll is still clamped to the old document height.
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, 0)));
    return () => cancelAnimationFrame(id);
  }, [publicUsername]);

  const {
    user,
    profile,
    profileError,
    loading: authLoading,
    sessionUnreachable,
    retrySession,
    signOut,
    verifyAge,
    updateProfile,
    refetchProfile,
    passwordRecovery,
    clearPasswordRecovery,
    sessionExpired,
    clearSessionExpired,
  } = useAuth();
  const {
    posts,
    loading: postsLoading,
    loadingMore,
    hasMore,
    error,
    createPost,
    updatePost,
    composerClosed,
    deletePost,
    loadMore,
    loadMoreError,
    totalCount,
    refetch,
    applyOptimisticReaction,
    fetchPost,
  } = usePosts(user?.id ?? null);
  const { toasts, hideToast, success, error: showError } = useToast();
  const { toggleReaction } = useReactions({
    onOptimisticUpdate: applyOptimisticReaction,
  });

  // A confirmation link that has expired or been used already fails silently
  // otherwise: the deep link reopens the app, no session is created, and the
  // signup screen comes back with no explanation for why.
  //
  // A failure read before this mounted (the startup check runs ahead of React)
  // waits in auth-callback until it is taken here.
  useEffect(() => {
    const pending = takePendingAuthCallbackError();
    if (pending) showError(pending);
    const onCallbackError = (e: Event) => {
      takePendingAuthCallbackError();
      showError((e as CustomEvent<string>).detail);
    };
    window.addEventListener(AUTH_CALLBACK_ERROR, onCallbackError);
    return () => window.removeEventListener(AUTH_CALLBACK_ERROR, onCallbackError);
  }, [showError]);

  // A sign-in link for a different account waits for an answer (auth-link.ts).
  const heldLink = useSyncExternalStore(subscribeToHeldLink, getHeldLink);

  // A session that ended on its own — an evicted or expired token — used to be
  // indistinguishable from tapping sign out: the auth screen simply reappeared.
  // Say which it was, so "the app logged me out" is a message rather than a
  // mystery.
  useEffect(() => {
    if (!sessionExpired) return;
    showError('~ ur session expired, sign in again ~');
    clearSessionExpired();
  }, [sessionExpired, showError, clearSessionExpired]);

  // Read the intro flag once. Gated on there being no session: an existing user
  // updating the app has never written this flag, and showing them a "welcome,
  // here is what a journal looks like" tour would be absurd.
  useEffect(() => {
    if (authLoading) return;
    if (user) {
      setShowOnboarding(false);
      return;
    }
    let cancelled = false;
    void hasSeenOnboarding().then((seen) => {
      if (!cancelled) setShowOnboarding(!seen);
    });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // Rendered above everything, including the auth modal: a recovery link
  // establishes a session, so without this the app would look like an ordinary
  // sign-in and never ask for the new password the email promised.
  const newPasswordLayer = passwordRecovery ? (
    <NewPasswordModal
      onDone={(message) => {
        clearPasswordRecovery();
        success(message);
      }}
    />
  ) : null;

  const { chapters, refetch: refetchChapters } = useChapters(user?.id ?? null);
  const LOOSE_ENTRIES = '__loose__';
  const [chapterFilter, setChapterFilter] = useState<string | null>(null);

  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>('create');
  const [showModal, setShowModal] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'signup'>('signup');
  /**
   * `null` while the durable flag is being read — the intro must not flash for a
   * returning user, and must not be skipped for a new one, so nothing signed-out
   * renders until this resolves.
   */
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null);
  const [ageVerifying, setAgeVerifying] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [postToDelete, setPostToDelete] = useState<Post | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>(
    () => loadFeedPreferences().visibilityFilter ?? 'all'
  );
  const [musicFilter, setMusicFilter] = useState<MusicFilter>(
    () => loadFeedPreferences().musicFilter ?? 'all'
  );
  const [moodFilter, setMoodFilter] = useState(() => loadFeedPreferences().moodFilter ?? '');
  const [sortFilter, setSortFilter] = useState<SortFilter>(
    () => loadFeedPreferences().sortFilter ?? 'newest'
  );
  const [openComposerAfterProfileSetup, setOpenComposerAfterProfileSetup] = useState(false);
  // Subscribe to emoji style changes for footer attribution
  const emojiStyle = useEmojiStyle();
  const isOnline = useOnlineStatus();

  // Auth resolved: let the splash curtain start its exit, and hide the native
  // splash in case the curtain never mounted (it hides it itself once painted;
  // SplashScreen.hide is idempotent).
  useEffect(() => {
    if (!authLoading) {
      markAppReady();
      void hideSplashScreen();
    }
  }, [authLoading]);

  // A sign-out lands on the auth wall's sign-up tab, whichever tab the intro
  // picked earlier — adjusted during render on the transition.
  const [prevUser, setPrevUser] = useState(user);
  if (prevUser !== user) {
    setPrevUser(user);
    if (!user) setAuthModalTab('signup');
  }

  // Filter posts by chapter (client-side) — memoized to avoid re-filtering on every render
  const entryCounts = useMemo(
    () =>
      archiveCounts({
        loaded: posts.length,
        looseLoaded: posts.filter((p) => !p.chapter).length,
        hasMore,
        serverTotal: totalCount,
        chapters,
      }),
    [posts, hasMore, totalCount, chapters]
  );
  // "20+" when the server has not said how many there are.
  const entryCountLabel = entryCounts.total ?? `${posts.length}+`;
  const chapterFilteredPosts = useMemo(
    () =>
      chapterFilter === LOOSE_ENTRIES
        ? posts.filter((p) => !p.chapter)
        : chapterFilter
          ? posts.filter((p) => p.chapter === chapterFilter)
          : posts,
    [posts, chapterFilter, LOOSE_ENTRIES]
  );
  const moodOptions = useMemo(
    () =>
      Array.from(
        new Set(
          posts.map((post) => post.mood?.trim()).filter((mood): mood is string => Boolean(mood))
        )
      )
        .sort((a, b) => a.localeCompare(b))
        .map((mood) => ({ value: mood, label: mood })),
    [posts]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        FEED_PREFERENCES_KEY,
        JSON.stringify({
          visibilityFilter,
          musicFilter,
          moodFilter,
          sortFilter,
        } satisfies FeedPreferenceState)
      );
    } catch {
      // Private browsing or storage restrictions — ignore.
    }
  }, [visibilityFilter, musicFilter, moodFilter, sortFilter]);

  // Clear a mood filter that no longer matches any post — guarded render
  // adjustment, converges in one pass. Not until every entry is in: at launch
  // there are none yet, and that used to erase the saved filter (finding 149).
  if (
    moodFilter &&
    posts.length > 0 &&
    !hasMore &&
    !moodOptions.some((option) => option.value === moodFilter)
  ) {
    setMoodFilter('');
  }

  // Entries arrive as 500-character excerpts. A search gets the rest of the long
  // ones, after the last page is in so there is one thing to wait for at a time.
  const fullText = useFullEntryText(posts, searchQuery.trim() !== '' && !hasMore, user?.id ?? null);
  const textOf = fullText.textOf;

  const visiblePosts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const nextPosts = chapterFilteredPosts.filter((post) => {
      if (visibilityFilter === 'private' && !post.is_private) return false;
      if (visibilityFilter === 'public' && post.is_private) return false;
      if (musicFilter === 'with-music' && !post.music?.trim()) return false;
      if (moodFilter && post.mood !== moodFilter) return false;
      if (!query) return true;

      const haystack = [post.title, textOf(post), post.author, post.chapter, post.mood, post.music]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    return [...nextPosts].sort((left, right) => {
      if (sortFilter === 'recently-edited') {
        return (
          new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime() ||
          new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
        );
      }
      return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
    });
  }, [
    chapterFilteredPosts,
    searchQuery,
    textOf,
    visibilityFilter,
    musicFilter,
    moodFilter,
    sortFilter,
  ]);
  const hasFeedFilters = Boolean(
    searchQuery.trim() ||
    visibilityFilter !== 'all' ||
    musicFilter !== 'all' ||
    moodFilter ||
    sortFilter !== 'newest'
  );

  // Chapters, search and sort all work on the loaded entries, 20 of them at
  // first, so an older entry was reported as not existing: a chapter chip said 1
  // and opened to "nothing matches", with nothing on screen to load more. Any of
  // them now brings in the rest of the journal, a page at a time. Opening the
  // panel counts too: its mood list is built from what is loaded.
  const viewIsNarrowed = chapterFilter !== null || hasFeedFilters;
  const archiveIncomplete = (viewIsNarrowed && hasMore) || fullText.incomplete;
  const archiveError = loadMoreError ?? fullText.error;
  const loadingArchive = archiveIncomplete && !archiveError;
  const retryArchive = fullText.error ? fullText.retry : loadMore;
  const wantsWholeArchive = (viewIsNarrowed || filtersOpen) && hasMore && !loadMoreError;
  useEffect(() => {
    if (wantsWholeArchive && !postsLoading && !loadingMore) void loadMore();
    // posts.length: a page served from the cache can settle without loadingMore
    // ever rendering as true, and the next page would then never be asked for.
  }, [wantsWholeArchive, postsLoading, loadingMore, loadMore, posts.length]);

  const handleChapterClick = useCallback((chapter: string) => {
    setChapterFilter((prev) => (prev === chapter ? null : chapter));
  }, []);

  const clearFeedFilters = useCallback(() => {
    setSearchQuery('');
    setVisibilityFilter('all');
    setMusicFilter('all');
    setMoodFilter('');
    setSortFilter('newest');
  }, []);

  const clearAllFilters = useCallback(() => {
    setChapterFilter(null);
    clearFeedFilters();
  }, [clearFeedFilters]);

  const activeFeedFilters = useMemo(() => {
    const nextFilters: Array<{ key: ActiveFeedFilterKey; label: string }> = [];

    if (chapterFilter) {
      nextFilters.push({
        key: 'chapter',
        label: chapterFilter === LOOSE_ENTRIES ? 'loose entries' : `chapter: ${chapterFilter}`,
      });
    }

    if (searchQuery.trim()) {
      nextFilters.push({ key: 'search', label: `search: "${searchQuery.trim()}"` });
    }

    if (visibilityFilter === 'private') {
      nextFilters.push({ key: 'visibility', label: 'private only' });
    } else if (visibilityFilter === 'public') {
      nextFilters.push({ key: 'visibility', label: 'public only' });
    }

    if (musicFilter === 'with-music') {
      nextFilters.push({ key: 'music', label: 'with music' });
    }

    if (moodFilter) {
      nextFilters.push({ key: 'mood', label: `mood: ${moodFilter}` });
    }

    if (sortFilter === 'recently-edited') {
      nextFilters.push({ key: 'sort', label: 'recently edited' });
    }

    return nextFilters;
  }, [
    chapterFilter,
    searchQuery,
    visibilityFilter,
    musicFilter,
    moodFilter,
    sortFilter,
    LOOSE_ENTRIES,
  ]);

  const clearSingleFeedFilter = useCallback((key: ActiveFeedFilterKey) => {
    switch (key) {
      case 'chapter':
        setChapterFilter(null);
        return;
      case 'search':
        setSearchQuery('');
        return;
      case 'visibility':
        setVisibilityFilter('all');
        return;
      case 'music':
        setMusicFilter('all');
        return;
      case 'mood':
        setMoodFilter('');
        return;
      case 'sort':
        setSortFilter('newest');
        return;
      default:
        return;
    }
  }, []);

  const activeFeedSummaryText = useMemo(() => {
    if (activeFeedFilters.length === 0) {
      return 'showing your full archive';
    }

    return `filtered by ${activeFeedFilters.map((filter) => filter.label).join(' + ')}`;
  }, [activeFeedFilters]);

  // Said in place of a count until the count is final. Words, not a running
  // number: it sits in a live region, and a count that ticked up with every page
  // would be read out every time.
  const visibleCountText = `${visiblePosts.length} ${visiblePosts.length === 1 ? 'entry' : 'entries'}`;
  const archiveProgressText = loadingArchive
    ? 'still looking...'
    : archiveIncomplete
      ? `${visibleCountText} so far`
      : null;
  const feedCountText = viewIsNarrowed
    ? (archiveProgressText ??
      `showing ${visiblePosts.length} of ${chapterFilteredPosts.length} ${chapterFilteredPosts.length === 1 ? 'entry' : 'entries'}`)
    : `${entryCountLabel} ${entryCountLabel === 1 ? 'entry' : 'entries'}`;

  const archiveEmptyStateText = useMemo(() => {
    if (activeFeedFilters.length === 0) {
      return 'no entries match this view yet';
    }

    return `nothing matches ${activeFeedFilters.map((filter) => filter.label).join(' + ')}`;
  }, [activeFeedFilters]);

  // A private chapter about to go public waits here for its confirm (finding 95).
  const [chapterToPublish, setChapterToPublish] = useState<string | null>(null);
  // Locks the privacy controls while a save is in flight. The pair's lit side
  // only moves when the save returns, so a second tap in that window landed on
  // the stale side and a change of mind was dropped (finding 97).
  const [chapterPrivacySaving, setChapterPrivacySaving] = useState(false);

  const setChapterPrivate = useCallback(
    async (chapter: string, makePrivate: boolean, confirmed = false) => {
      setChapterPrivacySaving(true);
      try {
        // From the list as it is saved now: writing back the loaded one would
        // un-hide a chapter hidden on another device since.
        const { page, error } = await readSavedPage();
        if (error !== null) {
          showError(`~ ${error} ~`);
          return;
        }
        // The page was turned on elsewhere, so this publishes after all.
        if (!makePrivate && page.is_public && !confirmed) {
          setChapterToPublish(chapter);
          return;
        }
        // Match the normalized comparison get_public_profile uses (see
        // 20260729030000): "Therapy", "therapy" and " Therapy " are one chapter.
        // Exact matching here would let a case variant silently unmark a chapter
        // in the UI while the server still treated it as private, or vice versa.
        const others = (page.private_chapters ?? []).filter((c) => !isSameChapter(c, chapter));
        const { error: err } = await updateProfile({
          private_chapters: makePrivate ? [...others, chapter] : others,
        });
        if (err) {
          showError(`~ ${err} ~`);
        } else {
          success(makePrivate ? '🤫 chapter is now private ~' : '📖 chapter is now public ~');
        }
      } finally {
        setChapterPrivacySaving(false);
      }
    },
    [updateProfile, showError, success]
  );

  // Every chapter-privacy control goes through here. Hiding a chapter saves at
  // once; un-hiding one on a public profile asks first, because it publishes
  // the chapter's entries with no save step in between.
  const requestChapterPrivacyToggle = useCallback(
    (chapter: string) => {
      if (chapterPrivacySaving) return;
      if (
        chapterPublishNeedsConfirm({
          privateChapters: profile?.private_chapters,
          chapter,
          profileIsPublic: profile?.is_public ?? false,
        })
      ) {
        setChapterToPublish(chapter);
        return;
      }
      void setChapterPrivate(chapter, !isChapterPrivate(profile?.private_chapters, chapter));
    },
    [chapterPrivacySaving, profile?.private_chapters, profile?.is_public, setChapterPrivate]
  );

  // Its entries were never checked: the composer skips one a private chapter
  // hides. That can take a while, and backing out has to stop it. The chapter
  // controls lock only for the save after it.
  const [chapterCheck, setChapterCheck] = useState<AbortController | null>(null);

  const confirmPublishChapter = async () => {
    if (!chapterToPublish) return;
    const check = new AbortController();
    setChapterCheck(check);
    const problem = await checkChapterEntries(chapterToPublish, check.signal);
    if (check.signal.aborted) return;
    setChapterCheck(null);
    if (problem) showError(`~ ${problem} ~`);
    else await setChapterPrivate(chapterToPublish, false, true);
    setChapterToPublish(null);
  };

  const cancelPublishChapter = () => {
    chapterCheck?.abort();
    setChapterCheck(null);
    setChapterToPublish(null);
  };

  // A different account must not find what the last one left open. The windows
  // outlive a sign-out, so a private entry being read came up again over the next
  // person's journal. The same person signing back in gets theirs back.
  const [journalOwner, setJournalOwner] = useState<string | null>(null);
  if (user && user.id !== journalOwner) {
    setJournalOwner(user.id);
    if (journalOwner) {
      setShowModal(false);
      setSelectedPost(null);
      setPostToDelete(null);
      setShowProfileModal(false);
      setShowSettingsModal(false);
      setOpenComposerAfterProfileSetup(false);
      setChapterToPublish(null);
      setChapterCheck(null);
      clearAllFilters();
    }
  }
  // Nor may a check begun for one account go on to save to another.
  const userId = user?.id;
  useEffect(() => () => chapterCheck?.abort(), [chapterCheck, userId]);

  // refetchChaptersAfterLeaving saves private_chapters a fetch after it was
  // called, so it reads both through refs: a closure taken while a toggle was
  // still saving would hold the list from before it, and saving that would undo
  // the toggle — publishing a chapter the user had just hidden.
  const privateChaptersRef = useRef(profile?.private_chapters);
  const chapterPrivacySavingRef = useRef(chapterPrivacySaving);
  useEffect(() => {
    privateChaptersRef.current = profile?.private_chapters;
    chapterPrivacySavingRef.current = chapterPrivacySaving;
  }, [profile?.private_chapters, chapterPrivacySaving]);

  // Refetches the chapter list after an entry leaves `chapter` (deleted, or
  // edited into another chapter). A private chapter left with no entries drops
  // off the sidebar and the chips, and with it every control that could un-hide
  // it, so its name used to linger in private_chapters. The privacy controls stay
  // locked until this settles: a toggle tapped meanwhile would otherwise be
  // overwritten by the list saved here. If a privacy save is already in flight,
  // its outcome is unknown, so the name is left to linger.
  const refetchChaptersAfterLeaving = useCallback(
    async (chapter: string | null | undefined) => {
      if (
        chapterPrivacySavingRef.current ||
        !isChapterPrivate(privateChaptersRef.current, chapter)
      ) {
        await refetchChapters();
        return;
      }
      setChapterPrivacySaving(true);
      try {
        const live = await refetchChapters();
        if (!live) return; // a failed fetch says nothing about whether it is empty
        const { page } = await readSavedPage(); // see setChapterPrivate
        if (!page) return;
        const updated = dropEmptyPrivateChapter(
          page.private_chapters,
          chapter,
          live.map((c) => c.chapter)
        );
        if (!updated) return;
        // The entry is gone whatever happens here, so a failure is not the
        // user's to fix: the name just lingers, as it always did.
        const { error } = await updateProfile({ private_chapters: updated });
        if (error) console.warn('[chapters] could not drop empty private chapter:', error);
      } finally {
        setChapterPrivacySaving(false);
      }
    },
    [refetchChapters, updateProfile]
  );

  const handleNewPost = useCallback(() => {
    setSelectedPost(null);
    setModalMode('create');
    setShowModal(true);
  }, []);

  // Keyboard shortcut: Ctrl+N / Cmd+N → new post (desktop only)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        // Skip if user is typing in an input/textarea
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        // Skip if any modal is open
        if (showModal || showProfileModal || showSettingsModal) return;
        // Skip if not authenticated
        if (!user) return;
        e.preventDefault();
        handleNewPost();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, showModal, showProfileModal, showSettingsModal, handleNewPost]);

  const handleViewPost = useCallback((post: Post) => {
    setSelectedPost(post);
    setModalMode('view');
    setShowModal(true);
  }, []);

  const handleEditPost = useCallback((post: Post) => {
    setSelectedPost(post);
    setModalMode('edit');
    setShowModal(true);
  }, []);

  const handleDeletePost = useCallback((post: Post) => {
    // Leave the composer mounted and selectedPost intact. ConfirmDialog is
    // z-[60] against the modal overlay's z-50, so it renders above the
    // composer without anything being closed — and cancelling therefore
    // returns the user to their unsaved edits instead of discarding them.
    // Edit-mode drafts are not persisted, so tearing the composer down here
    // would silently destroy whatever they had just written.
    setPostToDelete(post);
  }, []);

  const confirmDeletePost = useCallback(async () => {
    if (!postToDelete) return;
    setDeleteLoading(true);
    const { error } = await deletePost(postToDelete.id);
    setDeleteLoading(false);
    if (error) {
      // Leave the composer open on failure — the entry still exists, and any
      // unsaved edits in it are still the user's only copy.
      showError('~ couldnt delete that :( try again ~');
    } else {
      void hapticImpact();
      success(SUCCESS_MESSAGES.post.deleted);
      void refetchChaptersAfterLeaving(postToDelete.chapter); // may have been its last entry
      // Only now is it safe to tear the composer down: the entry is gone, so
      // there is nothing left to save into. This also prevents the old bug where
      // a still-mounted composer with post=null fell through to createPost and
      // resurrected the deleted entry.
      setSelectedPost(null);
      setShowModal(false);
    }
    setPostToDelete(null);
  }, [postToDelete, deletePost, showError, success, refetchChaptersAfterLeaving]);

  const handleSavePost = async (postData: CreatePostInput) => {
    // Guard against a stale edit session: if the entry vanished (e.g. it was
    // deleted from inside the composer), never silently fall through to create.
    if (modalMode === 'edit' && !selectedPost) {
      showError('~ that entry is gone ~');
      throw new Error('stale edit session');
    }

    // Moderation exists to protect people who READ an entry. A private entry has
    // no audience, and the edge function forwards the text to OpenAI — so running
    // it on a private entry would ship the user's diary to a third party for no
    // benefit. Public entries are moderated on create, and a private entry is
    // moderated the moment an edit makes it public (is_private flips to false).
    // "Externally visible" is not is_private alone. An entry with is_private
    // false that sits in a private chapter is hidden from the public page by
    // get_public_profile — so treating it as public here would ship a chapter
    // the user marked private to OpenAI. Mirror the server's rule.
    const willBePubliclyVisible =
      !postData.is_private && !isChapterPrivate(profile?.private_chapters, postData.chapter);

    if (willBePubliclyVisible) {
      // PostModal already ran the local check for instant feedback; this adds
      // the OpenAI check, failing open if the service is down.
      const modResult = await moderateContent(postData.title, entryTextToCheck(postData));
      if (!modResult.allowed) {
        showError(modResult.reason || '~ content violates community guidelines ~');
        throw new Error(modResult.reason || 'Content blocked by moderation');
      }
    }

    if (modalMode === 'edit' && selectedPost) {
      const { error } = await updatePost(selectedPost.id, postData);
      if (error) {
        showError(error === FALLBACK_ERROR_MESSAGE ? '~ couldnt save that :( try again ~' : error);
        // Throw so PostModal keeps the modal open and preserves the draft
        // (it only clears the draft on a resolved save).
        throw new Error(error);
      }
      void hapticImpact();
      success(postData.is_private ? '~ private changes saved ~' : SUCCESS_MESSAGES.post.updated);
    } else {
      const { error } = await createPost(postData);
      if (error) {
        // The hook names the cause when it knows one: the hourly limit (finding
        // 114), offline, a field over its limit. Only its catch-all gives way.
        showError(error === FALLBACK_ERROR_MESSAGE ? '~ couldnt post that :( try again ~' : error);
        // Throw so PostModal keeps the modal open and preserves the draft.
        throw new Error(error);
      }
      void hapticImpact();
      // Fewer particles on mobile to avoid frame drops on older phones
      const isMobile = window.innerWidth < 640;
      sparkleBurst(undefined, undefined, isMobile ? 6 : 12);
      emojiRain(['✨', '💕', '📝', '⭐'], isMobile ? 6 : 12);
      const entryMightBeHiddenByCurrentView = chapterFilter !== null || hasFeedFilters;
      success(
        postData.is_private
          ? entryMightBeHiddenByCurrentView
            ? '~ private entry saved. clear filters if u dont see it ~'
            : '~ private entry saved just for you ~'
          : entryMightBeHiddenByCurrentView
            ? '✨ ur entry is live! clear filters if u dont see it ✨'
            : SUCCESS_MESSAGES.post.created
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });

      // Also update profile mood/music if provided — but only from a PUBLIC entry.
      // current_mood/current_music are rendered on the public profile page, so
      // copying them off a private entry would broadcast what the user just wrote
      // privately ("feeling: heartbroken") to anyone holding their public link.
      // Same rule as the moderation guard above: an entry hidden by its chapter
      // must not push its mood/music onto the publicly rendered profile.
      if (willBePubliclyVisible && (postData.mood || postData.music)) {
        const profileUpdates: Record<string, string | null> = {};
        if (postData.mood) profileUpdates.current_mood = postData.mood;
        if (postData.music) profileUpdates.current_music = postData.music;
        await updateProfile(profileUpdates);
      }
    }
    setShowModal(false);
    // Refresh chapter list — user may have added/changed/removed a chapter
    const leftChapter =
      modalMode === 'edit' && !isSameChapter(selectedPost?.chapter, postData.chapter)
        ? selectedPost?.chapter
        : null;
    void refetchChaptersAfterLeaving(leftChapter);
  };

  // Local: ends this device's session only. The default global scope revoked
  // every session for the account, so logging out on a phone silently signed
  // the same account out of the web and every other device within the hour.
  const handleSignOut = async () => {
    const { error, offline } = await signOut({ scope: 'local' });
    if (error) {
      // "try again" is a dead end offline: every retry fails the same way.
      showError(
        offline ? '~ ur offline, connect 2 log out ~' : '~ couldnt sign out :( try again ~'
      );
    } else {
      success(SUCCESS_MESSAGES.auth.signedOut);
    }
  };

  // Ref keeps current posts so handleReaction's identity stays stable
  // (no `posts` in deps → PostCard memo won't re-render on feed change).
  // Written in an effect, not during render, so discarded concurrent
  // renders never leak into the ref.
  const postsRef = useRef(posts);
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  // T4: Optimistic reactions — no more refetch() after toggle
  // Wrapped in useCallback so PostCard (React.memo) doesn't re-render on every App render
  const handleReaction = useCallback(
    async (postId: string, emoji: string) => {
      const post = postsRef.current.find((p) => p.id === postId);
      const currentUserReactions = post?.user_reactions ?? [];

      const { error } = await toggleReaction(postId, emoji, currentUserReactions);
      if (error) {
        showError(error);
        // Note: useReactions already rolled back the optimistic update on error
      }
    },
    [toggleReaction, showError]
  );

  const handleProfileClick = () => setShowProfileModal(true);

  const needsProfileSetup = !!(user && profile && !profile.display_name);

  const handleSaveStatus = useCallback(
    async (statusMessage: string | null) => {
      const updates = { status_message: statusMessage };
      const problem = await checkPageSave(updates);
      const { error } = problem ? { error: problem } : await updateProfile(updates);
      if (error) {
        showError(error.startsWith('~') ? error : `~ ${error} ~`);
      }
      return { error };
    },
    [updateProfile, showError]
  );

  const handleSaveProfile = useCallback(
    async (updates: Partial<Profile>, { cancel, onWrite }: ProfileSaveOptions = {}) => {
      const problem = await checkPageSave(updates, cancel);
      if (cancel?.aborted) return { error: null };
      if (problem) return { error: `~ ${problem} ~` };
      onWrite?.();
      const { error } = await updateProfile(updates);
      if (!error && needsProfileSetup) {
        setOpenComposerAfterProfileSetup(true);
        setShowProfileModal(false);
      }
      return { error };
    },
    [updateProfile, needsProfileSetup]
  );

  // Open the composer once profile setup completes — guarded render
  // adjustment; resetting the flag makes the guard converge in one pass.
  if (openComposerAfterProfileSetup && !needsProfileSetup && user) {
    setSelectedPost(null);
    setModalMode('create');
    setShowModal(true);
    setOpenComposerAfterProfileSetup(false);
  }

  // If viewing own public profile, redirect to normal feed. An effect, not a
  // render-phase mutation: the hashchange event it triggers is async either way.
  useEffect(() => {
    if (publicUsername && user && profile?.username === publicUsername) {
      window.location.hash = '';
    }
  }, [publicUsername, user, profile?.username]);

  // Shared toast layer — rendered in every branch (including the auth-modal
  // and age-gate early returns) so toasts like "signed out" stay visible
  // instead of unmounting with the main app tree. The account-switch question
  // can come up in any of them too.
  const toastLayer = (
    <>
      {heldLink && user && (
        <ConfirmDialog
          title="~ switch accounts? ~"
          message={
            <div className="space-y-3 break-words">
              <p>
                that link signs u in as{' '}
                <em style={{ color: 'var(--text-subtitle)' }}>
                  {heldLink.email ?? 'a different account'}
                </em>
                . rn ur signed in as <em style={{ color: 'var(--text-subtitle)' }}>{user.email}</em>
                .
              </p>
              <p>
                if u didnt ask 4 it, stay where u r. anything u write after switching goes in that
                account, and whoever owns it can read it.
              </p>
            </div>
          }
          confirmLabel="~ switch ~"
          cancelLabel="stay signed in"
          onConfirm={() => void resolveHeldLink(true)}
          onCancel={() => void resolveHeldLink(false)}
        />
      )}
      <AnimatePresence>
        {toasts.map((toast, index) => (
          <Toast
            key={toast.id}
            message={toast.message}
            type={toast.type}
            onClose={() => hideToast(toast.id)}
            duration={toast.duration}
            index={index}
          />
        ))}
      </AnimatePresence>
    </>
  );

  // Admin moderation queue — opened by the "Review in app" link in the report
  // email. A non-admin who follows the link falls through to the normal app
  // rather than seeing an error, so the route does not confirm it exists.
  if (reportRoute && user && profile?.is_admin) {
    return (
      <Suspense fallback={<LazyFallback />}>
        <ModerationView
          focusReportId={reportRoute}
          onGoHome={() => {
            window.location.hash = '';
          }}
        />
        {toastLayer}
        {newPasswordLayer}
      </Suspense>
    );
  }

  // Public profile view — no auth required, show read-only journal
  if (publicUsername && (!user || profile?.username !== publicUsername)) {
    return (
      <Suspense fallback={<LazyFallback />}>
        <PublicProfileView
          username={publicUsername}
          isAuthenticated={!!user}
          onSignUp={() => {
            window.location.hash = '';
            setAuthModalTab('signup');
          }}
          onGoHome={() => {
            window.location.hash = '';
          }}
        />
        {toastLayer}
        {newPasswordLayer}
      </Suspense>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen themed-bg flex items-center justify-center safe-area-top page-safe-bottom px-4">
        <LoadingSpinner fullScreen={false} />
      </div>
    );
  }

  // Not signed out, so neither the intro nor the sign-in form (finding 153).
  if (sessionUnreachable) {
    return (
      <div className="min-h-screen themed-bg flex flex-col items-center justify-center safe-area-top page-safe-bottom px-4">
        <ErrorMessage error="~ cant connect rn :( ~" onRetry={retrySession} />
        {toastLayer}
      </div>
    );
  }

  // Signed out: intro on first launch, then auth. There is no third state —
  // dismissing auth used to drop into an "@guest" journal that offered to write
  // an entry and bounced to signup when you tried, which read as a broken
  // account rather than as a signed-out app.
  if (!user) {
    if (showOnboarding === null) {
      return (
        <div className="min-h-screen themed-bg flex items-center justify-center safe-area-top page-safe-bottom px-4">
          <LoadingSpinner fullScreen={false} />
        </div>
      );
    }

    if (showOnboarding) {
      return (
        <Suspense fallback={<LazyFallback />}>
          <OnboardingFlow
            onComplete={(tab) => {
              void markOnboardingSeen();
              setShowOnboarding(false);
              setAuthModalTab(tab);
            }}
          />
          {toastLayer}
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<LoadingSpinner />}>
        <AuthModal defaultTab={authModalTab} />
        {toastLayer}
        {newPasswordLayer}
      </Suspense>
    );
  }

  // Nothing below renders without the profile. While it loads, the age gate would
  // flash. If it cannot load, the editor would save blanks over it, and private
  // chapters would be taken for public ones (finding 144).
  if (!profile) {
    return (
      <div className="min-h-screen themed-bg flex flex-col items-center justify-center safe-area-top page-safe-bottom px-4">
        {profileError ? (
          <>
            <ErrorMessage error={profileError} onRetry={() => void refetchProfile()} />
            <button onClick={() => void handleSignOut()} className="xanga-link text-xs px-2">
              ~ log out ~
            </button>
          </>
        ) : (
          <LoadingSpinner fullScreen={false} />
        )}
        {toastLayer}
        {newPasswordLayer}
      </div>
    );
  }

  if (!profile.age_verified) {
    return (
      <Suspense fallback={<LoadingSpinner />}>
        <AgeVerification
          loading={ageVerifying}
          onVerified={async (birthYear: number, tosAccepted: boolean) => {
            if (ageVerifying) return; // guard against double-submit
            setAgeVerifying(true);
            try {
              const { error } = await verifyAge(birthYear, tosAccepted);
              if (error) showError(`~ ${error} ~`);
              else success('✨ verified! welcome 2 the club ~');
            } finally {
              setAgeVerifying(false);
            }
          }}
          requireTOS={true}
        />
        {toastLayer}
        {newPasswordLayer}
      </Suspense>
    );
  }

  return (
    <ErrorBoundary>
      {/* page-fab-clearance, not page-safe-bottom: this is the only page that
            renders the floating "new entry" button, and it needs that button's
            height reserved so the last line can be scrolled clear of it. */}
      <div className="min-h-screen themed-bg page-fab-clearance">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <CursorSparkle />
        <Header
          onNewPost={handleNewPost}
          profile={profile}
          onSignOut={handleSignOut}
          onProfileClick={handleProfileClick}
          onSettingsClick={() => setShowSettingsModal(true)}
          onSaveStatus={handleSaveStatus}
        />

        {/* Offline banner */}
        <AnimatePresence>
          {!isOnline && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="text-center text-xs py-2 font-bold overflow-hidden"
              style={{
                backgroundColor:
                  'color-mix(in srgb, var(--accent-secondary) 20%, var(--bg-primary))',
                // The tint carries the accent; text on it stays --text-body
                // (accent-secondary on its own tint measured 3.58:1).
                color: 'var(--text-body)',
              }}
            >
              📡 ~ ur offline rn ~ posts will load when u reconnect ✨
            </motion.div>
          )}
        </AnimatePresence>

        {/* Only this part waits for the feed. The header above and the windows it
            opens stay up while it loads and when it fails (finding 146). */}
        {postsLoading ? (
          <div className="max-w-7xl mx-auto px-4 py-6">
            <div className="flex flex-col lg:flex-row gap-6">
              <SidebarSkeleton />
              <main id="main-content" className="flex-1 min-w-0">
                <PostSkeleton />
              </main>
            </div>
          </div>
        ) : error ? (
          <main id="main-content">
            <ErrorMessage error={error} onRetry={refetch} />
          </main>
        ) : (
          // No bottom padding under a visible feed on phones, for the same reason
          // as the footer's smaller margin: .feed-fab-clearance already ends it.
          <div
            className={`max-w-7xl mx-auto px-4 pt-4 sm:pt-6 ${visiblePosts.length > 0 ? 'pb-0 lg:pb-6' : 'pb-4 sm:pb-6'}`}
          >
            <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
              {/* Left Sidebar */}
              <Sidebar
                user={user}
                profile={profile}
                onEditProfile={handleProfileClick}
                postCount={entryCountLabel}
                chapters={chapters}
                activeChapter={chapterFilter}
                onChapterSelect={setChapterFilter}
                looseCount={entryCounts.loose}
                looseKey={LOOSE_ENTRIES}
                privateChapters={profile?.private_chapters ?? []}
              />

              {/* Mobile: horizontal chapter chips above feed */}
              <ChapterChips
                chapters={chapters}
                activeChapter={chapterFilter}
                onChapterSelect={setChapterFilter}
                postCount={entryCountLabel}
                looseCount={entryCounts.loose}
                looseKey={LOOSE_ENTRIES}
                privateChapters={profile?.private_chapters ?? []}
              />

              {/* Main Content Area */}
              <main id="main-content" className="flex-1 min-w-0">
                {/* Chapter filter banner */}
                {chapterFilter &&
                  (() => {
                    const isRealChapter = chapterFilter !== LOOSE_ENTRIES;
                    const chapterIsPrivate =
                      isRealChapter && isChapterPrivate(profile?.private_chapters, chapterFilter);
                    return (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="xanga-box p-3 mb-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-xs title-bold min-w-0 flex-1 line-clamp-2"
                            style={{ color: 'var(--text-title)' }}
                          >
                            {chapterFilter === LOOSE_ENTRIES
                              ? '🍃 loose entries'
                              : `${chapterIsPrivate ? '🤫' : '📖'} ${chapterFilter}`}
                            <span
                              className="ml-2 font-normal"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              ({archiveProgressText ?? visibleCountText})
                            </span>
                          </span>
                          {/* gap-3: Apple asks for ~12pt between bezeled controls */}
                          <div className="flex items-center justify-end gap-3 flex-shrink-0">
                            {isRealChapter && (
                              <button
                                onClick={() => requestChapterPrivacyToggle(chapterFilter)}
                                disabled={chapterPrivacySaving}
                                // Ghost, both ways: it publishes or hides a chapter, so
                                // it is an action, and "make private" was grey.
                                className="hidden lg:inline-flex xanga-button-ghost items-center text-xs px-2 py-1 lg:min-h-[28px]"
                                aria-label={
                                  chapterIsPrivate ? 'Make chapter public' : 'Make chapter private'
                                }
                              >
                                {chapterIsPrivate ? '📖 make public' : '🤫 make private'}
                              </button>
                            )}
                            <button
                              onClick={() => setChapterFilter(null)}
                              className="xanga-link text-xs px-2"
                            >
                              ~ show all ~
                            </button>
                          </div>
                        </div>
                        {/* Phones get the composer's private/public pair instead of
                          the one-tap button: the lit side states the chapter's
                          privacy, so no glyph has to mean "the state" and "the
                          action" at once. Tapping the lit side does nothing, and
                          the public side asks first (requestChapterPrivacyToggle):
                          on its own the pair only halved the area a stray tap
                          could publish from (finding 95). */}
                        {isRealChapter && (
                          <div
                            className="lg:hidden mt-2 grid grid-cols-2 gap-2"
                            role="group"
                            aria-label="Chapter privacy"
                            aria-busy={chapterPrivacySaving}
                          >
                            {[
                              { label: '🤫 private', on: chapterIsPrivate },
                              { label: '📖 public', on: !chapterIsPrivate },
                            ].map(({ label, on }) => (
                              <button
                                key={label}
                                type="button"
                                aria-pressed={on}
                                disabled={chapterPrivacySaving}
                                onClick={() => {
                                  if (!on) requestChapterPrivacyToggle(chapterFilter);
                                }}
                                className="rounded border-2 border-dotted px-3 py-2 text-xs title-bold transition min-h-[44px]"
                                style={{
                                  backgroundColor: on
                                    ? 'color-mix(in srgb, var(--accent-primary) 14%, var(--card-bg))'
                                    : 'var(--card-bg)',
                                  borderColor: on
                                    ? 'var(--accent-primary)'
                                    : 'var(--border-primary)',
                                  // Body text, as in PostModal: accent on its own
                                  // 14% tint measured 3.92:1.
                                  color: 'var(--text-body)',
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    );
                  })()}

                {posts.length > 0 && (
                  <motion.section
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="xanga-box p-4 mb-4"
                  >
                    {/* A disclosure, not a permanently open panel. Expanded, this
                        is a heading, a description, a search box and four selects
                        — on a phone it filled the whole first screen and pushed
                        the entries themselves below the fold, which is backwards
                        for a journal: the entries are the content, this is a tool
                        for finding them. Collapsed it is one row, and one tap
                        away. The count stays in the summary so "showing 3 of 12"
                        is readable without opening anything. */}
                    <button
                      type="button"
                      onClick={() => setFiltersOpen((open) => !open)}
                      aria-expanded={filtersOpen}
                      // flex-wrap: the count used to be flex-shrink-0 beside the
                      // heading, so on a 375pt phone at large text it left the
                      // heading a column too narrow for a word ("entri / es").
                      // Now the count drops to its own line when the two do not fit.
                      className="w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-left min-h-[44px]"
                    >
                      <h2
                        className="xanga-title text-base sm:text-lg flex items-center gap-2"
                        style={{ color: 'var(--text-title)' }}
                      >
                        <Windows95MyComputer size={18} alt="" />
                        find old entries
                      </h2>
                      <span className="flex items-center gap-2 flex-shrink-0">
                        <span
                          className="text-xs title-bold"
                          aria-live="polite"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {feedCountText}
                        </span>
                        <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                          {filtersOpen ? '\u2303' : '\u2304'}
                        </span>
                      </span>
                    </button>

                    {filtersOpen && (
                      <>
                        <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                          search your archive by text, privacy, mood, music, or last edit
                        </p>
                        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
                          <Input
                            label="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="title, chapter, mood..."
                            icon={<Windows95Notepad size={16} alt="" />}
                            aria-label="Search entries"
                          />
                          <Select
                            label="visibility"
                            value={visibilityFilter}
                            onChange={(e) =>
                              setVisibilityFilter(e.target.value as VisibilityFilter)
                            }
                            options={[...VISIBILITY_FILTER_OPTIONS]}
                            aria-label="Filter by visibility"
                          />
                          <Select
                            label="music"
                            value={musicFilter}
                            onChange={(e) => setMusicFilter(e.target.value as MusicFilter)}
                            options={[...MUSIC_FILTER_OPTIONS]}
                            aria-label="Filter by music"
                          />
                          <Select
                            label="mood"
                            value={moodFilter}
                            onChange={(e) => setMoodFilter(e.target.value)}
                            placeholder="any mood"
                            options={moodOptions}
                            aria-label="Filter by mood"
                          />
                          <Select
                            label="sort"
                            value={sortFilter}
                            onChange={(e) => setSortFilter(e.target.value as SortFilter)}
                            options={[...SORT_FILTER_OPTIONS]}
                            aria-label="Sort entries"
                          />
                        </div>
                      </>
                    )}

                    {(filtersOpen || activeFeedFilters.length > 0) && (
                      <div className="mt-3 flex flex-col gap-2 text-xs">
                        {/* Bulk clears live inside the panel; the chips below stay
                          visible either way. Collapsed, three rows of
                          filter-management outweighed the one row of filters
                          they managed — and each chip already carries its own ×,
                          so nothing is lost by folding these away. */}
                        {filtersOpen && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <span style={{ color: 'var(--text-muted)' }}>
                              {activeFeedSummaryText}
                            </span>
                            {hasFeedFilters && (
                              <button
                                onClick={clearFeedFilters}
                                className="xanga-link text-xs min-h-[44px]"
                              >
                                ~ clear search + filters ~
                              </button>
                            )}
                            {(hasFeedFilters || chapterFilter) && (
                              <button
                                onClick={clearAllFilters}
                                className="xanga-link text-xs min-h-[44px]"
                              >
                                ~ reset everything ~
                              </button>
                            )}
                          </div>
                        )}

                        {/* `max-w-full` + `min-w-0` + `truncate` on the label below:
                          a chapter can be 100 characters with no spaces, and the
                          label embeds it as `chapter: <name>`. Without these the
                          pill grew past the viewport and forced the whole
                          *document* into horizontal scroll — the header, the
                          journal title and every card shifted left and were
                          clipped. The × stays outside the truncated span or it
                          gets ellipsed away with the text. */}
                        {activeFeedFilters.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {activeFeedFilters.map((filter) => (
                              <button
                                key={filter.key}
                                type="button"
                                onClick={() => clearSingleFeedFilter(filter.key)}
                                className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs title-bold transition min-h-[44px] max-w-full min-w-0"
                                style={{
                                  borderColor: 'var(--border-primary)',
                                  backgroundColor:
                                    'color-mix(in srgb, var(--bg-primary) 45%, var(--card-bg))',
                                  color: 'var(--text-body)',
                                }}
                                aria-label={`Clear filter ${filter.label}`}
                              >
                                <span className="truncate min-w-0">{filter.label}</span>
                                <span aria-hidden="true" className="flex-shrink-0">
                                  ×
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </motion.section>
                )}

                {posts.length === 0 ? (
                  <EmptyState onCreatePost={handleNewPost} />
                ) : visiblePosts.length === 0 && loadingArchive ? (
                  <div className="xanga-box p-6 text-center">
                    <p
                      className="text-sm"
                      style={{ color: 'var(--text-muted)', fontFamily: 'var(--title-font)' }}
                    >
                      ~ flipping thru ur older entries... ~
                    </p>
                  </div>
                ) : visiblePosts.length === 0 && archiveIncomplete ? (
                  // Stopped by an error part way. "nothing matches" would be a guess.
                  <div className="xanga-box p-6 text-center">
                    <p
                      className="text-xs"
                      role="alert"
                      style={{ color: 'var(--accent-secondary)', fontFamily: 'var(--title-font)' }}
                    >
                      ❌ {archiveError}
                    </p>
                    <button
                      onClick={() => void retryArchive()}
                      className="xanga-link text-xs mt-2 min-h-[44px]"
                    >
                      ~ try again ~
                    </button>
                  </div>
                ) : visiblePosts.length === 0 ? (
                  <div className="xanga-box p-6 text-center">
                    <p
                      className="text-sm"
                      style={{ color: 'var(--text-muted)', fontFamily: 'var(--title-font)' }}
                    >
                      {archiveEmptyStateText} ✨
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                      {chapterFilter && (
                        <button
                          onClick={() => setChapterFilter(null)}
                          className="xanga-link text-xs"
                        >
                          ~ clear chapter ~
                        </button>
                      )}
                      {hasFeedFilters && (
                        <button onClick={clearFeedFilters} className="xanga-link text-xs">
                          ~ clear search + filters ~
                        </button>
                      )}
                      <button onClick={clearAllFilters} className="xanga-link text-xs">
                        ~ show everything ~
                      </button>
                    </div>
                  </div>
                ) : (
                  <PostList
                    posts={visiblePosts}
                    onView={handleViewPost}
                    onReaction={handleReaction}
                    onChapterClick={handleChapterClick}
                    currentUserId={user?.id}
                    onLoadMore={retryArchive}
                    loadingMore={loadingMore}
                    hasMore={hasMore}
                    loadMoreError={archiveError}
                  />
                )}
              </main>
            </div>
          </div>
        )}

        {/* Post Modal */}
        {showModal && (
          <Suspense fallback={<LazyFallback />}>
            <PostModal
              post={selectedPost}
              mode={modalMode}
              onSave={handleSavePost}
              onClose={() => {
                setShowModal(false);
                composerClosed();
              }}
              draftUserId={user?.id ?? null}
              fetchFullPost={fetchPost}
              chapters={chapters}
              onDelete={handleDeletePost}
              onEdit={handleEditPost}
              isOwner={!!user && !!selectedPost && user.id === selectedPost.user_id}
              privateChapters={profile?.private_chapters ?? []}
              profileIsPublic={profile?.is_public ?? false}
            />
          </Suspense>
        )}

        {/* A profile with no display name is a new one: it gets the three-step
            setup, which cannot be dismissed. Everyone else edits in the modal. */}
        {needsProfileSetup && (
          <Suspense fallback={<LazyFallback />}>
            <ProfileSetup
              profile={profile}
              userId={user?.id}
              onSave={handleSaveProfile}
              onError={showError}
              requestedUsername={user.user_metadata['username'] as string | undefined}
            />
          </Suspense>
        )}

        {showProfileModal && !needsProfileSetup && (
          <Suspense fallback={<LazyFallback />}>
            <ProfileModal
              profile={profile}
              userId={user?.id}
              onSave={handleSaveProfile}
              onClose={() => setShowProfileModal(false)}
              onSuccess={success}
              onError={showError}
            />
          </Suspense>
        )}

        {/* Hidden while the journal is empty: EmptyState already offers
              "write ur first entry" as its whole point, and on a phone the
              floating button lands on top of that card — two controls doing the
              same job, one obscuring the other. Desktop has the room, but the
              duplication reads as clutter there too. */}
        {posts.length > 0 &&
          !needsProfileSetup &&
          !showModal &&
          !showProfileModal &&
          !showSettingsModal && (
            <button
              type="button"
              onClick={handleNewPost}
              className="lg:hidden fixed right-4 z-30 xanga-button flex items-center gap-2 px-4 py-3 shadow-lg"
              style={{ bottom: 'calc(1rem + var(--safe-area-bottom))' }}
              aria-label="Create a new entry"
            >
              <Windows95Notepad size={18} alt="" />
              <span>new entry</span>
            </button>
          )}

        {/* Settings Modal */}
        {showSettingsModal && (
          <Suspense fallback={<LazyFallback />}>
            <SettingsModal
              onClose={() => setShowSettingsModal(false)}
              onSuccess={success}
              onError={showError}
              onSignOut={signOut}
            />
          </Suspense>
        )}

        {/* Delete Confirmation Dialog */}
        {postToDelete && (
          <ConfirmDialog
            title="~ delete entry? ~"
            message={`r u sure u want 2 delete "${postToDelete.title}"? this can't b undone!`}
            confirmLabel="~ yes, delete ~"
            tone="danger"
            loading={deleteLoading}
            onConfirm={confirmDeletePost}
            onCancel={() => setPostToDelete(null)}
          />
        )}

        {chapterToPublish && (
          <ConfirmDialog
            title="~ this goes public ~"
            message={
              <div className="space-y-3 break-words">
                <p>
                  <em style={{ color: 'var(--text-subtitle)' }}>{chapterToPublish}</em> is a private
                  chapter, so none of its entries show up on ur public page.
                </p>
                <p>
                  making it public lets anyone who visits ur page read the ones that arent marked
                  private.
                </p>
              </div>
            }
            confirmLabel="~ yes, make it public ~"
            loading={chapterCheck !== null || chapterPrivacySaving}
            canCancelWhileLoading={!chapterPrivacySaving}
            onConfirm={confirmPublishChapter}
            onCancel={cancelPublishChapter}
          />
        )}

        {/* Toast Notifications */}
        {toastLayer}
        {newPasswordLayer}

        {/* Footer - very Xanga! */}
        <footer
          // Tighter above the footer while the feed shows: the feed already
          // ends in .feed-fab-clearance, and stacking this margin on top of it
          // left a blank band between the end of the feed and the footer.
          className={`${visiblePosts.length > 0 ? 'mt-2 lg:mt-12' : 'mt-6 sm:mt-12'} py-4 sm:py-6 border-t-2 border-dotted`}
          style={{ borderColor: 'var(--border-primary)', backgroundColor: 'var(--footer-bg)' }}
        >
          <div className="max-w-7xl mx-auto px-4 text-center space-y-3">
            {/* 88x31 pixel badges — the most iconic web 1.0 thing */}
            <div className="badge-row">
              <span className="pixel-badge badge-love">made w/ 💕</span>
              <span className="pixel-badge badge-xanga">y2k revival</span>
              <span className="pixel-badge badge-web2">web 2.0 ✓</span>
              <span className="pixel-badge badge-powered">♻ nostalgia</span>
              <span className="pixel-badge badge-800">800x600</span>
            </div>
            <div
              className="flex items-center justify-center gap-1.5 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>powered by</span>
              <Windows95MyComputer size={16} alt="" />
              <span className="xanga-subtitle">
                <span className="blink">✨</span> Retrowave Journal{' '}
                <span className="blink">✨</span>
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              © 2005-2026 My Journal • All rights reserved
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Made with <span style={{ color: 'var(--accent-primary)' }}>💕</span> and nostalgia
            </p>
            {emojiStyle !== 'native' && getEmojiAttribution() && (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {getEmojiAttribution()}
              </p>
            )}
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}

/**
 * MotionConfig wraps AppInner rather than living inside its main return.
 *
 * It used to sit inside that return, which meant it covered the signed-in feed
 * and nothing else: AuthModal, PublicProfileView, ModerationView and
 * AgeVerification are all top-level early returns *above* it, and all four run
 * Framer entrance animations. The global `prefers-reduced-motion` block in
 * index.css does not cover them — it neutralises `animation-duration` and
 * `transition-duration`, and Framer's initial/animate are JS-driven inline
 * style writes, not CSS animations. So a reader with Reduce Motion on still got
 * full motion on the first screen they ever see, and on any shared public page.
 *
 * All three reduced-motion layers existed; this one's scope was the gap.
 */
function App() {
  return (
    <MotionConfig reducedMotion="user">
      {/* Beside AppInner, not inside it: every top-level early return — auth
          wall, intro, public profile, moderation, age gate — would otherwise
          render before the curtain and flash underneath it. */}
      {/* Native only. It continues the iOS launch image, which the web does not
          have — there it held every page load, including a visitor's first
          look at a shared profile, behind ~1.25s of splash and a 470 KB image,
          and flashed classic pink before a dark-themed profile. */}
      {isNativePlatform && <SplashCurtain />}
      <AppInner />
    </MotionConfig>
  );
}

export default App;
