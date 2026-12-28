/** Stands for "entries with no chapter" wherever a chapter name is expected. */
export const LOOSE_ENTRIES = '__loose__';

/** The entries of one chapter, the loose ones, or all of them when nothing is picked. */
export function filterByChapter<T extends { chapter?: string | null }>(
  posts: T[],
  chapter: string | null
): T[] {
  if (chapter === LOOSE_ENTRIES) return posts.filter((post) => !post.chapter);
  if (chapter) return posts.filter((post) => post.chapter === chapter);
  return posts;
}
