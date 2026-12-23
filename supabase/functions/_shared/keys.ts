// The project's API keys, as Supabase gives them to every edge function: a JSON
// object keyed by the key's name. SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY
// still exist but hold the legacy keys, which stop working once those are off.
//
// These keys are not JWTs: send them as `apikey`, never as `Authorization: Bearer`.

function defaultKey(variable: string): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get(variable) ?? '{}') as Record<string, string>;
    return keys.default;
  } catch {
    return undefined;
  }
}

/** Safe in public: what a request may do depends on who is signed in. */
export const publishableKey = () => defaultKey('SUPABASE_PUBLISHABLE_KEYS');

/** Skips row level security. Never send it anywhere but this project's own API. */
export const secretKey = () => defaultKey('SUPABASE_SECRET_KEYS');
