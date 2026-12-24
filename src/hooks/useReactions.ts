import { useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { toUserMessage, RATE_LIMIT_MESSAGES } from '../lib/errors';
import { withRetry } from '../lib/retry';
import { requireAuth } from '../lib/auth-guard';
import { hapticImpact } from '../lib/capacitor';

interface UseReactionsOptions {
  /**
   * Called BEFORE the server round-trip with the predicted new state.
   * Called AGAIN with opposite values on server error (rollback).
   */
  onOptimisticUpdate?: (postId: string, emoji: string, userId: string, wasActive: boolean) => void;
}

interface UseReactionsReturn {
  toggleReaction: (
    postId: string,
    emoji: string,
    currentUserReactions: string[]
  ) => Promise<{ error: string | null }>;
}

// Prevents rapid double-taps from firing competing insert + delete
// requests. 400ms covers iPhone's fast touch events.
const REACTION_COOLDOWN_MS = 400;

// Same words the composer uses for an entry that vanished mid-edit.
const ENTRY_GONE_MESSAGE = '~ that entry is gone ~';

/**
 * True only when the entry is known to be gone: the lookup succeeded and found
 * no row (posts' SELECT policy shows your own entries). Any doubt — offline, an
 * error — is false, so the caller falls back to the rate-limit message.
 */
async function entryIsGone(postId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('posts')
      .select('id')
      .eq('id', postId)
      .maybeSingle();
    return !error && !data;
  } catch {
    return false;
  }
}

export function useReactions(options: UseReactionsOptions = {}): UseReactionsReturn {
  const { onOptimisticUpdate } = options;

  // Both keyed by "postId:emoji" — one guard per post+emoji combination.
  const inFlightRef = useRef<Set<string>>(new Set());
  const cooldownRef = useRef<Map<string, number>>(new Map());

  const toggleReaction = useCallback(
    async (
      postId: string,
      emoji: string,
      currentUserReactions: string[]
    ): Promise<{ error: string | null }> => {
      const key = `${postId}:${emoji}`;

      if (inFlightRef.current.has(key)) {
        return { error: null };
      }

      const lastTime = cooldownRef.current.get(key);
      if (lastTime && Date.now() - lastTime < REACTION_COOLDOWN_MS) {
        return { error: null };
      }

      const wasActive = currentUserReactions.includes(emoji);

      const auth = await requireAuth();
      if (auth.error) return { error: auth.error };
      // Safe assertion: discriminated union guarantees user is non-null when error is null
      const user = auth.user!;

      // Mark in-flight and record timestamp before any work
      inFlightRef.current.add(key);
      cooldownRef.current.set(key, Date.now());

      onOptimisticUpdate?.(postId, emoji, user.id, wasActive);
      void hapticImpact();

      try {
        if (wasActive) {
          const { error } = await withRetry(async () =>
            supabase
              .from('post_reactions')
              .delete()
              .eq('post_id', postId)
              .eq('user_id', user.id)
              .eq('reaction_type', emoji)
          );
          if (error) throw error;
        } else {
          const { error } = await withRetry(async () =>
            supabase.from('post_reactions').insert({
              post_id: postId,
              user_id: user.id,
              reaction_type: emoji,
            })
          );
          // 23505: already saved, by a try whose reply was lost or on another
          // device. That is what was asked for, not a failure (finding 148).
          if (error && error.code !== '23505') throw error;
        }

        return { error: null };
      } catch (err) {
        // Rollback: apply the opposite operation
        onOptimisticUpdate?.(postId, emoji, user.id, !wasActive);
        // An insert refused by RLS is the per-minute limit (finding 114) — or
        // an entry deleted elsewhere (another device, another tab) that this
        // feed still shows: can_react_to_post is false for a missing entry, and
        // RLS runs before the foreign key, so that is a 42501 too (finding
        // 120). Look before blaming the limit. The app only reacts to your own
        // entries; revisit if reactions ever reach other people's pages.
        if (!wasActive && (err as { code?: string })?.code === '42501') {
          return {
            error: (await entryIsGone(postId)) ? ENTRY_GONE_MESSAGE : RATE_LIMIT_MESSAGES.reactions,
          };
        }
        return { error: toUserMessage(err) };
      } finally {
        inFlightRef.current.delete(key);
      }
    },
    [onOptimisticUpdate]
  );

  return { toggleReaction };
}
