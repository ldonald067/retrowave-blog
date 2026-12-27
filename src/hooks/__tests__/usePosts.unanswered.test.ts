import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePosts } from '../usePosts';

/**
 * A new entry whose save gets no answer may or may not be in the journal. Trying
 * again must not post it twice, and must never overwrite a different entry.
 */

type Row = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  is_private?: boolean;
  created_at: string;
};

const { db } = vi.hoisted(() => ({
  db: {
    rows: [] as Row[],
    /** What happens to a write: 'lost' saves it and never answers, 'dropped' does neither. */
    writes: 'ok',
    inserts: 0,
  },
}));

// Only the transport is faked: a small in-memory table that applies its filters.
vi.mock('../../lib/supabase', () => {
  const newestFirst = (rows: Row[]) =>
    [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((row) => ({ ...row }));
  const from = () => {
    let found = newestFirst(db.rows);
    let write: (() => Row[]) | null = null;
    const run = (): Promise<{ data: Row[] | null; error: unknown; status: number }> => {
      if (!write) return Promise.resolve({ data: found, error: null, status: 200 });
      if (db.writes === 'refused') {
        const error = { code: '42501', message: 'row-level security' };
        return Promise.resolve({ data: null, error, status: 403 });
      }
      const data = db.writes === 'dropped' ? [] : write();
      return db.writes === 'ok'
        ? Promise.resolve({ data, error: null, status: 200 })
        : new Promise(() => {});
    };
    const query = {
      select: () => query,
      eq: (k: keyof Row, v: unknown) => ((found = found.filter((row) => row[k] === v)), query),
      gt: (k: keyof Row, v: string) => ((found = found.filter((row) => row[k]! > v)), query),
      order: () => query,
      limit: (n: number) => ((found = found.slice(0, n)), query),
      retry: () => query,
      abortSignal: () => query,
      insert: ([row]: [Row]) => {
        write = () => {
          db.inserts += 1;
          const n = db.rows.length + 1;
          const saved = { ...row, id: `id-${n}`, created_at: `2026-12-27T00:00:${10 + n}Z` };
          db.rows.push(saved);
          return [{ ...saved }];
        };
        return query;
      },
      update: (changes: Partial<Row>) => {
        write = () =>
          found.map(({ id }) => ({ ...Object.assign(db.rows.find((r) => r.id === id)!, changes) }));
        return query;
      },
      single: () => run().then(({ data, ...rest }) => ({ ...rest, data: data?.[0] ?? null })),
      then: (ok: (value: unknown) => unknown, no: (reason: unknown) => unknown) =>
        run().then(ok, no),
    };
    return query;
  };
  const rpc = () => Promise.resolve({ data: newestFirst(db.rows), error: null });
  return { supabase: { from, rpc } };
});
vi.mock('../../lib/auth-guard', () => ({
  requireAuth: () => Promise.resolve({ user: { id: 'me' }, error: null }),
}));

const old: Row = {
  id: 'old',
  user_id: 'me',
  title: 'monday',
  content: 'good morning',
  created_at: '2026-12-20T00:00:00Z',
};
const texts = () => db.rows.map((row) => `${row.title}: ${row.content}`);

beforeEach(() => {
  Object.assign(db, { rows: [{ ...old }], writes: 'ok', inserts: 0 });
});
afterEach(() => void vi.useRealTimers());

async function openJournal() {
  const { result } = renderHook(() => usePosts('me'));
  await waitFor(() => expect(result.current.posts).toHaveLength(1));
  vi.useFakeTimers();
  return result;
}

type Journal = Awaited<ReturnType<typeof openJournal>>;

async function save(journal: Journal, entry: { title: string; content: string }) {
  let error: string | null = null;
  await act(async () => {
    const saving = journal.current.createPost(entry);
    await vi.advanceTimersByTimeAsync(15_000);
    error = (await saving).error;
  });
  return error;
}

it('gives up after 15 seconds, and trying again posts a lost answer only once', async () => {
  const journal = await openJournal();
  db.writes = 'lost';
  expect(await save(journal, { title: 'hi', content: 'one' })).toMatch(/network error/i);

  // Fixed a typo before trying again: still the same entry.
  db.writes = 'ok';
  expect(await save(journal, { title: 'hi', content: 'one, fixed' })).toBeNull();
  expect(texts()).toEqual(['monday: good morning', 'hi: one, fixed']);
  expect(journal.current.posts.map(({ content }) => content)).toEqual([
    'one, fixed',
    'good morning',
  ]);
});

it('posts it on the second try when the first never arrived', async () => {
  const journal = await openJournal();
  db.writes = 'dropped';
  // The same words as an old entry, which must not pass for this one.
  const entry = { title: old.title, content: old.content };
  expect(await save(journal, entry)).toMatch(/network error/i);

  db.writes = 'ok';
  expect(await save(journal, entry)).toBeNull();
  expect(db.inserts).toBe(1);
  expect(db.rows).toHaveLength(2);
});

it('shows a lost entry once the composer closes, and leaves it alone after that', async () => {
  const journal = await openJournal();
  db.writes = 'lost';
  await save(journal, { title: 'hi', content: 'one' });
  await act(async () => {
    journal.current.composerClosed();
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(journal.current.posts.map(({ title }) => title)).toEqual(['hi', 'monday']);

  // A reopened composer brings the draft back: the same text is the same entry.
  db.writes = 'ok';
  expect(await save(journal, { title: 'hi', content: 'one' })).toBeNull();
  expect(db.rows).toHaveLength(2);
  expect(journal.current.posts).toHaveLength(2);
});

it('never writes a new entry over one from a composer that was closed', async () => {
  const journal = await openJournal();
  db.writes = 'lost';
  await save(journal, { title: 'hi', content: 'one' });
  act(() => journal.current.composerClosed());

  db.writes = 'ok';
  expect(await save(journal, { title: 'hi', content: 'something else' })).toBeNull();
  expect(texts()).toEqual(['monday: good morning', 'hi: one', 'hi: something else']);
});

it('says why when the server refuses it', async () => {
  const journal = await openJournal();
  db.writes = 'refused';
  expect(await save(journal, { title: 'hi', content: 'one' })).toMatch(
    /10 entries in the last hour/
  );
});

it('gives up on an edit after 15 seconds too', async () => {
  const journal = await openJournal();
  db.writes = 'dropped';
  await act(async () => {
    const saving = journal.current.updatePost('old', { content: 'edited' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await saving).error).toMatch(/network error/i);
  });
  expect(journal.current.posts[0]?.content).toBe('good morning');
});
