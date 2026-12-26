// The AI check for text that is about to become public without being typed into
// the composer: a public page's own words, and the entries that show once a
// private chapter is opened or the page is turned on. Entries saved from the
// composer are checked in App.tsx.
//
// Text nobody can read is never sent, because the check forwards what it is given
// to OpenAI: opening a chapter while the page is off sends nothing, and turning
// the page on checks everything it would show.
import { supabase } from './supabase';
import { requireAuth } from './auth-guard';
import { toUserMessage } from './errors';
import { moderateContent } from './moderation';
import { withRetry } from './retry';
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
    const auth = await requireAuth();
    if (auth.error) return { page: null, error: auth.error };
    const { data, error } = await withRetry(async () =>
      supabase
        .from('profiles')
        .select(
          'id, is_public, private_chapters, username, display_name, status_message, bio, current_music'
        )
        .retry(false)
        .eq('id', auth.user!.id)
        .single()
    );
    if (error) throw error;
    return { page: data, error: null };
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

/** Null when the profile save may go ahead, otherwise what to tell the user. */
export async function checkPageSave(updates: Partial<Profile>): Promise<string | null> {
  const { page, error } = await readSavedPage();
  if (error !== null) return error;

  const text = newlyPublicPageText(page, updates);
  if (text) {
    const result = await moderateContent('', text);
    if (!result.allowed) {
      return result.reason === BLOCKED_LINK_REASON
        ? result.reason
        : 'some of that cant go on a public page, try different words';
    }
  }

  const turningOn = updates.is_public === true && !page.is_public;
  if (!turningOn) return null;
  return checkEntries(
    (chapter) => !isChapterPrivate(page.private_chapters, chapter),
    'ur page stays private'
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
  const { page, error } = await readSavedPage();
  if (error !== null) return error;
  if (!page.is_public) return null;
  return checkEntries((c) => isSameChapter(c, chapter), 'this chapter stays private', cancel);
}

/** An entry's user-written text besides its title, all of it shown on a public page. */
export function entryTextToCheck(entry: {
  content: string;
  author?: string | null;
  music?: string | null;
  chapter?: string | null;
}): string {
  return [entry.content, entry.author, entry.music, entry.chapter].filter(Boolean).join('\n');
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

/**
 * Null once every entry `shows` picks has passed. An entry the AI could not look
 * at counts as not passed, unlike in the composer: this publishes many at once,
 * and trying again costs nothing.
 */
async function checkEntries(
  shows: (chapter: string | null) => boolean,
  outcome: string,
  cancel?: AbortSignal
): Promise<string | null> {
  const tooLate = `couldnt check all of it rn, so ${outcome}. try again in a minute`;
  const stopAt = Date.now() + TIME_LIMIT_MS;

  const check = async (): Promise<string | null> => {
    let failedRounds = 0;
    // Lists them again after each round, so an entry written or edited meanwhile
    // is checked too.
    for (;;) {
      // Signed out, the list comes back empty with no error, which would read as
      // nothing to check.
      const auth = await requireAuth();
      if (auth.error) return auth.error;
      const todo = (await entriesToShow(auth.user!.id, shows)).filter(
        (entry) => !passed.has(versionOf(entry))
      );
      if (todo.length === 0) return null;

      for (let i = 0; i < todo.length; i += AT_ONCE) {
        if (cancel?.aborted || Date.now() >= stopAt) return tooLate;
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
        const entries = data.filter((entry) => !entry.is_private && shows(entry.chapter));
        const results = await Promise.all(
          entries.map((entry) => moderateContent(entry.title, entryTextToCheck(entry)))
        );

        const blocked = entries[results.findIndex((result) => !result.allowed)];
        if (blocked) {
          const title =
            blocked.title.length > 40
              ? `${blocked.title.slice(0, 40).trimEnd()}...`
              : blocked.title;
          return `"${title}" has something that cant be public, so ${outcome}`;
        }

        const looked = entries.filter((_, n) => results[n]!.checked !== false);
        looked.forEach((entry) => passed.add(versionOf(entry)));
        if (looked.length < entries.length) {
          failedRounds = looked.length > 0 ? 0 : failedRounds + 1;
          if (failedRounds >= MAX_FAILED_ROUNDS) return tooLate;
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
          break;
        }
      }
    }
  };

  // The race is for a read that never answers: nothing else here would end it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve(tooLate), TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([check(), limit]);
  } catch (err) {
    return toUserMessage(err);
  } finally {
    clearTimeout(timer);
  }
}
