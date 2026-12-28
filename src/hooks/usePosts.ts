import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { toUserMessage, RATE_LIMIT_MESSAGES } from '../lib/errors';
import { withRetry, withTimeLimit } from '../lib/retry';
import { requireAuth } from '../lib/auth-guard';
import { postsCache } from '../lib/cache';
import { validatePostInput, validateEmbeddedLinks, firstValidationError } from '../lib/validation';
import type { Post, CreatePostInput } from '../types/post';

const PAGE_SIZE = 20;

function cacheKey(userId: string, cursor: string | null): string {
  return `${userId}:${cursor ?? 'initial'}`;
}

function normalizePost(post: Post): Post {
  return {
    ...post,
    reactions: post.reactions ?? {},
    user_reactions: post.user_reactions ?? [],
  };
}

/** A new entry that was sent and got no answer, so it may have been saved. */
interface UnansweredEntry {
  /** Known once a later try has found it in the journal. */
  id?: string;
  title: string;
  content: string;
  /** The newest entry's created_at when it was sent: the server's clock, not this device's. */
  after: string | null;
  /** The composer it was written in is closed. */
  closed: boolean;
}

interface UsePostsReturn {
  posts: Post[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  /** Error from pagination, shown inline instead of replacing the full screen. */
  loadMoreError: string | null;
  /**
   * How many entries the user has, loaded or not. Fetched only when the first
   * page is not the whole journal; null while unknown.
   */
  totalCount: number | null;
  createPost: (post: CreatePostInput) => Promise<{ data: Post | null; error: string | null }>;
  updatePost: (
    id: string,
    updates: Partial<CreatePostInput>
  ) => Promise<{ data: Post | null; error: string | null }>;
  deletePost: (id: string) => Promise<{ error: string | null }>;
  /** Call when the composer closes: an entry that got no answer may be in the journal. */
  composerClosed: () => void;
  loadMore: () => Promise<void>;
  refetch: () => Promise<void>;
  /** Optimistically update reactions for a single post without a server round trip. */
  applyOptimisticReaction: (
    postId: string,
    emoji: string,
    userId: string,
    wasActive: boolean
  ) => void;
  /** Fetch a single post with full content for view/edit modes. */
  fetchPost: (postId: string) => Promise<Post | null>;
}

export function usePosts(currentUserId: string | null): UsePostsReturn {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  const cursorRef = useRef<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const loadingMoreRef = useRef<boolean>(false);
  const unansweredRef = useRef<UnansweredEntry | null>(null);
  const postsRef = useRef<Post[]>(posts);
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  const resetPostsState = useCallback((): void => {
    unansweredRef.current = null;
    setPosts([]);
    setError(null);
    setLoadMoreError(null);
    setLoadingMore(false);
    setHasMore(false);
    setTotalCount(null);
    cursorRef.current = null;
    loadingMoreRef.current = false;
  }, []);

  const fetchTotalCount = useCallback(async (): Promise<void> => {
    if (!currentUserId) return;
    const requestedUserId = currentUserId;
    try {
      const { count, error: countError } = await withRetry(async () =>
        supabase
          .from('posts')
          .select('id', { count: 'exact', head: true })
          .retry(false)
          .eq('user_id', requestedUserId)
      );
      if (countError) throw countError;
      if (activeUserIdRef.current === requestedUserId) setTotalCount(count);
    } catch (err) {
      // Only a label depends on it, and the label has a "20+" form.
      console.warn('[usePosts] entry count failed:', toUserMessage(err));
    }
  }, [currentUserId]);

  const fetchPage = useCallback(
    async (cursor: string | null, append: boolean): Promise<void> => {
      if (!currentUserId) {
        resetPostsState();
        return;
      }

      if (activeUserIdRef.current !== currentUserId) return;

      const key = cacheKey(currentUserId, cursor);
      const cached = postsCache.get(key) as Post[] | undefined;
      if (cached) {
        if (activeUserIdRef.current !== currentUserId) return;
        if (append) {
          setPosts((prev) => [...prev, ...cached]);
        } else {
          setPosts(cached);
        }
        if (cached.length >= PAGE_SIZE) {
          cursorRef.current = cached[cached.length - 1]!.created_at;
          setHasMore(true);
          if (!append) void fetchTotalCount();
        } else {
          setHasMore(false);
        }
        return;
      }

      const { data, error: rpcError } = await withRetry(async () =>
        supabase.rpc('get_posts_with_reactions', {
          p_cursor: cursor,
          p_limit: PAGE_SIZE,
        })
      );

      if (rpcError) throw rpcError;
      if (activeUserIdRef.current !== currentUserId) return;

      const page = ((data as Post[]) ?? []).map(normalizePost);
      postsCache.set(key, page);

      if (page.length > 0) {
        cursorRef.current = page[page.length - 1]!.created_at;
      }
      setHasMore(page.length >= PAGE_SIZE);
      if (!append && page.length >= PAGE_SIZE) void fetchTotalCount();

      if (append) {
        setPosts((prev) => [...prev, ...page]);
      } else {
        setPosts(page);
      }
    },
    [currentUserId, fetchTotalCount, resetPostsState]
  );

  useEffect(() => {
    let cancelled = false;

    const loadInitialPage = async (): Promise<void> => {
      if (activeUserIdRef.current !== currentUserId) {
        postsCache.invalidateAll();
        activeUserIdRef.current = currentUserId;
        resetPostsState();
      }

      if (!currentUserId) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        setLoadMoreError(null);
        cursorRef.current = null;
        loadingMoreRef.current = false;
        setLoadingMore(false);
        setHasMore(true);
        await fetchPage(null, false);
      } catch (err) {
        if (!cancelled && activeUserIdRef.current === currentUserId) {
          setError(toUserMessage(err));
        }
      } finally {
        if (!cancelled && activeUserIdRef.current === currentUserId) {
          setLoading(false);
        }
      }
    };

    void loadInitialPage();

    return () => {
      cancelled = true;
    };
  }, [currentUserId, fetchPage, resetPostsState]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!currentUserId || loadingMoreRef.current || !hasMore) return;

    loadingMoreRef.current = true;
    setLoadMoreError(null);

    try {
      setLoadingMore(true);
      await fetchPage(cursorRef.current, true);
    } catch (err) {
      setLoadMoreError(toUserMessage(err));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [currentUserId, fetchPage, hasMore]);

  const refetch = useCallback(async (): Promise<void> => {
    postsCache.invalidateAll();

    if (!currentUserId) {
      resetPostsState();
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setLoadMoreError(null);
      cursorRef.current = null;
      setHasMore(true);
      await fetchPage(null, false);
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, [currentUserId, fetchPage, resetPostsState]);

  const applyOptimisticReaction = useCallback(
    (postId: string, emoji: string, _userId: string, wasActive: boolean): void => {
      setPosts((prev) =>
        prev.map((post) => {
          if (post.id !== postId) return post;
          const currentCount = post.reactions?.[emoji] ?? 0;
          const newReactions = {
            ...post.reactions,
            [emoji]: wasActive ? Math.max(0, currentCount - 1) : currentCount + 1,
          };
          if (newReactions[emoji] === 0) delete newReactions[emoji];

          const currentUserReactions = post.user_reactions ?? [];
          const newUserReactions = wasActive
            ? currentUserReactions.filter((reaction) => reaction !== emoji)
            : [...currentUserReactions, emoji];

          return {
            ...post,
            reactions: newReactions,
            user_reactions: newUserReactions,
          };
        })
      );
      postsCache.invalidateAll();
    },
    []
  );

  /** The id of the entry the last try left behind, if this is the same entry. */
  const findUnanswered = useCallback(
    async (userId: string, post: CreatePostInput, signal: AbortSignal): Promise<string | null> => {
      const sent = unansweredRef.current;
      const isSent = (entry: { title: string; content: string }) =>
        entry.title === sent?.title && entry.content === sent.content;
      // In the same composer it is the same entry, however it was edited since. In a
      // new one only the same text is: anything else must not overwrite it.
      if (!sent || (sent.closed && !isSent(post))) return null;

      let query = supabase.from('posts').select('id, title, content').eq('user_id', userId);
      if (sent.after) query = query.gt('created_at', sent.after);
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(5)
        .retry(false)
        .abortSignal(signal);
      if (error) throw error;
      // By id once it has been found: a second lost save may have changed its text.
      return data.find((entry) => (sent.id ? entry.id === sent.id : isSent(entry)))?.id ?? null;
    },
    []
  );

  const createPost = useCallback(
    async (post: CreatePostInput): Promise<{ data: Post | null; error: string | null }> => {
      const firstError = firstValidationError(validatePostInput(post));
      if (firstError) return { data: null, error: firstError };
      if (post.embedded_links != null) {
        const linkError = validateEmbeddedLinks(post.embedded_links);
        if (linkError) return { data: null, error: linkError };
      }

      try {
        const auth = await requireAuth();
        if (auth.error) return { data: null, error: auth.error };
        const user = auth.user!;

        // Not retried: an insert whose response was lost may have committed, and a
        // retry would post the entry twice. When the person tries again, the entry
        // is looked for first and brought up to date if it is there.
        const postData = await withTimeLimit(async (signal): Promise<Post> => {
          const landedId = await findUnanswered(user.id, post, signal);
          if (landedId) {
            unansweredRef.current = {
              id: landedId,
              title: post.title,
              content: post.content,
              after: unansweredRef.current?.after ?? null,
              closed: false,
            };
            const { data, error } = await supabase
              .from('posts')
              .update(post)
              .eq('id', landedId)
              .eq('user_id', user.id)
              .select()
              .abortSignal(signal)
              .single();
            if (error) throw error;
            return data;
          }

          unansweredRef.current = {
            title: post.title,
            content: post.content,
            after: unansweredRef.current?.after ?? postsRef.current[0]?.created_at ?? null,
            closed: false,
          };
          const { data, error, status } = await supabase
            .from('posts')
            .insert([{ ...post, user_id: user.id }])
            .select()
            .abortSignal(signal)
            .single();
          // A 4xx is the server refusing it. Anything else could have saved it.
          if (status >= 400 && status < 500) unansweredRef.current = null;
          if (error) throw error;
          return data;
        });
        unansweredRef.current = null;

        if (postData) {
          postsCache.invalidateAll();
          const enrichedPost: Post = {
            ...postData,
            reactions: {},
            user_reactions: [],
            content_truncated: false,
            profile_display_name: null,
            profile_avatar_url: null,
          };
          // A refreshed feed can already have one that was found again.
          const listed = postsRef.current.some(({ id }) => id === postData.id);
          setPosts((prev) => [enrichedPost, ...prev.filter(({ id }) => id !== postData.id)]);
          if (!listed) setTotalCount((prev) => (prev === null ? null : prev + 1));
        }
        return { data: postData, error: null };
      } catch (err) {
        // An own entry passes "Users can create posts" (user_id is ours), so
        // the only INSERT check left to fail is the hourly limit (finding 114).
        if ((err as { code?: string })?.code === '42501') {
          return { data: null, error: RATE_LIMIT_MESSAGES.posts };
        }
        return { data: null, error: toUserMessage(err) };
      }
    },
    [findUnanswered]
  );

  /**
   * Adds what is new at the top of the feed and leaves the rest where it is.
   * Starting over from page one dropped the older pages, and one still loading
   * then landed after page one with the pages between them missing.
   */
  const showNewest = useCallback(async (): Promise<void> => {
    if (postsRef.current.length === 0) return fetchPage(null, false);
    const requestedUserId = activeUserIdRef.current;
    const { data, error } = await withRetry(async () =>
      supabase.rpc('get_posts_with_reactions', { p_cursor: null, p_limit: PAGE_SIZE })
    );
    if (error) throw error;
    if (!requestedUserId || activeUserIdRef.current !== requestedUserId) return;

    const newest = ((data as Post[]) ?? []).map(normalizePost);
    const firstListed = newest.findIndex(({ id }) => postsRef.current.some((p) => p.id === id));
    if (firstListed < 0) return fetchPage(null, false);
    const added = newest.slice(0, firstListed);
    setPosts((prev) => [
      ...added.filter(({ id }) => !prev.some((post) => post.id === id)),
      ...prev.map((post) => newest.find(({ id }) => id === post.id) ?? post),
    ]);
    setTotalCount((prev) => (prev === null ? null : prev + added.length));
  }, [fetchPage]);

  const composerClosed = useCallback((): void => {
    if (!unansweredRef.current || unansweredRef.current.closed) return;
    unansweredRef.current.closed = true;
    postsCache.invalidateAll();
    // Quietly: with no connection the feed keeps what it shows.
    showNewest().catch(() => {});
  }, [showNewest]);

  const updatePost = useCallback(
    async (
      id: string,
      updates: Partial<CreatePostInput>
    ): Promise<{ data: Post | null; error: string | null }> => {
      const auth = await requireAuth();
      if (auth.error) return { data: null, error: auth.error };
      const user = auth.user!;

      const firstError = firstValidationError(validatePostInput(updates));
      if (firstError) return { data: null, error: firstError };
      if (updates.embedded_links != null) {
        const linkError = validateEmbeddedLinks(updates.embedded_links);
        if (linkError) return { data: null, error: linkError };
      }

      try {
        const { data, error } = await withTimeLimit((signal) =>
          withRetry(async () =>
            supabase
              .from('posts')
              .update(updates)
              .eq('id', id)
              .eq('user_id', user.id)
              .select()
              .abortSignal(signal)
              .single()
          )
        );

        if (error) throw error;
        const postData = data as Post;

        if (postData) {
          postsCache.invalidateAll();
          setPosts((prev) =>
            prev.map((post) =>
              post.id === id ? { ...post, ...postData, content_truncated: false } : post
            )
          );
        }
        return { data: postData, error: null };
      } catch (err) {
        return { data: null, error: toUserMessage(err) };
      }
    },
    []
  );

  const deletePost = useCallback(async (id: string): Promise<{ error: string | null }> => {
    try {
      const auth = await requireAuth();
      if (auth.error) return { error: auth.error };
      const user = auth.user!;

      // The "delete entry?" dialog stays shut until this ends. Trying again is safe:
      // deleting an entry that is already gone succeeds.
      const { error } = await withTimeLimit((signal) =>
        withRetry(async () =>
          supabase.from('posts').delete().eq('id', id).eq('user_id', user.id).abortSignal(signal)
        )
      );
      if (error) throw error;
      postsCache.invalidateAll();
      setPosts((prev) => prev.filter((post) => post.id !== id));
      setTotalCount((prev) => (prev === null ? null : prev - 1));
      return { error: null };
    } catch (err) {
      return { error: toUserMessage(err) };
    }
  }, []);

  const fetchPost = useCallback(
    async (postId: string): Promise<Post | null> => {
      if (!currentUserId) return null;
      const requestedUserId = currentUserId;

      try {
        const { data, error: rpcError } = await withRetry(async () =>
          supabase.rpc('get_post_by_id', {
            p_post_id: postId,
          })
        );

        if (rpcError) throw rpcError;
        if (activeUserIdRef.current !== requestedUserId) return null;

        const rows = (data as Post[]) ?? [];
        if (rows.length === 0) return null;

        return normalizePost(rows[0]!);
      } catch (err) {
        console.error('Error fetching post:', toUserMessage(err));
        return null;
      }
    },
    [currentUserId]
  );

  return {
    posts,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMoreError,
    totalCount,
    createPost,
    updatePost,
    deletePost,
    composerClosed,
    loadMore,
    refetch,
    applyOptimisticReaction,
    fetchPost,
  };
}
