/**
 * Auth email callbacks — confirmation, magic link, and password recovery.
 *
 * Every one of these links is an https URL to the site, on every platform. See
 * authRedirectTo for why, including on iOS where a deep link seems obviously
 * better and is not.
 *
 * The rest of this module exists for links that DO carry tokens into the app:
 * `initCapacitor` forwards an incoming deep link's fragment to
 * `window.location.hash`, and `consumeAuthCallback` turns that into a session.
 * That path is dormant while emails point at https, and is what a Universal
 * Link will use once Apple enrolment allows one.
 *
 * The reason it cannot simply be left to Supabase: `detectSessionInUrl` (on by
 * default) only reads the URL when the client is constructed. On the web that
 * is enough — the browser navigates to the callback and the client is built
 * afterwards. On native the app is already running when a deep link arrives, so
 * the tokens turn up long after that single check and must be picked up by hand.
 */
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { isNativePlatform } from './capacitor';
import { fetchLinkOwner, linkSwitchesStoredAccount } from './auth-link';
import { SITE_URL } from './constants';

/**
 * Where a confirmation, magic or recovery link should send the user back to.
 *
 * Always an https URL, including on native — and this is the second time that
 * decision has had to be made, so the reasoning is worth keeping.
 *
 * Pointing native links at `com.retrowave.journal://` did put the session
 * straight into the app, but only when the email was opened *on the phone
 * running it*. Opened anywhere else — a laptop, which is where most people read
 * email — the browser is handed a scheme it cannot resolve and the link does
 * nothing at all. Not an error, not a fallback: a blank page. It cost a signup
 * confirmation and then a password reset before it was taken seriously.
 *
 * An https link degrades instead of dying: it works in any browser on any
 * device, and the person finishes on the website and signs into the app after.
 * Less magical, never dead. Universal Links are the real answer — the same
 * https URL opening the app when it is installed — and they build on this
 * rather than replacing it, but they need an Associated Domains entitlement and
 * an apple-app-site-association file, both blocked on Apple enrolment.
 *
 * `consumeAuthCallback` still handles token-bearing deep links, since that is
 * exactly what a Universal Link will deliver once it exists.
 *
 * Web uses the live origin so localhost stays on localhost during development;
 * note the allow-list holds only `https://retrowaveblog.com/**` and the app
 * scheme, so a local signup still redirects to production until the dev origin
 * is added to it.
 */
export function authRedirectTo(): string {
  return isNativePlatform ? SITE_URL : window.location.origin;
}

/** `none` means the hash was an ordinary route, not a callback. */
type AuthCallbackResult =
  | { status: 'none' }
  | { status: 'signed-in' }
  | { status: 'recovery' }
  /** For a different account than the one signed in. Held until the person decides. */
  | { status: 'held' }
  | { status: 'error'; message: string };

/** Event carrying a failed callback to whatever is rendering the UI. */
export const AUTH_CALLBACK_ERROR = 'auth-callback-error';

/** Event announcing that a recovery link opened and a new password is due. */
export const AUTH_PASSWORD_RECOVERY = 'auth-password-recovery';

/**
 * A link that cannot be spent again is the common case here, not an anomaly:
 * confirmation links are single-use and time-limited, so the second tap on one
 * is ordinary user behaviour and deserves an explanation rather than silence.
 */
// "A newer email replaced it" is the case people do not guess: every resend
// retires the links before it (GoTrue replaces the token), so the first email
// in the inbox stops working the moment a second is sent.
const EXPIRED =
  "that link doesn't work anymore ~ it expired, was already used, or a newer email replaced it. use the newest one";
const FAILED = 'could not finish signing u in ~ please try again';

/**
 * A failed callback waiting for the UI.
 *
 * initAuthCallback runs in main.tsx before React renders, and an error hash is
 * read synchronously, so its event fired before App's listener existed and was
 * simply lost. The message is kept here until App takes it on mount.
 */
let pendingError: string | null = null;

/** The failed-callback message nobody has shown yet, if any. Clears it. */
export function takePendingAuthCallbackError(): string | null {
  const message = pendingError;
  pendingError = null;
  return message;
}

function announceError(message: string): void {
  pendingError = message;
  window.dispatchEvent(new CustomEvent(AUTH_CALLBACK_ERROR, { detail: message }));
}

interface CallbackTokens {
  access_token: string;
  refresh_token: string;
  type: string | null;
}

/**
 * A link for another account, waiting for a yes. Kept here rather than sent in
 * an event for the same reason as `pendingError`, and because it holds tokens.
 */
let heldLink: { tokens: CallbackTokens; email: string | null } | null = null;
const heldLinkListeners = new Set<() => void>();

function setHeldLink(next: typeof heldLink): void {
  heldLink = next;
  heldLinkListeners.forEach((listener) => listener());
}

export function subscribeToHeldLink(listener: () => void): () => void {
  heldLinkListeners.add(listener);
  return () => heldLinkListeners.delete(listener);
}

export function getHeldLink(): { email: string | null } | null {
  return heldLink;
}

/** The answer to "switch accounts?". No drops the link and changes nothing. */
export async function resolveHeldLink(accept: boolean): Promise<void> {
  const link = heldLink;
  setHeldLink(null);
  if (link && accept) announce(await establishSession(link.tokens));
}

/** The message for an error callback (`#error=…`), or null if the hash is not one. */
function callbackErrorMessage(params: URLSearchParams): string | null {
  const errorCode = params.get('error_code') ?? params.get('error');
  if (!errorCode) return null;
  const expired = /expired|invalid|access_denied|otp/i.test(
    `${errorCode} ${params.get('error_description') ?? ''}`
  );
  return expired ? EXPIRED : FAILED;
}

/**
 * Strip the callback out of the URL.
 *
 * Runs on success AND on every failure. Tokens are bearer credentials: leaving
 * them in the address bar after a failed exchange is strictly worse than after
 * a successful one, because the failure is the case where they linger. Replace
 * rather than assign so this adds no history entry.
 */
function clearCallbackFromUrl(): void {
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

/**
 * Establish a session from an implicit-flow callback hash.
 *
 * Recognises Supabase's error callbacks too. A dead link comes back as
 * `#error=access_denied&error_description=...` with no tokens at all, which is
 * indistinguishable from an ordinary route unless it is checked for — that is
 * how an expired link used to land the user back on the signup screen with
 * nothing said.
 */
export async function consumeAuthCallback(hash: string): Promise<AuthCallbackResult> {
  // Tolerate both `#a=b` and `a=b`; a deep link's hash arrives with the marker.
  const params = new URLSearchParams(hash.replace(/^#/, ''));

  const errorMessage = callbackErrorMessage(params);
  if (errorMessage) {
    clearCallbackFromUrl();
    return { status: 'error', message: errorMessage };
  }

  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) return { status: 'none' };
  // Whatever happens next, the tokens are not staying in the URL.
  clearCallbackFromUrl();
  const tokens = { access_token, refresh_token, type: params.get('type') };

  try {
    const { data, error } = await supabase.auth.getSession();
    // Someone may well be signed in; the server just could not be reached to
    // renew their session. Not the moment to replace it.
    if (isAuthRetryableFetchError(error)) return { status: 'error', message: FAILED };
    if (data.session) {
      const owner = await fetchLinkOwner(access_token);
      if (!owner) return { status: 'error', message: EXPIRED };
      if (owner.id !== data.session.user.id) {
        setHeldLink({ tokens, email: owner.email });
        return { status: 'held' };
      }
    }
  } catch {
    return { status: 'error', message: FAILED };
  }
  return establishSession(tokens);
}

async function establishSession({
  access_token,
  refresh_token,
  type,
}: CallbackTokens): Promise<AuthCallbackResult> {
  try {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) return { status: 'error', message: EXPIRED };

    // A recovery link carries the same token pair as any other callback, so
    // without reading `type` it is indistinguishable from a sign-in — the app
    // would drop the user on the feed having promised them a new password.
    // The session it just created is what authorises updateUser({ password }).
    if (type === 'recovery') return { status: 'recovery' };

    return { status: 'signed-in' };
  } catch {
    // setSession throws rather than returning on transport failure. Uncaught,
    // this was an unhandled rejection from a `void` call and the user saw
    // nothing at all.
    return { status: 'error', message: FAILED };
  }
}

function announce(result: AuthCallbackResult): void {
  if (result.status === 'error') announceError(result.message);
  if (result.status === 'recovery') window.dispatchEvent(new Event(AUTH_PASSWORD_RECOVERY));
}

/**
 * Watch for callbacks for the lifetime of the app.
 *
 * Native only, but for one case. On the web the Supabase client's own
 * `detectSessionInUrl` reads the URL as it is constructed and owns that path
 * already; running both meant two consumers racing for one set of single-use
 * tokens, where which of them cleared the URL or persisted the session first
 * depended on client initialisation timing. Native is the case Supabase cannot cover, because the
 * app is already running when the deep link arrives. The one web case is a link
 * for a different account than the one signed in, which the client is told to
 * leave alone (`supabase.ts`).
 *
 * Checks the hash once at startup — a cold launch from a deep link has it
 * already — then on every change, which is how `initCapacitor`'s `appUrlOpen`
 * handler delivers one to an app that is already running.
 */
export function initAuthCallback(): void {
  const consume = (hash: string) => void consumeAuthCallback(hash).then(announce);

  if (!isNativePlatform) {
    // The web leaves successful callbacks to detectSessionInUrl, but that
    // says nothing when a link FAILED: a replaced or expired confirmation link
    // opened the site on its ordinary first screen, with the error sitting in
    // the address bar — which after tapping "confirm my email" reads as
    // success. Tokens stay Supabase's, unless they are for another account.
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errorMessage = callbackErrorMessage(params);
    if (errorMessage) {
      clearCallbackFromUrl();
      announceError(errorMessage);
    } else if (linkSwitchesStoredAccount(params.get('access_token'))) {
      consume(window.location.hash);
    }
    return;
  }

  consume(window.location.hash);
  window.addEventListener('hashchange', () => consume(window.location.hash));
}
