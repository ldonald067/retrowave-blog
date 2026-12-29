import { lazy, Suspense, useEffect } from 'react';
import type { EntryOptions } from '../../lib/entry-markdown';

const PlainText = ({ children }: { children: string }) => (
  <div style={{ whiteSpace: 'pre-wrap' }}>{children}</div>
);

/**
 * Post body rendering, split off the startup path.
 *
 * `react-markdown` + `rehype-sanitize` is ~120 KB — 15% of everything the app
 * evaluated before it could paint, for a renderer that cannot be needed until
 * posts have come back from the network. On Capacitor the bytes ship inside the
 * `.app`, so the cost is not download but parse and evaluate on the device CPU
 * during the splash screen.
 *
 * It is prefetched on idle immediately after mount, so in practice the chunk is
 * resident long before the feed request resolves and the fallback below is not
 * seen. The fallback exists for the case where it is: a slow device, or a
 * cached feed that renders instantly.
 *
 * A chunk that will not load (a weak connection, or a deploy that replaced it)
 * leaves the words unformatted. Rejecting took the whole page down with it, and
 * React keeps a rejected import, so "try again" could not bring it back.
 */
const Markdown = lazy(async () => {
  try {
    const { renderEntry } = await import('../../lib/entry-markdown');
    return {
      default: ({ children, ...options }: EntryOptions & { children: string }) =>
        renderEntry(children, options),
    };
  } catch {
    return {
      default: ({ children, cut }: EntryOptions & { children: string }) => (
        <PlainText>{cut ? `${children} ...` : children}</PlainText>
      ),
    };
  }
});

/** Warm the chunk without blocking paint. Repeated calls are free — the import is cached. */
function prefetchMarkdown(): void {
  const load = () => {
    // Failing here costs nothing: the entry itself asks again, and copes.
    import('../../lib/entry-markdown').catch(() => {});
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(load, { timeout: 2000 });
  } else {
    setTimeout(load, 0);
  }
}

interface MarkdownContentProps extends EntryOptions {
  children: string;
  /** Wrapper classes, so callers keep their own prose sizing. */
  className?: string;
  style?: React.CSSProperties;
}

export default function MarkdownContent({
  children,
  className,
  style,
  forVisitors = false,
  cut = false,
}: MarkdownContentProps) {
  useEffect(prefetchMarkdown, []);

  return (
    <div className={className} style={style}>
      <Suspense
        fallback={
          // Same text, unformatted, rather than a spinner or blank space: the
          // layout stays put and the words are readable if this is ever seen.
          <PlainText>{cut ? `${children} ...` : children}</PlainText>
        }
      >
        <Markdown forVisitors={forVisitors} cut={cut}>
          {children}
        </Markdown>
      </Suspense>
    </div>
  );
}
