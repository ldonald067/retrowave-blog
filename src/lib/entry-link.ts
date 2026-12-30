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

/**
 * Where a link goes: over the selected words, or at the cursor. At the end when the
 * box has not been touched, or after a selection of several lines, which one link
 * cannot hold.
 */
export function linkSpot(text: string, selection: [number, number] | null): [number, number] {
  if (!selection) return [text.length, text.length];
  const [start, end] = selection.map((at) => Math.min(at, text.length)) as [number, number];
  return text.slice(start, end).includes('\n') ? [end, end] : [start, end];
}

/** The text with the link in it, kept apart from the words around it, and where to go on typing. */
export function insertLink(
  text: string,
  [start, end]: [number, number],
  link: string
): { text: string; cursor: number } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  // Always apart from a "!": "wow![pics](...)" is a picture in Markdown.
  const lead = !before || /[\s("']$/.test(before) ? '' : ' ';
  const trail = /^[\s.,!?;:)"']/.test(after) ? '' : ' ';
  const added = lead + link + trail;
  return { text: before + added + after, cursor: start + added.length };
}
