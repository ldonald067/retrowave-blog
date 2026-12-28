import { describe, it, expect } from 'vitest';
import { LOOSE_ENTRIES, filterByChapter } from '../chapterFilter';

const posts = [
  { id: 'loose', chapter: null },
  { id: 'blank', chapter: '' },
  { id: 'missing' },
  { id: 'deep', chapter: 'deep thoughts' },
  { id: 'daily', chapter: 'daily vibes' },
];
const ids = (chapter: string | null) => filterByChapter(posts, chapter).map((post) => post.id);

describe('filterByChapter', () => {
  it('returns every entry when no chapter is picked', () => {
    expect(ids(null)).toEqual(['loose', 'blank', 'missing', 'deep', 'daily']);
  });

  it('returns only the entries of the picked chapter', () => {
    expect(ids('deep thoughts')).toEqual(['deep']);
  });

  it('returns only the entries without a chapter for loose entries', () => {
    expect(ids(LOOSE_ENTRIES)).toEqual(['loose', 'blank', 'missing']);
  });

  it('returns nothing for a chapter that is not there', () => {
    expect(ids('Deep Thoughts')).toEqual([]);
  });
});
