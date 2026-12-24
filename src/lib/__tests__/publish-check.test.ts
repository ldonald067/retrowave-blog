import { beforeEach, describe, expect, it, vi } from 'vitest';

type Sent = { title: string; content: string };

const { rows, failure, invoke } = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  failure: { current: null as null | { code: string } },
  invoke: vi.fn<(name: string, options: { body: Sent }) => Promise<unknown>>(),
}));

// Only the transport is faked: a small in-memory `posts` that applies the filters
// it is given, so a query that forgot one would send private text to the check.
vi.mock('../supabase', () => ({
  supabase: {
    functions: { invoke },
    from: () => {
      let found = [...rows];
      const query = {
        select: () => query,
        eq: (k: string, v: unknown) => ((found = found.filter((r) => r[k] === v)), query),
        not: (k: string) => ((found = found.filter((r) => r[k] != null)), query),
        in: (k: string, v: unknown[]) => ((found = found.filter((r) => v.includes(r[k]))), query),
        order: () => query,
        range: (a: number, b: number) => ((found = found.slice(a, b + 1)), query),
        retry: () =>
          Promise.resolve(
            failure.current ? { data: null, error: failure.current } : { data: found, error: null }
          ),
      };
      return query;
    },
  },
}));

import { checkChapterEntries, checkPageText, newlyPublicPageText } from '../publish-check';

const sent = () => invoke.mock.calls.map(([, { body }]) => `${body.title}|${body.content}`);
const page = {
  is_public: true,
  username: 'glitterkid',
  display_name: 'Glitter',
  status_message: 'hi',
  bio: 'old bio',
  current_music: null,
};
const entry = (id: string, over = {}) => ({
  id,
  user_id: 'me',
  is_private: false,
  chapter: 'Therapy',
  title: `title ${id}`,
  content: `content ${id}`,
  author: null,
  music: null,
  ...over,
});

beforeEach(() => {
  rows.length = 0;
  failure.current = null;
  invoke.mockReset().mockResolvedValue({ data: { allowed: true, severity: 'clean' }, error: null });
});

describe('page text', () => {
  it('is never sent while the page is private', async () => {
    expect(await checkPageText({ ...page, is_public: false }, { bio: 'secret' })).toBeNull();
    expect(await checkPageText(page, { bio: 'secret', is_public: false })).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('is only what changed on a page that is already public', () => {
    expect(newlyPublicPageText(page, { ...page, bio: 'new bio' })).toBe('new bio');
    expect(newlyPublicPageText(page, { ...page })).toBe('');
  });

  it('is all of it when the page is turned on', () => {
    expect(newlyPublicPageText({ ...page, is_public: false }, { is_public: true })).toBe(
      'glitterkid\nGlitter\nhi\nold bio'
    );
  });

  it('refuses a flagged bio, and lets one through when the service is down', async () => {
    invoke.mockResolvedValueOnce({ data: { allowed: false, severity: 'blocked' }, error: null });
    expect(await checkPageText(page, { bio: 'awful' })).toMatch(/public page/);
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    invoke.mockResolvedValueOnce({ data: null, error: new Error('down') });
    expect(await checkPageText(page, { bio: 'fine' })).toBeNull();
  });
});

describe('opening a private chapter', () => {
  it('checks every entry it would show, and no other', async () => {
    rows.push(
      ...Array.from({ length: 7 }, (_, i) => entry(`${i}`)),
      entry('variant', { chapter: '  tHERAPY ' }),
      entry('private', { is_private: true }),
      entry('other', { chapter: 'summer' }),
      entry('loose', { chapter: null }),
      entry('theirs', { user_id: 'someone' })
    );
    expect(await checkChapterEntries('me', 'therapy')).toBeNull();
    expect(sent().map((s) => s.split('|')[0])).toEqual([
      ...Array.from({ length: 7 }, (_, i) => `title ${i}`),
      'title variant',
    ]);
    expect(sent()[0]).toBe('title 0|content 0\nTherapy');
  });

  it('names the entry that stops it', async () => {
    rows.push(entry('ok'), entry('bad'));
    invoke.mockImplementation((_, { body }) =>
      Promise.resolve({ data: { allowed: body.title !== 'title bad' }, error: null })
    );
    expect(await checkChapterEntries('me', 'Therapy')).toContain('"title bad"');
  });

  it('stays shut when the entries cannot be read', async () => {
    failure.current = { code: '42501' };
    expect(await checkChapterEntries('me', 'Therapy')).toMatch(/permission/);
    expect(invoke).not.toHaveBeenCalled();
  });
});
