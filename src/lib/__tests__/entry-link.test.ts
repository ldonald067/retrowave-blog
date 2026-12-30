import { describe, it, expect } from 'vitest';
import {
  aimLink,
  followEdit,
  insertLink,
  isLinkWaiting,
  linkAddress,
  linkMarkdown,
  newLink,
  type Spot,
} from '../entry-link';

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

const PAGE = 'https://a.co/1';
const LINK = `[x](${PAGE})`;

/** The text with the part in | | selected, or the cursor at a single |. */
function marked(text: string): [string, Spot] {
  const [before, inside, after] = text.split('|') as [string, string, string?];
  return after === undefined
    ? [before + inside, [before.length, before.length]]
    : [before + inside + after, [before.length, before.length + inside.length]];
}

/** Adds a link the way the form does: what it starts with, unless something is typed. */
function put(text: string, typed: { words?: string; address?: string } = {}) {
  const [plain, spot] = marked(text);
  return insertLink(plain, { ...newLink(plain, spot), address: PAGE, ...typed })?.text;
}

describe('a link at the cursor', () => {
  it('goes at the end of a box that was never touched', () => {
    const add = (text: string) =>
      insertLink(text, { ...newLink(text, null), words: 'x', address: PAGE });
    const text = `dear diary ${LINK} `;
    expect(add('dear diary')).toEqual({ text, cursor: text.length });
    expect(add('')).toEqual({ text: `${LINK} `, cursor: LINK.length + 1 });
  });

  it.each([
    ['one |two', `one ${LINK} two`],
    ['one|.', `one ${LINK}.`],
    // Right after a "!" it would be a picture.
    ['wow!|', `wow! ${LINK} `],
    // Inside formatting: a space next to the stars would end it.
    ['so **|pics** ok', `so **${LINK} pics** ok`],
    ['so **pics|** ok', `so **pics ${LINK}** ok`],
    ['so **pics**| ok', `so **pics** ${LINK} ok`],
    ['said \u201c|\u201d ok', `said \u201c${LINK}\u201d ok`],
  ])('is kept apart from the words around it: %s', (text, result) => {
    expect(put(text, { words: 'x' })).toBe(result);
  });

  it('is nothing when the address is not one', () => {
    expect(put('hi|', { address: 'my pics' })).toBeUndefined();
  });
});

describe('a link on selected words', () => {
  it.each([
    ['see |my pics| ok', `see [my pics](${PAGE}) ok`],
    // The spaces a link gets at the cursor broke these.
    ['so **|pics|** ok', `so **[pics](${PAGE})** ok`],
    ['so *|pics|* ok', `so *[pics](${PAGE})* ok`],
    ['a \u201c|pics|\u201d b', `a \u201c[pics](${PAGE})\u201d b`],
    ['wow!|pics|', `wow! [pics](${PAGE})`],
    // A triple click takes the line break too, a double click on Windows the space.
    ['|my beach pics\n|second line', `[my beach pics](${PAGE})\nsecond line`],
    ['see |pics |ok', `see [pics](${PAGE}) ok`],
  ])('takes their place: %s', (text, result) => {
    expect(put(text)).toBe(result);
  });

  it('goes after several lines, which one link cannot hold', () => {
    expect(put('|one\ntwo\n|three', { words: 'x' })).toBe(`one\ntwo ${LINK}\nthree`);
  });

  it('keeps them when the words are cleared', () => {
    expect(put('see |my pics| ok', { words: ' ' })).toBe(`see [my pics](${PAGE}) ok`);
  });

  it('copes with a selection from a longer text', () => {
    expect(insertLink('hi', { ...newLink('hi', [40, 50]), address: PAGE })?.text).toBe(
      `hi [a.co](${PAGE}) `
    );
  });
});

describe('a link on a link', () => {
  it.each([
    'see |[pics](https://old.co/1)| ok',
    'see [|pics|](https://old.co/1) ok',
    'see [pi|cs](https://old.co/1) ok',
  ])('opens with what is there, and replaces it: %s', (text) => {
    const [plain, spot] = marked(text);
    const link = newLink(plain, spot);
    expect(link).toMatchObject({ words: 'pics', address: 'https://old.co/1' });
    expect(isLinkWaiting(link)).toBe(false);
    expect(isLinkWaiting({ ...link, address: PAGE })).toBe(true);
    expect(put(text)).toBe(`see [pics](${PAGE}) ok`);
  });

  it('reads back the words it wrote', () => {
    const text = linkMarkdown('pics [new] `lol`', 'https://en.wikipedia.org/wiki/A_%28b%29');
    expect(newLink(text, [3, 3])).toMatchObject({
      words: 'pics [new] `lol`',
      address: 'https://en.wikipedia.org/wiki/A_%28b%29',
    });
  });

  it('leaves the links next to it, and pictures, alone', () => {
    expect(put('[a](https://b.co/1)|', { words: 'x' })).toBe(`[a](https://b.co/1) ${LINK} `);
    expect(put('![a|](https://b.co/1)', { words: 'x' })).toBe(`![a](https://b.co/1) ${LINK} `);
  });
});

describe('writing while the form is open', () => {
  const text = 'see my pics ok';
  const picked = { ...newLink(text, [4, 11]), address: PAGE };

  it('stays on the picked words when only the cursor moves', () => {
    expect(aimLink(picked, text, [14, 14])).toBe(picked);
  });

  it('takes words selected later, but never in place of typed ones', () => {
    const cursor = { ...newLink(text, null), address: PAGE };
    expect(insertLink(text, aimLink(cursor, text, [4, 11]))?.text).toBe(
      `see [my pics](${PAGE}) ok`
    );
    const typed = { ...cursor, words: 'x' };
    expect(insertLink(text, aimLink(typed, text, [4, 11]))?.text).toBe(`see my pics ok ${LINK} `);
    expect(insertLink(text, aimLink(typed, text, [3, 3]))?.text).toBe(`see ${LINK} my pics ok`);
  });

  it.each([
    ['oh see my pics ok', `oh see [my pics](${PAGE}) ok`],
    ['see my pics ok lol', `see [my pics](${PAGE}) ok lol`],
    ['my pics ok', `[my pics](${PAGE}) ok`],
    ['see oh my pics ok', `see oh [my pics](${PAGE}) ok`],
    // The picked words changed: they stay, and the link goes after them.
    ['see my best pics ok', `see my best pics [my pics](${PAGE}) ok`],
    ['see ok', `see [my pics](${PAGE}) ok`],
    ['', `[my pics](${PAGE}) `],
  ])('follows an edit to "%s"', (after, result) => {
    expect(insertLink(after, followEdit(picked, text, after))?.text).toBe(result);
  });
});
