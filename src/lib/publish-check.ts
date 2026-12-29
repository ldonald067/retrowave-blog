// The AI check for text that is about to become public without being typed into
// the composer: a public page's own words, and the entries that show once a
// private chapter is opened or the page is turned on. Entries saved from the
// composer are checked in App.tsx.
//
// The check forwards what it is given to OpenAI, so nothing private is sent, and
// opening a chapter while the page is off sends nothing. What is opened is checked
// whole, though the page lists only the newest 50 entries: an older one moves up
// when a newer one goes, and nothing would check it then.
import { supabase } from './supabase';
import { requireAuth } from './auth-guard';
import { toUserMessage } from './errors';
import { moderateContent, quickContentCheck, type ModerationResult } from './moderation';
import { withRetry, withTimeLimit } from './retry';
import { BLOCKED_LINK_REASON } from '../../supabase/functions/_shared/blocked-links';
import { isChapterPrivate, isSameChapter } from '../utils/chapterPrivacy';
import type { Profile } from '../types/profile';

/** What get_public_profile shows of a page's owner that they typed themselves. */
const PAGE_FIELDS = ['username', 'display_name', 'status_message', 'bio', 'current_music'] as const;

type PageText = Partial<Pick<Profile, (typeof PAGE_FIELDS)[number] | 'is_public'>>;
type SavedPage = Pick<
  Profile,
  (typeof PAGE_FIELDS)[number] | 'id' | 'is_public' | 'private_chapters'
>;

/**
 * The page as the database has it now. The loaded profile can be older: a page
 * turned on, or a chapter hidden, on another device does not reach this one until
 * the app is next opened.
 */
export async function readSavedPage(): Promise<
  { page: SavedPage; error: null } | { page: null; error: string }
> {
  try {
    return await withTimeLimit(async () => {
      const auth = await requireAuth();
      if (auth.error !== null) return { page: null, error: auth.error };
      const { data, error } = await withRetry(async () =>
        supabase
          .from('profiles')
          .select(
            'id, is_public, private_chapters, username, display_name, status_message, bio, current_music'
          )
          .retry(false)
          .eq('id', auth.user.id)
          .single()
      );
      if (error) throw error;
      return { page: data, error: null };
    });
  } catch (err) {
    return { page: null, error: toUserMessage(err) };
  }
}

/**
 * The text this save would put in front of visitors for the first time: what
 * changed on a page that is already public, or all of it when the page is being
 * turned on. Empty when the page stays private.
 */
export function newlyPublicPageText(current: PageText, updates: PageText): string {
  const wasPublic = current.is_public ?? false;
  if (!(updates.is_public ?? wasPublic)) return '';
  const next = { ...current, ...updates };
  return PAGE_FIELDS.filter((field) => !wasPublic || next[field] !== current[field])
    .map((field) => next[field])
    .filter(Boolean)
    .join('\n');
}

const PAGE_STAYS = 'ur page stays private';
const couldntCheck = (outcome: string) =>
  `couldnt check all of it rn, so ${outcome}. try again in a minute`;

/**
 * Null when the profile save may go ahead, otherwise what to tell the user. Ask
 * `cancel` before saving: once it is aborted the answer means nothing.
 */
export async function checkPageSave(
  updates: Partial<Profile>,
  cancel?: AbortSignal
): Promise<string | null> {
  const { page, error } = await readSavedPage();
  if (error !== null) return error;
  if (cancel?.aborted) return null; // so that nothing more is sent to the AI

  const turningOn = updates.is_public === true && !page.is_public;
  const text = newlyPublicPageText(page, updates);
  if (text) {
    const result = await moderateContent('', text);
    if (!result.allowed) {
      return result.reason === BLOCKED_LINK_REASON
        ? result.reason
        : 'some of that cant go on a public page, try different words';
    }
    // One new line on a page that is already up goes through, as in the composer.
    if (turningOn && result.checked === false) return couldntCheck(PAGE_STAYS);
  }

  if (!turningOn) return null;
  return checkEntries(
    (saved, chapter) => !isChapterPrivate(saved.private_chapters, chapter),
    PAGE_STAYS,
    cancel
  );
}

/**
 * Null when the chapter may be opened, otherwise what to tell the user. With the
 * page off nobody can read it, so nothing is sent.
 */
export async function checkChapterEntries(
  chapter: string,
  cancel?: AbortSignal
): Promise<string | null> {
  return checkEntries(
    (saved, c) => saved.is_public === true && isSameChapter(c, chapter),
    'this chapter stays private',
    cancel
  );
}

/** An entry's user-written text besides its title, all of it shown on a public page. */
function entryTextToCheck(entry: {
  content: string;
  author?: string | null;
  music?: string | null;
  chapter?: string | null;
}): string {
  return [entry.content, entry.author, entry.music, entry.chapter].filter(Boolean).join('\n');
}

let renderer: Promise<typeof import('./entry-markdown')> | null = null;

/** Loaded once, for a chapter of hundreds of entries. A failed load is tried again. */
function loadRenderer() {
  renderer ??= import('./entry-markdown').catch((err: unknown) => {
    renderer = null;
    throw err;
  });
  return renderer;
}

/**
 * Checks an entry that visitors will read, as it was typed and as the page shows
 * it. Markdown takes its marks out on the way, so "b**a**d" and "b&#97;d" pass a
 * filter that only sees them typed. The server gets the version visitors read.
 */
export async function moderateEntry(
  entry: Parameters<typeof entryTextToCheck>[0] & { title: string }
): Promise<ModerationResult> {
  const typed = entryTextToCheck(entry);
  const quick = quickContentCheck(`${entry.title} ${typed}`);
  if (!quick.allowed) return quick;

  let content: string;
  try {
    // On the web this can be a download, and the save waits for it.
    const { entryTextForVisitors } = await withTimeLimit(loadRenderer);
    content = entryTextForVisitors(entry.content);
  } catch (err) {
    // The renderer would not load. As with the AI: allowed, but not checked.
    console.warn('[publish-check] could not read the entry as visitors will:', err);
    return { ...(await moderateContent(entry.title, typed)), checked: false };
  }
  return moderateContent(entry.title, entryTextToCheck({ ...entry, content }));
}

const ID_PAGE = 1000; // PostgREST returns at most this many rows
const AT_ONCE = 5;
const TIME_LIMIT_MS = 45_000;
// OpenAI allows so much text a minute, and a long chapter can reach that.
const PAUSE_MS = 5_000;
const MAX_FAILED_ROUNDS = 3;

type EntryVersion = { id: string; updated_at: string };
const versionOf = (entry: EntryVersion) => `${entry.id} ${entry.updated_at}`;

/**
 * Entries that passed, as they were then, until the app is reloaded. Trying again
 * after the time limit carries on from here instead of starting over.
 */
const passed = new Set<string>();

/** The entries `shows` picks that are not marked private. */
async function entriesToShow(userId: string, shows: (chapter: string | null) => boolean) {
  const found: EntryVersion[] = [];
  for (let from = 0; ; from += ID_PAGE) {
    const { data, error } = await withRetry(async () =>
      supabase
        .from('posts')
        .select('id, chapter, updated_at')
        .eq('user_id', userId)
        .eq('is_private', false)
        .order('id')
        .range(from, from + ID_PAGE - 1)
        .retry(false)
    );
    if (error) throw error;
    found.push(...data.filter((row) => shows(row.chapter)));
    if (data.length < ID_PAGE) return found;
  }
}

const shortTitle = (title: string) =>
  title.length > 40 ? `${title.slice(0, 40).trimEnd()}...` : title;

/**
 * Null once every entry `shows` picks has passed. An entry the AI could not look
 * at counts as not passed, unlike in the composer: this publishes many at once,
 * and trying again costs nothing.
 */
async function checkEntries(
  shows: (saved: SavedPage, chapter: string | null) => boolean,
  outcome: string,
  cancel?: AbortSignal
): Promise<string | null> {
  const stopAt = Date.now() + TIME_LIMIT_MS;
  let all: EntryVersion[] = [];
  /** Titles, by id, of the entries the AI could not look at this time. */
  const failed = new Map<string, string>();
  const notPassed = () => all.filter((entry) => !passed.has(versionOf(entry)));

  /** What to say when it stops early. */
  const stoppedEarly = (): string => {
    const left = notPassed();
    if (left.length === 0) return couldntCheck(outcome); // it was still reading the list
    const done = all.length - left.length;
    // The AI answers for the others, so it may never answer for these: OpenAI can
    // refuse a very long entry every time.
    const onlyFailedLeft = left.every(({ id }) => failed.has(id));
    if (onlyFailedLeft && (done > 0 || all.length === 1)) {
      const title = shortTitle(failed.get(left[0]!.id)!);
      return left.length === 1
        ? `couldnt check "${title}", so ${outcome}. try again in a minute, or mark that entry private`
        : `couldnt check "${title}" + ${left.length - 1} more, so ${outcome}. try again in a minute, or mark those entries private`;
    }
    if (done > 0) {
      return `checked ${done} of ${all.length} entries, so ${outcome} 4 now. try again in a minute 2 keep going`;
    }
    return couldntCheck(outcome);
  };

  const check = async (): Promise<string | null> => {
    let failedRounds = 0;
    // Reads the page and lists its entries again after each round, so an entry
    // written or edited meanwhile is checked too, and so is a chapter opened on
    // another device.
    for (;;) {
      const { page, error: pageError } = await readSavedPage();
      if (pageError !== null) return pageError;
      // Signed out, the list comes back empty with no error, which would read as
      // nothing to check.
      const auth = await requireAuth();
      if (auth.error !== null) return auth.error;
      all = await entriesToShow(page.id, (chapter) => shows(page, chapter));
      // Failed ones last, so that one of them does not hold up the rest.
      const todo = notPassed().sort((a, b) => Number(failed.has(a.id)) - Number(failed.has(b.id)));
      if (todo.length === 0) return null;

      for (let i = 0; i < todo.length; i += AT_ONCE) {
        if (cancel?.aborted || Date.now() >= stopAt) return stoppedEarly();
        const { data, error } = await withRetry(async () =>
          supabase
            .from('posts')
            .select('id, updated_at, is_private, title, content, author, music, chapter')
            .in(
              'id',
              todo.slice(i, i + AT_ONCE).map(({ id }) => id)
            )
            .retry(false)
        );
        if (error) throw error;
        // One made private since the list was read must not be sent.
        const entries = data.filter((entry) => !entry.is_private && shows(page, entry.chapter));
        const results = await Promise.all(entries.map((entry) => moderateEntry(entry)));

        const blocked = entries[results.findIndex((result) => !result.allowed)];
        if (blocked) {
          return `"${shortTitle(blocked.title)}" has something that cant be public, so ${outcome}`;
        }

        const missed = entries.filter((_, n) => results[n]!.checked === false);
        missed.forEach((entry) => failed.set(entry.id, entry.title));
        entries
          .filter((entry) => !missed.includes(entry))
          .forEach((entry) => passed.add(versionOf(entry)));
        if (missed.length > 0) {
          failedRounds = missed.length < entries.length ? 0 : failedRounds + 1;
          if (failedRounds >= MAX_FAILED_ROUNDS) return stoppedEarly();
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
          break;
        }
      }
    }
  };

  // The race is for a read that never answers: nothing else here would end it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve(stoppedEarly()), TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([check(), limit]);
  } catch (err) {
    return toUserMessage(err);
  } finally {
    clearTimeout(timer);
  }
}
