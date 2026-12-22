import { afterEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { AUTH_STORAGE_KEY, linkSwitchesStoredAccount } from '../auth-link';

// URL-safe base64 without padding, the way a real token is written.
const token = (claims: object) => {
  const payload = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
};

afterEach(() => localStorage.clear());

describe('auth-link', () => {
  it('uses the key supabase-js would pick itself; any other signs everyone out', () => {
    const client = createClient(import.meta.env.VITE_SUPABASE_URL as string, 'key');
    expect((client.auth as unknown as { storageKey: string }).storageKey).toBe(AUTH_STORAGE_KEY);
  });

  it('flags a link only when someone else is signed in', () => {
    expect(linkSwitchesStoredAccount(token({ sub: 'u1' }))).toBe(false); // signed out
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user: { id: 'u1' } }));
    expect(linkSwitchesStoredAccount(null)).toBe(false);
    expect(linkSwitchesStoredAccount(token({ sub: 'u1', note: '???>>>' }))).toBe(false);
    expect(linkSwitchesStoredAccount(token({ sub: 'u2' }))).toBe(true);
    for (const junk of ['junk', 'a.%%%.c', 'a.bnVsbA.c']) {
      expect(linkSwitchesStoredAccount(junk)).toBe(true);
    }
  });
});
