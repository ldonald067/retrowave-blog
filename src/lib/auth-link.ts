/**
 * Whose account a sign-in link opens, and whether that is someone else's.
 *
 * A link carries a whole session in its URL, and it used to replace whoever was
 * signed in without a word. Someone could send a link to their OWN account, and
 * the person who opened it would go on writing private entries into a journal
 * the sender can read. Now a link for a different account waits for a yes.
 *
 * It cannot help someone who is signed out: a real magic link opened on a new
 * device looks exactly the same.
 */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
// The same fallback as supabase.ts.
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string;
const { hostname } = new URL(SUPABASE_URL);

/** Where supabase-js keeps the session. Its own default, spelled out so this file can read it. */
export const AUTH_STORAGE_KEY = `sb-${hostname.split('.')[0]}-auth-token`;

/** The account id a token CLAIMS. Nothing has checked it; see `fetchLinkOwner`. */
function claimedAccountId(accessToken: string): string | null {
  try {
    const payload = accessToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(payload)) as { sub?: unknown };
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

/**
 * Web only, and synchronous because supabase-js asks before it has loaded
 * anything: is someone signed in on this browser who is not the link's owner?
 *
 * A forged claim gains nothing. "Same account" leaves the link to supabase-js,
 * which has the server check a URL's token before using it.
 */
export function linkSwitchesStoredAccount(accessToken: string | null | undefined): boolean {
  if (!accessToken) return false;
  try {
    const stored = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? 'null') as {
      user?: { id?: string };
    } | null;
    return Boolean(stored?.user?.id) && stored?.user?.id !== claimedAccountId(accessToken);
  } catch {
    return false;
  }
}

/**
 * Who a link really belongs to, according to the server. Null if the token is
 * expired, revoked or made up; throws when the server cannot say.
 *
 * Reading the token is not enough before `setSession`: given an EXPIRED token it
 * uses the refresh token without checking the first one at all, so a link could
 * carry the reader's own id on the outside and another account inside.
 *
 * A plain fetch because `supabase.auth.getUser(jwt)` signs the current person
 * out when the token it was given belongs to an ended session.
 */
export async function fetchLinkOwner(
  accessToken: string
): Promise<{ id: string; email: string | null } | null> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (res.status >= 500 || res.status === 429) throw new Error(`link check failed: ${res.status}`);
  if (!res.ok) return null;
  const user = (await res.json()) as { id: string; email?: string };
  return { id: user.id, email: user.email || null };
}
