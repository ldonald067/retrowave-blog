import { afterEach, describe, expect, it, vi } from 'vitest';
import { moderateContent, quickContentCheck } from '../moderation';
import { supabase } from '../supabase';

vi.mock('../supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }));

describe('moderateContent', () => {
  afterEach(() => void vi.useRealTimers());

  // A stalled sign-in refresh holds `invoke` before its own timeout starts.
  it('counts as unchecked after 15 seconds without an answer', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(supabase.functions.invoke).mockReturnValue(new Promise(() => {}));

    let result: unknown = 'still checking';
    void moderateContent('hi', 'hello').then((value) => (result = value));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(result).toBe('still checking');
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toEqual({ allowed: true, severity: 'clean', checked: false });
  });
});

describe('quickContentCheck', () => {
  it('allows empty input', () => {
    expect(quickContentCheck('').allowed).toBe(true);
    expect(quickContentCheck('   ').allowed).toBe(true);
  });

  it('allows ordinary journal text', () => {
    const r = quickContentCheck('had a lovely picnic in the park with friends today ☀️');
    expect(r.allowed).toBe(true);
    expect(r.severity).toBe('clean');
  });

  it('blocks links to adult domains (URL blocklist)', () => {
    const r = quickContentCheck('check this out https://pornhub.com/watch everyone');
    expect(r.allowed).toBe(false);
    expect(r.severity).toBe('blocked');
  });

  it('blocks URLs containing adult keywords regardless of domain', () => {
    const r = quickContentCheck('here https://example.com/xxx-explicit-content');
    expect(r.allowed).toBe(false);
    expect(r.severity).toBe('blocked');
  });

  it.each([
    'https://example.com/apple-pie',
    'https://www.rottentomatoes.com/m/mean_girls',
    'https://www.peacocktv.com/watch',
    'https://www.adultswim.com/videos',
    'https://www.nytimes.com/2026/01/02/us/politics/election-analysis.html',
    'https://www.essex.ac.uk/',
    'https://analytics.google.com/',
    'https://en.wikipedia.org/wiki/Charles_Dickens',
    'https://en.wikipedia.org/wiki/Panama_Canal',
    'https://en.wikipedia.org/wiki/Moby-Dick',
    'https://www.milford.gov/',
    'https://example.com/?next=https://essex.ac.uk',
  ])('allows an ordinary link: %s', (url) => {
    expect(quickContentCheck(`look at this ${url} lol`).allowed).toBe(true);
  });

  it.each([
    'https://www.pornhub.com/watch',
    'HTTPS://WWW.XVIDEOS.COM',
    'https://onlyfans.com/someone',
    'https://sex.com',
    'https://free-sex.example.net/a',
    'https://rotten.com/library',
    'https://www.tube8.com:443/x',
    'https://rottentomatoes.com@sex.com/',
    'https://imgur.com/a/abc123',
    'https://example.com/redirect?to=https://pornhub.com',
  ])('blocks %s', (url) => {
    expect(quickContentCheck(`look at this ${url} lol`)).toMatchObject({
      allowed: false,
      flagged_content: url,
    });
  });
});
