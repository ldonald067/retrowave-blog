import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { toUserMessage } from '../lib/errors';
import { withRetry } from '../lib/retry';
import type { Post } from '../types/post';

// Entries run to 50,000 characters, so a batch is at most about 1 MB.
const BATCH_SIZE = 20;
const NO_TEXTS: ReadonlyMap<string, string> = new Map();

// The edit time is part of the key, so an entry edited since is fetched again.
const keyOf = (post: Post) => `${post.id}@${post.updated_at}`;

interface UseFullEntryTextReturn {
  /** The whole entry once it is here, the feed's excerpt until then. */
  textOf: (post: Post) => string;
  /** Some entries are still known by their excerpt only. */
  incomplete: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * The full text of entries the feed holds as excerpts, for search. The feed RPC
 * cuts `content` at 500 characters, so a word further in was never found.
 *
 * The matching stays on the device: what someone searches a private journal for
 * is not sent anywhere.
 */
export function useFullEntryText(
  posts: Post[],
  enabled: boolean,
  userId: string | null
): UseFullEntryTextReturn {
  const [texts, setTexts] = useState(NO_TEXTS);
  const [error, setError] = useState<string | null>(null);

  // One person's entries don't stay in memory for the next to sign in.
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId);
    setTexts(NO_TEXTS);
  }
  // The next search starts clean instead of on the last one's failure.
  if (!enabled && error) setError(null);

  const missing = useMemo(
    () =>
      enabled
        ? posts
            .filter((post) => post.content_truncated)
            .map(keyOf)
            .filter((key) => !texts.has(key))
        : [],
    [posts, enabled, texts]
  );

  // A string, so a reaction or a new `posts` array doesn't restart the request.
  const batch = missing.slice(0, BATCH_SIZE).join(',');
  useEffect(() => {
    if (!batch || error) return;
    let cancelled = false;
    const keys = batch.split(',');
    const idOf = (key: string) => key.slice(0, key.indexOf('@'));

    void (async () => {
      try {
        const { data, error: queryError } = await withRetry(async () =>
          supabase.from('posts').select('id, content').retry(false).in('id', keys.map(idOf))
        );
        if (queryError) throw queryError;
        if (cancelled) return;
        const byId = new Map(data.map((row) => [row.id, row.content]));
        // An entry deleted elsewhere has no row. It is recorded as empty, or it
        // would be asked for again forever.
        setTexts((prev) => {
          const next = new Map(prev);
          for (const key of keys) next.set(key, byId.get(idOf(key)) ?? '');
          return next;
        });
      } catch (err) {
        if (!cancelled) setError(toUserMessage(err));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [batch, error, userId]);

  const textOf = useCallback((post: Post) => texts.get(keyOf(post)) || post.content, [texts]);
  const retry = useCallback(() => setError(null), []);

  return { textOf, incomplete: missing.length > 0, error, retry };
}
