// The links a writer adds to an entry with "link a post", and the pasted addresses
// entry-markdown makes tappable for them. The post stays on the site it is on:
// nothing is uploaded, and visitors still get the address as plain text.

/** A full http(s) address, or null when it is not one. "site.com/page" gets its https. */
export function linkAddress(typed: string): string | null {
  const text = typed.trim();
  if (/\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    // A name before the site ("https://instagram.com@other.site") hides where it goes.
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    if (!/\.[a-z\d-]{2,}\.?$/i.test(url.hostname)) return null;
    // A bracket in the address would end the Markdown link early.
    return url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
  } catch {
    return null;
  }
}

/** The link as Markdown. With no words it shows the site's name. */
export function linkMarkdown(words: string, address: string): string {
  const shown = words.trim() || new URL(address).hostname.replace(/^www\./, '');
  return `[${shown.replace(/[\\`[\]]/g, '\\$&')}](${address})`;
}

/** A place in the text: a start and an end, the same when it is only the cursor. */
export type Spot = [number, number];

/** The link being added. Adding it replaces `picked`, the text at `spot`, and nothing else. */
export interface EntryLink {
  address: string;
  words: string;
  error?: string;
  spot: Spot;
  picked: string;
}

const LINK = /(!?)\[((?:\\.|[^\\[\]])*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/g;

/** What the form starts with for the picked text: the parts of a link, or its words. */
function partsOf(picked: string): { words: string; address: string } {
  const [found] = picked.matchAll(LINK);
  if (found?.[0] !== picked) return { words: picked, address: '' };
  const words = found[2]!.replace(/\\([\\`[\]])/g, '$1').replace(/\s+/g, ' ');
  return { words, address: found[3]! };
}

/**
 * Where a link goes: over the selected words, over the link the selection is in, or
 * at the cursor. At the end when the box has not been touched, or after a selection
 * of several lines, which one link cannot hold.
 */
export function linkSpot(text: string, selection: Spot | null): Spot {
  if (!selection) return [text.length, text.length];
  const [start, end] = selection.map((at) => Math.min(at, text.length)) as Spot;
  for (const found of text.matchAll(LINK)) {
    const to = found.index + found[0].length;
    // Inside a picture a link would break it, so it goes after.
    if (start < to && end > found.index) return found[1] ? [to, to] : [found.index, to];
  }
  // A triple click selects the line break after the line too.
  const chosen = text.slice(start, end).trimEnd();
  const words = chosen.trimStart();
  const last = start + chosen.length;
  return words.includes('\n') ? [last, last] : [last - words.length, last];
}

/**
 * Points the link at a cursor or a selection. Selected words become its words. Words
 * picked before stay picked when only the cursor moves, and a selection made after
 * other words were typed is left alone: adding the link would delete it.
 */
export function aimLink(link: EntryLink, text: string, selection: Spot | null): EntryLink {
  const spot = linkSpot(text, selection);
  const picked = text.slice(...spot);
  const before = partsOf(link.picked);
  if (picked ? link.words !== before.words : link.picked) return link;
  const now = partsOf(picked);
  return {
    ...link,
    spot,
    picked,
    words: picked ? now.words : link.words,
    address: link.address === before.address ? now.address : link.address,
  };
}

export const newLink = (text: string, selection: Spot | null): EntryLink =>
  aimLink({ address: '', words: '', spot: [0, 0], picked: '' }, text, selection);

/** Keeps the link on its place while the text around it is edited. */
export function followEdit(link: EntryLink, before: string, after: string): EntryLink {
  const shorter = Math.min(before.length, after.length);
  let same = 0;
  while (same < shorter && before[same] === after[same]) same++;
  let tail = 0;
  while (
    tail < shorter - same &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  const editEnd = before.length - tail;
  const moved = after.length - before.length;
  const [from, to] = link.spot;
  const start = from >= editEnd ? from + moved : Math.min(from, same);
  const end = Math.max(start, to > same && to >= editEnd ? to + moved : Math.min(to, same));
  if (after.slice(start, end) === link.picked) return { ...link, spot: [start, end] };
  // The picked words were edited: they stay, and the link goes after them.
  return { ...link, spot: [end, end], picked: '' };
}

/** Whether something in the form would be lost: an address, or changes to a link. */
export function isLinkWaiting(link: EntryLink | null): boolean {
  if (!link?.address.trim()) return false;
  const { address, words } = partsOf(link.picked);
  return link.address !== address || link.words !== words;
}

/** The text with the link in it, and where to go on typing. Null when it is not a link. */
export function insertLink(text: string, link: EntryLink): { text: string; cursor: number } | null {
  const address = linkAddress(link.address);
  if (!address) return null;
  const [start, end] = link.spot;
  const before = text.slice(0, start);
  const after = text.slice(end);
  // After "!" it would be a picture, and after a backslash not a link at all.
  let lead = /[!\\]$/.test(before) ? ' ' : '';
  let trail = '';
  // In place of words it fits where they were. At a cursor it is kept apart from the
  // words around it, but not from the marks of the formatting it is in: "** hi **"
  // is not bold.
  if (start === end) {
    if (!/(^|[\s("'\u201c\u2018])[*_~]*$/.test(before)) lead = ' ';
    if (!after || !/^[*_~]*([\s.,!?;:)"'\u201d\u2019\u2026]|$)/.test(after)) trail = ' ';
  }
  const words = link.words.trim() || partsOf(link.picked).words;
  const added = lead + linkMarkdown(words, address) + trail;
  return { text: before + added + after, cursor: start + added.length };
}
