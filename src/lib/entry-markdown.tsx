// How an entry's Markdown is drawn, for its writer and for visitors, and what a
// visitor ends up reading. Heavy (react-markdown is ~120 KB), so nothing on the
// startup path may import this file: MarkdownContent and publish-check load it
// when they need it.
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import type { Nodes, Parent, PhrasingContent, Root, RootContent } from 'mdast';
import type { Processor } from 'unified';
import { linkAddress } from './entry-link';

export interface EntryOptions {
  /** Someone else is reading: no pictures, and links as plain text. */
  forVisitors?: boolean;
  /** The server cut the text short, so it ends in "...". */
  cut?: boolean;
}

const CUT_END = ' ...';

/** The address as someone would type it, to tell whether a link already shows it. */
function typedAddress(address: string): string {
  const plain = address.replace(/^mailto:/i, '');
  try {
    return decodeURI(plain);
  } catch {
    return plain; // a stray % is not an encoded letter
  }
}

/**
 * What a visitor's copy of an entry leaves out. Formatting is safe to show; these
 * two are not. A picture would make every visitor's device call a server the
 * writer picked, and a link's words can hide where it goes, so the address is
 * spelled out and nothing is tappable.
 */
const VISITOR_COMPONENTS: Components = {
  img: ({ alt }) => <>{alt?.trim() ? alt : '(picture)'}</>,
  a: ({ href, children }) => {
    const shown =
      !href || (typeof children === 'string' && typedAddress(children) === typedAddress(href));
    return (
      <>
        {children}
        {shown ? null : ` (${href.replace(/^mailto:/i, '')})`}
      </>
    );
  },
};

/**
 * The writer's own links open beside the journal, not over it: a tap in the same
 * tab took the page away, and an entry being written with it. In the iPhone app
 * they open the site's own app, or Safari, where someone is signed in.
 */
const WRITER_COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => (
    <a
      {...props}
      {...(/^https?:/i.test(props.href ?? '') && {
        target: '_blank',
        rel: 'noopener noreferrer',
      })}
    />
  ),
};

/**
 * Markdown reads the stars in "~*~ hi ~*~" as italics and takes them out. A run
 * where stars and tildes take turns is decoration, so its stars are kept;
 * "**~ hi ~**" does not take turns and stays bold. Code is left alone.
 */
function keepDecorations(text: string): string {
  return text.replace(/`[^`]*`|\\[*~]|[*~]+/g, (run) =>
    /^[*~]/.test(run) && /~\*+~|\*~+\*/.test(run) ? run.replace(/\*/g, '\\*') : run
  );
}

/**
 * Off, because people type these without meaning Markdown, and the words then
 * vanished or changed: "[mood]: happy" is a hidden link definition, "<rant>" is
 * HTML (which the sanitizer drops), and an indented paragraph is a code box.
 */
const NOT_MARKDOWN = { disable: { null: ['definition', 'htmlFlow', 'htmlText', 'codeIndented'] } };

function entrySyntax(this: Processor) {
  const data = this.data() as { micromarkExtensions?: object[] };
  (data.micromarkExtensions ??= []).push(NOT_MARKDOWN);
}

function eachNode(node: Nodes, visit: (node: Nodes) => void): void {
  visit(node);
  if ('children' in node) node.children.forEach((child) => eachNode(child, visit));
}

/** Takes off a mark or a link that the cut left open: it would print as "**" or "[my page](https://si". */
function closeCut(tree: Root): void {
  const last = tree.children[tree.children.length - 1];
  if (!last) return;
  eachNode(last, (node) => {
    if (node.type !== 'text') return;
    node.value = node.value
      .replace(/!?\[([^[\]\n]*)(?:\]\([^()\s]*)? \.\.\.$/, `$1${CUT_END}`)
      .replace(/<(?:https?:|mailto:)\S* \.\.\.$/i, CUT_END.trim())
      .replace(/(^|[\s"'(])(?:\*{1,3}|_{1,3}|`+)(?=[^\s*~]|$)/g, '$1')
      .replace(/\s*(?:\*{1,3}|_{1,3}|`+) \.\.\.$/, CUT_END);
  });
}

// Also stopped by what a phone types around an address: curly quotes, "...", a long
// dash and emoji. A site writes those in code, so they are never part of a copied one.
const ADDRESS = /https?:\/\/[^\s<>"\u201c\u201d\u2018\u2019\u2026\u2014\p{So}]+/giu;

/**
 * Without what only ends the sentence: "https://a.co/x)." is "https://a.co/x", but the
 * bracket in "https://a.co/x_(y)" was opened in the address, so it stays.
 */
function withoutEnding(address: string): string {
  let extra = address.split(')').length - address.split('(').length;
  let end = address.length;
  for (; end > 0; end--) {
    const last = address[end - 1]!;
    if (last === ')' ? extra <= 0 : /[\p{L}\p{N}\p{M}\p{Cs}/#&=%+$@_-]/u.test(last)) break;
    if (last === ')') extra--;
    if (last === '(') extra++;
  }
  return address.slice(0, end);
}

/** The text with each whole address in it as a link. `next` is what follows the text. */
function splitAddresses(value: string, next: RootContent | undefined, cut: boolean) {
  const parts: PhrasingContent[] = [];
  let from = 0;
  for (const { 0: run, index } of value.matchAll(ADDRESS)) {
    const end = index + run.length;
    // The rest of the address may be missing: Markdown took part of it as
    // formatting, or the feed cut the entry here. A wrong link is worse than none.
    if (end === value.length && next && next.type !== 'break') continue;
    if (cut && !next && value.slice(end) === CUT_END) continue;
    const typed = withoutEnding(run);
    const url = linkAddress(typed);
    if (!url) continue;
    if (index > from) parts.push({ type: 'text', value: value.slice(from, index) });
    parts.push({ type: 'link', url, children: [{ type: 'text', value: typed }] });
    from = index + typed.length;
  }
  if (from < value.length) parts.push({ type: 'text', value: value.slice(from) });
  return parts;
}

/** Makes an address pasted as it is tappable. For the writer only: visitors get plain text. */
function linkAddresses(parent: Parent, cut: boolean): void {
  parent.children = parent.children.flatMap((child, i, all): RootContent[] => {
    if (child.type === 'text') return splitAddresses(child.value, all[i + 1], cut);
    if ('children' in child && child.type !== 'link') linkAddresses(child, cut);
    return [child];
  });
}

/**
 * The spacing as typed, for the page visitors read (`.prose-line-breaks` shows the
 * line breaks): the indent of each line, which Markdown drops, and list items as
 * paragraphs, the only thing that rule covers.
 */
function keepSpacing(tree: Root, source: string): void {
  const lines = source.split(/\r?\n/);
  const indentOf = (line: string | undefined) =>
    (/^[ \t]*/.exec(line ?? '')?.[0] ?? '').replace(/\t/g, '    ').replace(/ /g, '\u00a0');

  eachNode(tree, (node) => {
    if (node.type === 'list') node.spread = true;
  });
  for (const block of tree.children) {
    if (block.type !== 'paragraph') continue;
    eachNode(block, (node) => {
      if (node.type !== 'text' || !node.position) return;
      const { line, column } = node.position.start;
      const startsLine = !lines[line - 1]?.slice(0, column - 1).trim();
      node.value = node.value
        .split('\n')
        .map((part, i) => (i > 0 || startsLine ? indentOf(lines[line - 1 + i]) + part : part))
        .join('\n');
    });
  }
}

function entryLayout({ forVisitors, cut }: EntryOptions) {
  return (tree: Root, file: { value: unknown }) => {
    if (cut) closeCut(tree);
    if (forVisitors) keepSpacing(tree, String(file.value));
    else linkAddresses(tree, !!cut);
  };
}

/** The entry as React elements. Not a component, so entryTextForVisitors can read it. */
export function renderEntry(text: string, options: EntryOptions = {}): ReactElement {
  return ReactMarkdown({
    children: keepDecorations(options.cut ? `${text.trimEnd()}${CUT_END}` : text),
    remarkPlugins: [entrySyntax, [entryLayout, options]],
    rehypePlugins: [rehypeSanitize],
    components: options.forVisitors ? VISITOR_COMPONENTS : WRITER_COMPONENTS,
  });
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (!isValidElement<{ children?: ReactNode }>(node)) return '';
  if (typeof node.type === 'function') {
    return textOf((node.type as (props: object) => ReactNode)(node.props));
  }
  return textOf(node.props.children);
}

/** The words a visitor reads once the Markdown is drawn, with no marks or codes left in. */
export function entryTextForVisitors(text: string): string {
  return textOf(renderEntry(text, { forVisitors: true }));
}
