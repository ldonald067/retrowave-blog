/**
 * How many entries the journal holds, when only some of them are loaded.
 *
 * The feed loads 20 at a time, and every count used to be the length of what was
 * loaded: "all entries 20" above chapters adding up to 64. Once the last page is
 * in, the loaded entries are the whole journal and are counted directly, which
 * also keeps the numbers right the instant an entry is added or deleted.
 */
export function archiveCounts(args: {
  loaded: number;
  looseLoaded: number;
  hasMore: boolean;
  /** Counted by the server; null when it is not known (still fetching, or failed). */
  serverTotal: number | null;
  /** From get_user_chapters, which counts every entry, loaded or not. */
  chapters: readonly { post_count: number }[];
}): { total: number | null; loose: number } {
  const { loaded, looseLoaded, hasMore, serverTotal, chapters } = args;

  if (!hasMore) return { total: loaded, loose: looseLoaded };
  if (serverTotal === null) return { total: null, loose: looseLoaded };

  const total = Math.max(serverTotal, loaded);
  const inChapters = chapters.reduce((sum, chapter) => sum + chapter.post_count, 0);
  return { total, loose: Math.max(total - inChapters, looseLoaded) };
}
