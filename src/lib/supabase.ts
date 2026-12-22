import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';
import { authStorage } from './auth-storage';
import { AUTH_STORAGE_KEY, linkSwitchesStoredAccount } from './auth-link';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ??
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

/**
 * `auth` was previously left entirely to defaults, which put the session in
 * `localStorage` — evictable by iOS — and left recovery from an expired token
 * to a refresh timer that iOS suspends while the app is backgrounded. See
 * `auth-storage.ts` and the resume handler in `capacitor.ts`.
 *
 * `persistSession` and `autoRefreshToken` keep their defaults. `storageKey` is
 * the default too, written out because `auth-link.ts` reads the same key.
 *
 * `detectSessionInUrl` is the default except for a link that belongs to someone
 * other than the person signed in. That one is left in the URL for
 * `auth-callback.ts`, which asks first. On native every link goes that way.
 */
export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
  auth: {
    storageKey: AUTH_STORAGE_KEY,
    ...(authStorage
      ? { storage: authStorage, detectSessionInUrl: false }
      : {
          detectSessionInUrl: (_url, params) =>
            Boolean(params.access_token || params.error_description) &&
            !linkSwitchesStoredAccount(params.access_token),
        }),
  },
});
