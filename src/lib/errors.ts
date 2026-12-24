/**
 * Error message mapping — converts raw Supabase/PostgREST/GoTrue errors
 * to user-safe messages. No internal schema details are ever exposed.
 *
 * USAGE:
 *   import { toUserMessage } from '../lib/errors';
 *   catch (err) { return { error: toUserMessage(err) }; }
 */

interface SupabaseError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

// PostgREST error codes → user-safe messages.
// Also used by retry.ts to determine non-retryable errors.
export const POSTGREST_CODES: Record<string, string> = {
  PGRST116: 'The requested record was not found.',
  PGRST301: 'You do not have permission to perform this action.',
  '42501': 'You do not have permission to perform this action.',
  '23505': 'This record already exists.',
  '23503': 'This action references a record that does not exist.',
  '23514': 'The data you submitted does not meet requirements.',
  '22P02': 'Invalid data format.',
};

// Limits enforced by RLS reach the client as a bare 42501, which the code map
// reads as "You do not have permission" (finding 114). A caller that knows the
// limit is the only check its insert can fail maps 42501 to one of these. The
// numbers are prod's: posts' RESTRICTIVE "Rate limit post creation" and the
// post_reactions INSERT policy.
export const RATE_LIMIT_MESSAGES = {
  posts: "You've written 10 entries in the last hour. Try again in a little while.",
  reactions: "You're reacting too fast. Wait a minute and try again.",
} as const;

// GoTrue / Auth message fragments → safe messages
const AUTH_MESSAGE_MAP: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'Incorrect email or password.'],
  [/email not confirmed/i, 'Please verify your email before signing in.'],
  [/user already registered/i, 'An account with this email already exists.'],
  [/password should be at least/i, 'Your password is too short.'],
  // Supabase refuses a new password equal to the current one (same_password).
  // It keeps no history beyond that. Without this it read "Something went wrong".
  [
    /different from the old password/i,
    'Your new password must be different from your current one.',
  ],
  [/jwt expired/i, 'Your session has expired. Please sign in again.'],
  [/invalid jwt/i, 'Your session is invalid. Please sign in again.'],
  [/rate limit/i, 'Too many requests. Please wait a moment and try again.'],
  // report_public_post raises this (P0001, which the code map does not know)
  // for two limits: a signed-in reporter's 20 an hour, and signed-out reports
  // on one entry. No number, since it is not always the caller's own count
  // (finding 114).
  [/too many reports/i, 'Too many reports right now. Please try again in a little while.'],
  // Supabase's per-address email throttle (60s). It does not say "rate limit",
  // so it used to fall through to "Something went wrong".
  [/only request this after/i, 'Please wait a moment before asking for another email.'],
  // hook_before_user_created (finding 72). The app validates first, so this
  // only shows if the two rules ever drift apart.
  [/usernames are 3-30 lowercase/i, "That username isn't allowed. Try another one."],
  [/network/i, 'Network error. Please check your connection.'],
  [/failed to fetch/i, 'Could not reach the server. Please check your connection.'],
  [/row-level security/i, 'You do not have permission to perform this action.'],
  [/violates.*constraint/i, 'The data you submitted does not meet requirements.'],
  // Deliberately vague — don't leak that the backend is a relational database.
  [/relation.*does not exist/i, 'Something went wrong. Please contact support.'],
  [
    /anonymous sign-ins are disabled/i,
    'Anonymous sign-ins are disabled. Enable them in your Supabase project settings.',
  ],
];

// hold_hidden_entry() and hold_hidden_page() raise these as 42501 when an author
// tries to publish something a moderator hid.
const HIDDEN_BY_MODERATION: Record<string, string> = {
  entry:
    'This entry was hidden after a report, so it has to stay private. Questions? support@retrowaveblog.com',
  page: 'Your page was hidden after a report, so it has to stay private. Questions? support@retrowaveblog.com',
};

/** `toUserMessage`'s catch-all. A caller with its own in-voice line shows that instead. */
export const FALLBACK_ERROR_MESSAGE = 'Something went wrong. Please try again.';

// guard_username_change() raises `username_cooldown:<when>` as a
// check_violation. Without this it would be mapped by its code alone, to "The
// data you submitted does not meet requirements." — which says nothing about
// the one fact the person needs, the date.
//
// <when> is a full UTC timestamp since finding 74. It used to be a bare UTC
// calendar date, read here as a local one: a day early east of UTC. The bare
// form is still parsed, as a local day, for a database without that fix.
const USERNAME_COOLDOWN_PATTERN = /username_cooldown:(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}:\d{2}Z)?/;

function usernameCooldownMessage(raw: string): string | null {
  const match = USERNAME_COOLDOWN_PATTERN.exec(raw);
  if (!match) return null;
  const when = match[4]
    ? new Date(`${match[1]}-${match[2]}-${match[3]}${match[4]}`)
    : // Built from the parts: `new Date('2026-10-20')` is UTC midnight, which
      // reads as the day before in every timezone west of Greenwich.
      new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(when.getTime())) return null;
  const label = when.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  return `You can change your username again on ${label}.`;
}

function rawMessageOf(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  return (err as SupabaseError)?.message ?? '';
}

function classifyMessage(msg: string): string {
  for (const [pattern, safe] of AUTH_MESSAGE_MAP) {
    if (pattern.test(msg)) return safe;
  }
  return FALLBACK_ERROR_MESSAGE;
}

/**
 * Returns a user-safe error message from any thrown value.
 * Raw Postgres/PostgREST/GoTrue messages are never passed through.
 */
export function toUserMessage(err: unknown): string {
  if (!err) return FALLBACK_ERROR_MESSAGE;

  // Ahead of the code map: these say something their code alone does not.
  const cooldown = usernameCooldownMessage(rawMessageOf(err));
  if (cooldown) return cooldown;
  const hidden = /hidden_by_moderation:(\w+)/.exec(rawMessageOf(err));
  if (hidden) return HIDDEN_BY_MODERATION[hidden[1]!] ?? FALLBACK_ERROR_MESSAGE;

  let message: string;

  if (typeof err === 'string') {
    message = classifyMessage(err);
  } else if (err instanceof Error) {
    message = classifyMessage(err.message);
  } else {
    const supaErr = err as SupabaseError;
    if (supaErr.code) {
      const mapped = POSTGREST_CODES[supaErr.code];
      message =
        mapped ?? (supaErr.message ? classifyMessage(supaErr.message) : FALLBACK_ERROR_MESSAGE);
    } else if (supaErr.message) {
      message = classifyMessage(supaErr.message);
    } else {
      message = FALLBACK_ERROR_MESSAGE;
    }
  }

  // Append offline hint for network-flavored errors
  if (
    typeof navigator !== 'undefined' &&
    !navigator.onLine &&
    /network|connection|reach|server/i.test(message)
  ) {
    message += ' You appear to be offline.';
  }

  return message;
}
