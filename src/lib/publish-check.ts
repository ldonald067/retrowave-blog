// The AI check for text that is about to become public without being typed into
// the composer: a public page's own words, and the entries of a private chapter
// that is being opened. Entries saved from the composer are checked in App.tsx.
//
// Private text is never sent: a private page or chapter has no readers, and the
// check forwards what it is given to OpenAI.
import { supabase } from './supabase';
import { toUserMessage } from './errors';
import { moderateContent } from './moderation';
import { withRetry } from './retry';
import { BLOCKED_LINK_REASON } from '../../supabase/functions/_shared/blocked-links';
import { isSameChapter } from '../utils/chapterPrivacy';
import type { Profile } from '../types/profile';

/** What get_public_profile shows of a page's owner that they typed themselves. */
const PAGE_FIELDS = ['username', 'display_name', 'status_message', 'bio', 'current_music'] as const;

type PageText = Partial<Pick<Profile, (typeof PAGE_FIELDS)[number] | 'is_public'>>;

/**
 * The text this save would put in front of visitors for the first time: what
 * changed on a page that is already public, or all of it when the page is being
 * turned on. Empty when the page stays private.
 */
export function newlyPublicPageText(current: PageText | null, updates: PageText): string {
  const wasPublic = current?.is_public ?? false;
  if (!(updates.is_public ?? wasPublic)) return '';
  const next = { ...current, ...updates };
  return PAGE_FIELDS.filter((field) => !wasPublic || next[field] !== current?.[field])
    .map((field) => next[field])
    .filter(Boolean)
    .join('\n');
}

/** Null when the save may go ahead, otherwise what to tell the user. */
export async function checkPageText(
  current: PageText | null,
  updates: PageText
): Promise<string | null> {
  const text = newlyPublicPageText(current, updates);
  if (!text) return null;
  const result = await moderateContent('', text);
  if (result.allowed) return null;
  return result.reason === BLOCKED_LINK_REASON
    ? result.reason
    : 'some of that cant go on a public page, try different words';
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

/** The chapter's entries that would show once it is public. Matched like the server does. */
async function entryIdsToOpen(userId: string, chapter: string): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += ID_PAGE) {
    const { data, error } = await withRetry(async () =>
      supabase
        .from('posts')
        .select('id, chapter')
        .eq('user_id', userId)
        .eq('is_private', false)
        .not('chapter', 'is', null)
        .order('id')
        .range(from, from + ID_PAGE - 1)
        .retry(false)
    );
    if (error) throw error;
    ids.push(...data.filter((row) => isSameChapter(row.chapter, chapter)).map((row) => row.id));
    if (data.length < ID_PAGE) return ids;
  }
}

/**
 * Null when the chapter may be opened, otherwise what to tell the user. If the
 * entries cannot be read, it stays private: only the AI service itself fails open.
 */
export async function checkChapterEntries(userId: string, chapter: string): Promise<string | null> {
  try {
    const ids = await entryIdsToOpen(userId, chapter);
    for (let i = 0; i < ids.length; i += AT_ONCE) {
      const { data, error } = await withRetry(async () =>
        supabase
          .from('posts')
          .select('title, content, author, music, chapter')
          .in('id', ids.slice(i, i + AT_ONCE))
          .retry(false)
      );
      if (error) throw error;
      const results = await Promise.all(
        data.map((entry) => moderateContent(entry.title, entryTextToCheck(entry)))
      );
      const blocked = data[results.findIndex((result) => !result.allowed)];
      if (blocked) {
        const title =
          blocked.title.length > 40 ? `${blocked.title.slice(0, 40).trimEnd()}...` : blocked.title;
        return `"${title}" has something that cant be public, so this chapter stays private`;
      }
    }
    return null;
  } catch (err) {
    return toUserMessage(err);
  }
}
