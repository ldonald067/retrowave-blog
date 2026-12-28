import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { applyTheme, DEFAULT_THEME } from '../lib/themes';
import { toUserMessage } from '../lib/errors';
import { withRetry, withTimeLimit } from '../lib/retry';
import { requireAuth } from '../lib/auth-guard';
import {
  validateProfileInput,
  firstValidationError,
  normalizeUsername,
  validateUsername,
  fallbackUsername,
} from '../lib/validation';
import { MIN_AGE, AUTH_SESSION_EXPIRED } from '../lib/constants';
import { AUTH_PASSWORD_RECOVERY } from '../lib/auth-callback';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import type { Profile } from '../types/profile';

/** Whether a refetched profile row is the one already loaded, field for field. */
function sameProfile(loaded: Profile | null, fetched: Profile): boolean {
  return loaded !== null && JSON.stringify(loaded) === JSON.stringify(fetched);
}

/** Whether a profile row already holds everything a save asked for. */
function holds(saved: Profile | null, updates: Partial<Profile>): boolean {
  if (!saved) return false;
  return (Object.keys(updates) as (keyof Profile)[]).every(
    (field) => JSON.stringify(saved[field] ?? null) === JSON.stringify(updates[field] ?? null)
  );
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface UseAuthReturn {
  user: User | null;
  profile: Profile | null;
  /** Set when profile fetch or creation fails so the UI can surface it. */
  profileError: string | null;
  loading: boolean;
  /**
   * True when the saved session could not be renewed because nothing answered.
   * That is not signed out: supabase-js keeps the session and goes on trying.
   */
  sessionUnreachable: boolean;
  retrySession: () => void;
  signOut: (options?: {
    scope?: 'global' | 'local';
  }) => Promise<{ error: string | null; offline?: boolean }>;
  /** Records the age check. The loaded profile passes it at once, with nothing to reload. */
  verifyAge: (birthYear: number, tosAccepted: boolean) => Promise<{ error: string | null }>;
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: string | null }>;
  refetchProfile: () => Promise<void>;
  /** True while a recovery link is awaiting a new password. */
  passwordRecovery: boolean;
  clearPasswordRecovery: () => void;
  /**
   * True when the session ended without the user asking — an evicted or expired
   * token rather than a tap on sign out. Both used to land on the auth screen
   * identically, which is what made the sign-out look like a bug in the app
   * rather than an expired login.
   */
  sessionExpired: boolean;
  clearSessionExpired: () => void;
}

/**
 * How long opening the app waits for the saved session. supabase-js retries an
 * unreachable token refresh for up to 30s, and does it twice at launch.
 */
const SESSION_WAIT_MS = 4000;

/** How long a save that got no answer waits to hear whether it was saved after all. */
const REREAD_LIMIT_MS = 5000;
/** When it asks again after that, in the background. */
const REREAD_WAITS_MS = [5000, 15_000, 30_000, 60_000];

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionUnreachable, setSessionUnreachable] = useState<boolean>(false);
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  /** Set only by the signOut action, so an unrequested SIGNED_OUT is distinguishable. */
  const deliberateSignOutRef = useRef<boolean>(false);
  /**
   * Whether this signed-in period's expiry has already been reported. One
   * expiry arrives as several signals — the resume check's AUTH_SESSION_EXPIRED
   * and one or more unrequested SIGNED_OUTs, sometimes minutes apart — and App
   * clears the flag as soon as it shows the message, so each later signal used
   * to show it again (twice, stacked, on the iPhone 17, 2026-09-22). Only a real
   * sign-in starts a new period.
   */
  const expiryReportedRef = useRef<boolean>(false);

  const fetchingProfileFor = useRef<string | null>(null);
  const activeAuthUserIdRef = useRef<string | null>(null);
  /** The latest openSession call. An older one, or an unmounted one, is ignored. */
  const openAttemptRef = useRef<symbol | null>(null);
  const lastFetchRef = useRef<{ userId: string | null; time: number }>({
    userId: null,
    time: 0,
  });
  const profileIdRef = useRef<string | null>(null);
  /** The loaded profile, for fetchProfile — it runs from the mount-time auth listener. */
  const profileRef = useRef<Profile | null>(null);
  const FETCH_COOLDOWN_MS = 2000;

  const setProfileState = (nextProfile: Profile | null): void => {
    profileIdRef.current = nextProfile?.id ?? null;
    profileRef.current = nextProfile;
    setProfile(nextProfile);
  };

  /** True once the loaded profile is the one the server has. */
  const fetchProfile = async (
    userId: string,
    options: { force?: boolean } = {}
  ): Promise<boolean> => {
    if (fetchingProfileFor.current === userId) return false;

    const now = Date.now();
    if (
      !options.force &&
      lastFetchRef.current.userId === userId &&
      now - lastFetchRef.current.time < FETCH_COOLDOWN_MS &&
      profileIdRef.current === userId
    ) {
      return true;
    }

    lastFetchRef.current = { userId, time: now };
    fetchingProfileFor.current = userId;

    try {
      const { data, error } = await withRetry(async () =>
        supabase.from('profiles').select('*').retry(false).eq('id', userId).single()
      );

      if (activeAuthUserIdRef.current !== userId) return false;

      if (error) {
        const err = error as { code?: string };
        if (err.code === 'PGRST116') {
          const newProfile = await createProfileForUser(userId);
          if (activeAuthUserIdRef.current !== userId) return false;
          if (newProfile) {
            setProfileState(newProfile);
            setProfileError(null);
            applyTheme(newProfile.theme ?? DEFAULT_THEME);
          }
          return newProfile !== null;
        }
        throw error;
      }

      const profileData = data as Profile;
      setProfileError(null);
      // supabase-js reports SIGNED_IN every time the page becomes visible, so
      // this runs on every return to the app or tab. A row that has not changed
      // must change nothing: a new object made ProfileModal re-sync every field
      // (wiping unsaved edits), and re-applying the saved theme undid the live
      // preview in the editor and in first-run setup (finding 80).
      if (sameProfile(profileRef.current, profileData)) return true;
      setProfileState(profileData);
      applyTheme(profileData.theme ?? DEFAULT_THEME);
      return true;
    } catch (err) {
      if (activeAuthUserIdRef.current !== userId) return false;
      console.error('Error fetching profile:', toUserMessage(err));
      // This also runs on every return to the app, so one dropped request must
      // not throw away the profile already on screen: the editor then opened
      // blank and saved the blanks (finding 144).
      if (profileIdRef.current === userId) return false;
      setProfileError('~ couldnt load ur profile :( ~');
      return false;
    } finally {
      if (fetchingProfileFor.current === userId) {
        fetchingProfileFor.current = null;
        setLoading(false);
      }
    }
  };

  const reportSessionExpired = (): void => {
    if (expiryReportedRef.current) return;
    expiryReportedRef.current = true;
    setSessionExpired(true);
  };

  const syncAuthState = (nextUser: User | null): void => {
    activeAuthUserIdRef.current = nextUser?.id ?? null;
    setUser(nextUser);
    setProfileError(null);
    setSessionUnreachable(false);

    if (!nextUser) {
      lastFetchRef.current = { userId: null, time: 0 };
      fetchingProfileFor.current = null;
      setProfileState(null);
      applyTheme(DEFAULT_THEME);
      setLoading(false);
      return;
    }

    const needsFreshProfile = profileIdRef.current !== nextUser.id;
    if (needsFreshProfile) {
      setLoading(true);
      setProfileState(null);
      applyTheme(DEFAULT_THEME);
    }

    void fetchProfile(nextUser.id);
  };

  /**
   * Reads the saved session, at launch and from "try again". If the wait runs
   * out, supabase-js is still trying: a refresh that gets through later arrives
   * as TOKEN_REFRESHED and opens the journal without another tap.
   */
  const openSession = async (): Promise<void> => {
    const attempt = Symbol('openSession');
    openAttemptRef.current = attempt;

    const reportUnreachable = () => {
      if (openAttemptRef.current !== attempt || activeAuthUserIdRef.current) return;
      setSessionUnreachable(true);
      setLoading(false);
    };
    const timer = setTimeout(reportUnreachable, SESSION_WAIT_MS);

    const { data, error } = await supabase.auth.getSession();
    clearTimeout(timer);
    // "No session" beside a network error means unknown, not signed out. Taken
    // for signed out, it showed the intro to someone signed in (finding 153).
    if (isAuthRetryableFetchError(error)) return reportUnreachable();
    if (openAttemptRef.current === attempt) syncAuthState(data.session?.user ?? null);
  };

  const retrySession = (): void => {
    setSessionUnreachable(false);
    setLoading(true);
    void openSession();
  };

  useEffect(() => {
    let cancelled = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'INITIAL_SESSION') return;

      // Web recovery links arrive here: detectSessionInUrl consumes the URL as
      // the client is built and reports PASSWORD_RECOVERY. Native links cannot
      // — the app is already running by then — so initAuthCallback raises the
      // matching window event below. Two delivery routes, one flag.
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);

      if (event === 'SIGNED_IN') expiryReportedRef.current = false;

      // A SIGNED_OUT nobody asked for is the silent sign-out: an evicted or
      // expired token. Flag it so the UI can say so instead of just swapping to
      // the auth screen, which is indistinguishable from a deliberate sign-out.
      if (event === 'SIGNED_OUT') {
        if (deliberateSignOutRef.current) {
          deliberateSignOutRef.current = false;
        } else {
          reportSessionExpired();
        }
      }

      syncAuthState(session?.user ?? null);
    });

    const onNativeRecovery = () => setPasswordRecovery(true);
    window.addEventListener(AUTH_PASSWORD_RECOVERY, onNativeRecovery);

    // Raised by the resume handler in capacitor.ts when a refresh fails. It
    // usually arrives before the SIGNED_OUT the client then emits, and both go
    // through reportSessionExpired so the pair shows one message.
    const onSessionExpired = () => reportSessionExpired();
    window.addEventListener(AUTH_SESSION_EXPIRED, onSessionExpired);

    void openSession();

    return () => {
      cancelled = true;
      openAttemptRef.current = null;
      subscription.unsubscribe();
      window.removeEventListener(AUTH_PASSWORD_RECOVERY, onNativeRecovery);
      window.removeEventListener(AUTH_SESSION_EXPIRED, onSessionExpired);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only auth subscription; including syncAuthState and openSession (unmemoized) would resubscribe every render
  }, []);

  const createProfileForUser = async (userId: string): Promise<Profile | null> => {
    const MAX_ATTEMPTS = 3;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const authUser = session?.user ?? null;
        const metadata = authUser?.user_metadata ?? {};
        // Never the email's local part: the username is a public @handle, and
        // a mixed-case address would also break the lowercase-only rule. The
        // chosen name if it is valid, else the same generated shape the
        // sign-up trigger uses — which is also the retry after a name clash.
        const requested =
          typeof metadata['username'] === 'string' ? normalizeUsername(metadata['username']) : '';
        const username =
          attempt === 1 && requested && !validateUsername(requested)
            ? requested
            : fallbackUsername(userId);
        const tosAccepted = Boolean(metadata['tos_accepted'] ?? false);
        const birthYear = metadata['birth_year'] ? Number(metadata['birth_year']) : null;
        const ageVerified = birthYear !== null && new Date().getFullYear() - birthYear >= MIN_AGE;

        const profileData = {
          id: userId,
          username,
          display_name: null,
          age_verified: ageVerified,
          tos_accepted: tosAccepted,
          birth_year: birthYear,
        };

        const { data, error } = await supabase
          .from('profiles')
          .insert(profileData)
          .select()
          .single();

        if (error) {
          if ((error as { code?: string }).code === '23505') {
            // Either this user's profile already exists (the trigger won the
            // race) or the chosen name is taken; only the first is done.
            const { data: existing } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', userId)
              .maybeSingle();
            if (existing) return existing;
            if (attempt < MAX_ATTEMPTS) continue;
            return null;
          }

          if (attempt < MAX_ATTEMPTS) {
            await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
            continue;
          }
          console.error('Error creating profile after retries:', toUserMessage(error));
          if (activeAuthUserIdRef.current === userId) {
            setProfileError('~ couldnt set up ur profile :( ~');
          }
          return null;
        }

        return data;
      } catch (err) {
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
          continue;
        }
        console.error('Error creating profile:', toUserMessage(err));
        if (activeAuthUserIdRef.current === userId) {
          setProfileError('~ couldnt set up ur profile :( ~');
        }
        return null;
      }
    }

    return null;
  };

  // Auth actions live in ../lib/auth-actions (stateless) so form components can
  // call them without spinning up a second useAuth subscription. Re-exposed
  // here under the hook's historical names for App.tsx.

  /**
   * `scope: 'local'` revokes this device's session only (supabase-js still calls
   * `/logout?scope=local`; a 401/404 from it is ignored and the session cleared).
   * The header's log out and account deletion both pass it. Omitted, supabase-js
   * defaults to `global`, which ends every session for the account.
   */
  const signOut = async (
    options: { scope?: 'global' | 'local' } = {}
  ): Promise<{ error: string | null; offline?: boolean }> => {
    try {
      deliberateSignOutRef.current = true;
      const { error } = await supabase.auth.signOut(options);
      if (error) throw error;
      return { error: null };
    } catch (err) {
      // Nothing was signed out, so the next SIGNED_OUT is not this one. Left
      // set, it would swallow a real expiry's "session expired" (finding 98).
      deliberateSignOutRef.current = false;
      // Even scope 'local' asks the server first, and supabase-js keeps the
      // session when that request cannot be made — offline, log out cannot work.
      // Status 0 is no response at all. The same error class also carries
      // 502-504 and 520-530, which are an outage, not the user's connection
      // (finding 117).
      return {
        error: toUserMessage(err),
        offline: isAuthRetryableFetchError(err) && err.status === 0,
      };
    }
  };

  /**
   * Reads the profile again after a save that got no answer, which may have been
   * saved all the same: a page could be online while the app said it was private.
   * The connection that lost the answer often loses this too, so it goes on asking
   * in the background. True if the server answered in time.
   */
  const rereadProfile = (userId: string): Promise<boolean> => {
    const answered = fetchProfile(userId, { force: true });
    void answered.then(async (ok) => {
      for (const ms of REREAD_WAITS_MS) {
        if (ok) return;
        await wait(ms);
        if (activeAuthUserIdRef.current !== userId) return;
        ok = await fetchProfile(userId, { force: true });
      }
    });
    return Promise.race([answered, wait(REREAD_LIMIT_MS).then(() => false)]);
  };

  const updateProfile = async (updates: Partial<Profile>): Promise<{ error: string | null }> => {
    let userId: string | null = null;
    try {
      const auth = await requireAuth();
      if (auth.error) return { error: auth.error };
      const currentUser = auth.user!;
      userId = currentUser.id;

      const firstError = firstValidationError(validateProfileInput(updates));
      if (firstError) return { error: firstError };

      // The editor, the status box and the chapter dialog stay shut until this ends.
      const { data, error } = await withTimeLimit((signal) =>
        withRetry(async () =>
          supabase
            .from('profiles')
            .update(updates)
            .eq('id', currentUser.id)
            .select()
            .abortSignal(signal)
            .single()
        )
      );

      if (error) throw error;
      if (!data) throw new Error('Profile update did not return a row.');

      const profileData = data as Profile;
      setProfileState(profileData);
      setProfileError(null);
      applyTheme(profileData.theme ?? DEFAULT_THEME);
      return { error: null };
    } catch (err) {
      // The only unique column a profile edit can collide on is username; the
      // generic 23505 text ("This record already exists.") would not say which.
      if ('username' in updates && (err as { code?: string })?.code === '23505') {
        return { error: 'That username is taken. Try another one.' };
      }
      // A refusal carries a code. Without one there was no answer.
      if (userId && !(err as { code?: string })?.code) {
        if (!(await rereadProfile(userId))) {
          return { error: 'couldnt tell if that saved, so check it again in a minute' };
        }
        if (holds(profileRef.current, updates)) return { error: null };
      }
      return { error: toUserMessage(err) };
    }
  };

  const verifyAge = async (
    birthYear: number,
    tosAccepted: boolean
  ): Promise<{ error: string | null }> => {
    try {
      const auth = await requireAuth();
      if (auth.error) return { error: auth.error };

      // An RPC, because the protect_coppa_fields trigger refuses a direct update.
      const { error } = await withRetry(async () =>
        supabase.rpc('set_age_verification', {
          p_birth_year: birthYear,
          p_tos_accepted: tosAccepted,
        })
      );
      if (error) throw error;

      // What it just saved. Reading the profile again could fail, which said
      // "verified!" and left the person at the age check.
      if (profileRef.current?.id === auth.user!.id) {
        setProfileState({
          ...profileRef.current,
          age_verified: true,
          tos_accepted: tosAccepted,
          birth_year: birthYear,
        });
      }
      return { error: null };
    } catch (err) {
      return { error: toUserMessage(err) };
    }
  };

  const refetchProfile = async (): Promise<void> => {
    if (!user) return;
    setLoading(true);
    await fetchProfile(user.id, { force: true });
  };

  return {
    user,
    profile,
    profileError,
    loading,
    sessionUnreachable,
    retrySession,
    signOut,
    verifyAge,
    updateProfile,
    refetchProfile,
    passwordRecovery,
    clearPasswordRecovery: () => setPasswordRecovery(false),
    sessionExpired,
    clearSessionExpired: () => setSessionExpired(false),
  };
}
