import { describe, it, expect } from 'vitest';
import { insertLink, linkAddress, linkMarkdown, linkSpot } from '../entry-link';

describe('linkAddress', () => {
  it.each([
    ['https://www.instagram.com/p/DAb_c-1/', 'https://www.instagram.com/p/DAb_c-1/'],
    ['  tiktok.com/@dani/video/73 ', 'https://tiktok.com/@dani/video/73'],
    [
      'https://en.wikipedia.org/wiki/Xanga_(site)',
      'https://en.wikipedia.org/wiki/Xanga_%28site%29',
    ],
  ])('takes %s', (typed, address) => {
    expect(linkAddress(typed)).toBe(address);
  });

  it.each([
    '',
    'my beach pics',
    'beach',
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://files.example.com/a',
    'dani@example.com',
    'https://instagram.com@other.example/p/1',
    'https://',
  ])('refuses "%s"', (typed) => {
    expect(linkAddress(typed)).toBeNull();
  });
});

describe('linkMarkdown', () => {
  it('shows the words, or the site when there are none', () => {
    expect(linkMarkdown(' beach ', 'https://www.flickr.com/1')).toBe(
      '[beach](https://www.flickr.com/1)'
    );
    expect(linkMarkdown(' ', 'https://www.flickr.com/1')).toBe(
      '[flickr.com](https://www.flickr.com/1)'
    );
  });

  it('keeps brackets and backticks in the words from breaking the link', () => {
    expect(linkMarkdown('pics [new] `lol`', 'https://a.co/1')).toBe(
      '[pics \\[new\\] \\`lol\\`](https://a.co/1)'
    );
  });
});

describe('putting the link in', () => {
  const put = (text: string, selection: [number, number] | null) =>
    insertLink(text, linkSpot(text, selection), '[x](y)');

  it('goes at the end of a box that was never touched', () => {
    expect(put('dear diary', null)).toEqual({ text: 'dear diary [x](y) ', cursor: 18 });
    expect(put('', null)).toEqual({ text: '[x](y) ', cursor: 7 });
  });

  it('goes at the cursor, apart from the words around it', () => {
    expect(put('one two', [4, 4])).toEqual({ text: 'one [x](y) two', cursor: 11 });
    expect(put('one.', [3, 3]).text).toBe('one [x](y).');
    // Right after a "!" it would be a picture.
    expect(put('wow!', [4, 4]).text).toBe('wow! [x](y) ');
  });

  it('replaces the selected words, but not several lines', () => {
    expect(put('see my pics ok', [4, 11]).text).toBe('see [x](y) ok');
    expect(put('one\ntwo', [0, 7]).text).toBe('one\ntwo [x](y) ');
  });

  it('copes with a selection from a longer text', () => {
    expect(put('hi', [40, 50]).text).toBe('hi [x](y) ');
  });
});
