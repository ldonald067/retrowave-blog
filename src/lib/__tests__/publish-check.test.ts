import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Sent = { title: string; content: string };

type Row = Record<string, unknown>;
type Table = 'posts' | 'profiles';
type Database = {
  posts: Row[];
  profile: Row;
  failure: { code: string } | null;
  /** Reads of this table never answer. */
  stalled: Table | null;
};

const { db, invoke, getSession } = vi.hoisted(() => {
  const db: Database = { posts: [], profile: {}, failure: null, stalled: null };
  return {
    db,
    invoke: vi.fn<(name: string, options: { body: Sent }) => Promise<unknown>>(),
    getSession: vi.fn(),
  };
});

// Only the transport is faked: a small in-memory database that applies the filters
// it is given, so a query that forgot one would send private text to the check.
vi.mock('../supabase', () => ({
  supabase: {
    auth: { getSession },
    functions: { invoke },
    from: (table: Table) => {
      // Copies: a row that was read must not change when the database does.
      let found = (table === 'posts' ? db.posts : [db.profile]).map((row) => ({ ...row }));
      const answer = <T>(data: T) =>
        db.stalled === table
          ? new Promise<never>(() => {})
          : Promise.resolve(db.failure ? { data: null, error: db.failure } : { data, error: null });
      const query = {
        select: () => query,
        eq: (k: string, v: unknown) => ((found = found.filter((r) => r[k] === v)), query),
        in: (k: string, v: unknown[]) => ((found = found.filter((r) => v.includes(r[k]))), query),
        order: () => query,
        range: (a: number, b: number) => ((found = found.slice(a, b + 1)), query),
        retry: () => query,
        single: () => answer(found[0]),
        then: (ok: (value: unknown) => unknown, no: (reason: unknown) => unknown) =>
          answer(found).then(ok, no),
      };
      return query;
    },
  },
}));

type Module = typeof import('../publish-check');
let checkChapterEntries: Module['checkChapterEntries'];
let checkPageSave: Module['checkPageSave'];
let newlyPublicPageText: Module['newlyPublicPageText'];
let moderateEntry: Module['moderateEntry'];

const sent = () => invoke.mock.calls.map(([, { body }]) => `${body.title}|${body.content}`);
const titles = () => sent().map((s) => s.split('|')[0]);
const page = {
  id: 'me',
  is_public: true,
  private_chapters: ['therapy'] as string[],
  username: 'glitterkid',
  display_name: 'Glitter',
  status_message: 'hi',
  bio: 'old bio',
  current_music: null,
};
const entry = (id: string, over = {}) => ({
  id,
  user_id: 'me',
  updated_at: 't1',
  is_private: false,
  chapter: 'Therapy',
  title: `title ${id}`,
  content: `content ${id}`,
  author: null,
  music: null,
  ...over,
});
const verdict = (over = {}) => ({
  data: { allowed: true, severity: 'clean', checked: true, ...over },
  error: null,
});

beforeEach(async () => {
  db.posts = [];
  db.profile = { ...page };
  db.failure = null;
  db.stalled = null;
  getSession.mockReset().mockResolvedValue({
    data: { session: { user: { id: 'me' } } },
    error: null,
  });
  invoke.mockReset().mockResolvedValue(verdict());
  // It remembers what passed until the app is reloaded, so each test reloads it.
  vi.resetModules();
  ({ checkChapterEntries, checkPageSave, moderateEntry, newlyPublicPageText } =
    await import('../publish-check'));
  // The first entry loads the renderer, which fake timers would not wait for.
  await moderateEntry({ title: 'first', content: 'one' });
  invoke.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('an entry visitors will read', () => {
  const check = (content: string) => moderateEntry({ title: 't', content });

  it.each([
    ['marks inside a word', 'you ret**a**rd'],
    ['a letter written as a code', 'you ret&#97;rd'],
    ['a code inside an address', '[x](https://po&#114;nhub.com)'],
    ['an address only the raw text has', '![](https://pornhub.com/a.jpg)'],
  ])('is refused for %s, without asking the server', async (_, content) => {
    expect(await check(content)).toMatchObject({ allowed: false });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('is sent as the page shows it', async () => {
    expect(await check('so **happy** 2day, [see](https://site.example)')).toMatchObject({
      allowed: true,
    });
    expect(sent()).toEqual(['t|so happy 2day, see (https://site.example)']);
  });

  it('counts as not checked when the renderer will not load', async () => {
    vi.doMock('../entry-markdown', () => {
      throw new Error('Failed to fetch dynamically imported module');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    ({ moderateEntry } = await import('../publish-check'));
    try {
      expect(await check('so **happy**')).toMatchObject({ allowed: true, checked: false });
      expect(sent()).toEqual(['t|so **happy**']);
    } finally {
      vi.doUnmock('../entry-markdown');
    }
  });
});

describe('saving the page', () => {
  it('never sends anything while the page is private', async () => {
    db.posts = [entry('1', { chapter: null })];
    db.profile.is_public = false;
    expect(await checkPageSave({ bio: 'secret' })).toBeNull();
    db.profile.is_public = true;
    expect(await checkPageSave({ bio: 'secret', is_public: false })).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('goes by the saved page, not by what the app loaded earlier', async () => {
    // Turned on from another device: nothing here is told, and it is still checked.
    expect(await checkPageSave({ bio: 'new bio' })).toBeNull();
    expect(sent()).toEqual(['|new bio']);
  });

  it('is only what changed on a page that is already public', () => {
    expect(newlyPublicPageText(page, { ...page, bio: 'new bio' })).toBe('new bio');
    expect(newlyPublicPageText(page, { ...page })).toBe('');
  });

  it('refuses a flagged bio, and lets one through when the service is down', async () => {
    invoke.mockResolvedValueOnce(verdict({ allowed: false }));
    expect(await checkPageSave({ bio: 'awful' })).toMatch(/public page/);
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    invoke.mockResolvedValueOnce({ data: null, error: new Error('down') });
    expect(await checkPageSave({ bio: 'fine' })).toBeNull();
  });

  it('checks its words and every entry it would show when it is turned on', async () => {
    db.profile.is_public = false;
    db.posts = [
      entry('loose', { chapter: null }),
      entry('hidden'),
      entry('mine', { is_private: true }),
    ];
    expect(await checkPageSave({ is_public: true })).toBeNull();
    expect(sent()).toEqual(['|glitterkid\nGlitter\nhi\nold bio', 'title loose|content loose']);

    db.posts.push(entry('bad', { chapter: 'summer' }));
    invoke.mockImplementation((_, { body }) =>
      Promise.resolve(verdict({ allowed: body.title !== 'title bad' }))
    );
    expect(await checkPageSave({ is_public: true })).toContain('ur page stays private');
  });

  it('sends no more once the editor is closed', async () => {
    db.profile.is_public = false;
    db.posts = [entry('loose', { chapter: null })];
    const cancel = new AbortController();
    invoke.mockImplementationOnce(() => {
      cancel.abort(); // while the page's own words are being checked
      return Promise.resolve(verdict());
    });
    await checkPageSave({ is_public: true }, cancel.signal);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('is not turned on with words the AI never looked at', async () => {
    db.profile.is_public = false;
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    invoke.mockResolvedValueOnce({ data: null, error: new Error('down') });
    expect(await checkPageSave({ is_public: true })).toMatch(/ur page stays private. try again/);
    expect(await checkPageSave({ is_public: true })).toBeNull();
  });

  it('also checks the entries past the 50 the page lists, which move up later', async () => {
    db.profile.is_public = false;
    db.posts = Array.from({ length: 60 }, (_, i) => entry(`${i}`, { chapter: null }));
    expect(await checkPageSave({ is_public: true })).toBeNull();
    expect(new Set(titles().slice(1)).size).toBe(60);
  });

  it('also checks a chapter opened on another device while it was checking', async () => {
    db.profile.is_public = false;
    db.posts = [entry('loose', { chapter: null }), entry('hidden')];
    invoke.mockResolvedValueOnce(verdict()).mockImplementationOnce(() => {
      db.profile.private_chapters = [];
      return Promise.resolve(verdict());
    });
    expect(await checkPageSave({ is_public: true })).toBeNull();
    expect(titles()).toEqual(['', 'title loose', 'title hidden']);
  });

  it('gives up after 15 seconds when the page cannot be read', async () => {
    vi.useFakeTimers();
    db.stalled = 'profiles';
    const result = checkPageSave({ bio: 'new bio' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toMatch(/network error/i);
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('opening a private chapter', () => {
  it('checks every entry it would show, and no other', async () => {
    db.posts = [
      ...Array.from({ length: 7 }, (_, i) => entry(`${i}`)),
      entry('variant', { chapter: '  tHERAPY ' }),
      entry('private', { is_private: true }),
      entry('other', { chapter: 'summer' }),
      entry('loose', { chapter: null }),
      entry('theirs', { user_id: 'someone' }),
    ];
    expect(await checkChapterEntries('therapy')).toBeNull();
    expect(titles()).toEqual([
      ...Array.from({ length: 7 }, (_, i) => `title ${i}`),
      'title variant',
    ]);
    expect(sent()[0]).toBe('title 0|content 0\nTherapy');
  });

  it('sends nothing while the page is off, when nobody can read it', async () => {
    db.profile.is_public = false;
    db.posts = [entry('1')];
    expect(await checkChapterEntries('Therapy')).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('names the entry that stops it', async () => {
    db.posts = [entry('ok'), entry('bad')];
    invoke.mockImplementation((_, { body }) =>
      Promise.resolve(verdict({ allowed: body.title !== 'title bad' }))
    );
    expect(await checkChapterEntries('Therapy')).toContain('"title bad"');
  });

  it('also checks an entry written or edited while it was checking', async () => {
    db.posts = [entry('1')];
    invoke.mockImplementationOnce(() => {
      db.posts = [entry('1', { updated_at: 't2' }), entry('new')];
      return Promise.resolve(verdict());
    });
    expect(await checkChapterEntries('Therapy')).toBeNull();
    expect(titles()).toEqual(['title 1', 'title 1', 'title new']);
  });

  it('does not send an entry made private after the list was read', async () => {
    db.posts = Array.from({ length: 6 }, (_, i) => entry(`${i}`));
    invoke.mockImplementationOnce(() => {
      db.posts[5]!.is_private = true;
      return Promise.resolve(verdict());
    });
    expect(await checkChapterEntries('Therapy')).toBeNull();
    expect(titles()).not.toContain('title 5');
  });

  it('waits and tries again when the AI could not look, without starting over', async () => {
    vi.useFakeTimers();
    db.posts = [entry('1'), entry('2')];
    invoke.mockResolvedValueOnce(verdict()).mockResolvedValueOnce(verdict({ checked: false }));
    const result = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toBeNull();
    expect(titles()).toEqual(['title 1', 'title 2', 'title 2']);
  });

  it('stays shut when the AI cannot look at all, or a read never answers', async () => {
    vi.useFakeTimers();
    db.posts = [entry('1')];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: new Error('down') });
    const down = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await down).toMatch(/stays private. try again/);

    invoke.mockImplementationOnce(() => {
      db.stalled = 'posts';
      return Promise.resolve(verdict());
    });
    const stalled = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await stalled).toMatch(/stays private. try again/);
  });

  it('names an entry the AI can never look at, and checks the others first', async () => {
    vi.useFakeTimers();
    db.posts = Array.from({ length: 12 }, (_, i) => entry(`${i}`));
    invoke.mockImplementation((_, { body }) =>
      Promise.resolve(verdict({ checked: body.title !== 'title 0' }))
    );
    const first = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await first).toMatch(
      /couldnt check "title 0", .*stays private.*mark that entry private/
    );
    expect(new Set(titles()).size).toBe(12);

    // Trying again must not lose the name: it is the only way out.
    const again = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await again).toContain('"title 0"');
  });

  it('blames no entry when the AI is down for all of them', async () => {
    vi.useFakeTimers();
    db.posts = Array.from({ length: 12 }, (_, i) => entry(`${i}`));
    invoke.mockResolvedValue(verdict({ checked: false }));
    const result = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await result).toMatch(/^couldnt check all of it rn/);
  });

  it('says how far it got when time runs out, and carries on from there', async () => {
    vi.useFakeTimers();
    db.posts = Array.from({ length: 30 }, (_, i) => entry(`${i}`));
    invoke.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(verdict()), 10_000))
    );
    const result = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await result).toMatch(/^checked 20 of 30 entries, so this chapter stays private/);

    await vi.advanceTimersByTimeAsync(10_000); // the round it was in ends
    invoke.mockClear();
    const again = checkChapterEntries('Therapy');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await again).toBeNull();
    expect(titles()).toEqual(['title 25', 'title 26', 'title 27', 'title 28', 'title 29']);
  });

  it('sends no more once it is cancelled', async () => {
    db.posts = Array.from({ length: 12 }, (_, i) => entry(`${i}`));
    const cancel = new AbortController();
    invoke.mockImplementation(() => {
      cancel.abort();
      return Promise.resolve(verdict());
    });
    await checkChapterEntries('Therapy', cancel.signal);
    expect(invoke).toHaveBeenCalledTimes(5);
  });

  it('stays shut when the entries cannot be read, or the sign-in lapsed', async () => {
    db.posts = [entry('1')];
    db.failure = { code: '42501' };
    expect(await checkChapterEntries('Therapy')).toMatch(/permission/);

    db.failure = null;
    // Signed out, a read answers with no rows and no error.
    getSession.mockResolvedValueOnce({ data: { session: { user: { id: 'me' } } }, error: null });
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    db.posts = [];
    expect(await checkChapterEntries('Therapy')).toMatch(/logged in/);
    expect(invoke).not.toHaveBeenCalled();
  });
});
