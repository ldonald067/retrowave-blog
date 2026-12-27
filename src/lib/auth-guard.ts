/**
 * Shared auth guard — eliminates duplicated getSession() + null-check patterns
 * that were copy-pasted across usePosts, useReactions, useBlocks, and App.tsx.
 *
 * USAGE:
 *   const { user, error } = await requireAuth();
 *   if (error) return { error };
 */
import { withTimeLimit } from './retry';
import { supabase } from './supabase';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';

type AuthResult = { user: User; error: null } | { user: null; error: string };

const UNREACHABLE = 'Could not reach the server. Please check your connection.';

export async function requireAuth(): Promise<AuthResult> {
  // Renewing a session asks the server, and a stall there would hold every caller.
  // Returned, not thrown: not every caller catches.
  const answer = await withTimeLimit(() => supabase.auth.getSession()).catch(() => null);
  if (!answer) return { user: null, error: UNREACHABLE };
  const {
    data: { session },
    error,
  } = answer;
  // The session is still there; it just could not be renewed (finding 153).
  if (isAuthRetryableFetchError(error)) return { user: null, error: UNREACHABLE };
  if (!session?.user) {
    return { user: null, error: 'You must be logged in to do that.' };
  }
  return { user: session.user, error: null };
}
