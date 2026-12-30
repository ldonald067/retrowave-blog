import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import MarkdownContent from '../MarkdownContent';

/**
 * Deliberately does NOT mock react-markdown.
 *
 * `PostCard.test.tsx` and `PostModal.test.tsx` both mock it, so neither would
 * notice if the lazy chunk stopped resolving — the Suspense fallback renders the
 * same text, so a permanently-broken renderer looks identical to a working one
 * in those suites. These tests exist to catch that.
 */
describe('MarkdownContent', () => {
  it('renders markdown once the chunk resolves', async () => {
    render(<MarkdownContent>{'**bold** and *italic*'}</MarkdownContent>);

    await waitFor(() => expect(document.querySelector('strong')).toBeInTheDocument());
    expect(document.querySelector('strong')).toHaveTextContent('bold');
    expect(document.querySelector('em')).toHaveTextContent('italic');
  });

  // No test for the Suspense fallback: Vite has the module resolved by the time
  // the first assertion runs, so the fallback is not observable here and any
  // test of it would be asserting a timing accident rather than behaviour. It is
  // plain text of the same string — the risk it carries is cosmetic, and the
  // failure mode that actually matters (chunk never resolves) is covered above.

  it('sanitizes embedded HTML rather than trusting post content', async () => {
    render(<MarkdownContent>{'<img src=x onerror="alert(1)">ok'}</MarkdownContent>);

    await waitFor(() => expect(screen.getByText(/ok/)).toBeInTheDocument());
    // rehype-sanitize must still be applied through the lazy boundary.
    expect(document.querySelector('img[onerror]')).toBeNull();
  });

  it('gives visitors the formatting, but no pictures and no live links', async () => {
    // A picture would make each visitor's device call a server the writer chose,
    // and a link's words can hide where it goes.
    const { container } = render(
      <MarkdownContent forVisitors>
        {'**bold** *soft* ![a cat](https://pics.example/cat.png) [my page](https://site.example/x)'}
      </MarkdownContent>
    );

    expect((await screen.findByText('bold')).tagName).toBe('STRONG');
    expect(screen.getByText('soft').tagName).toBe('EM');
    expect(container.querySelector('img, a')).toBeNull();
    expect(container).toHaveTextContent('a cat my page (https://site.example/x)');
    expect(container).not.toHaveTextContent('pics.example');
  });

  it('makes pasted addresses tappable for the writer only', async () => {
    const text = [
      'pics: https://www.instagram.com/p/DAb_c-1/, and (https://pin.it/abc).',
      '**https://a.example/b** `https://code.example` [words](https://c.example/d)',
      '- https://list.example/1',
      'glued https://e.example/_f_/g and https://nope',
    ].join('\n\n');
    const { container, rerender } = render(<MarkdownContent>{text}</MarkdownContent>);
    await waitFor(() => expect(container.querySelector('a')).toBeInTheDocument());

    const links = [...container.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['https://www.instagram.com/p/DAb_c-1/', 'https://www.instagram.com/p/DAb_c-1/'],
      ['https://pin.it/abc', 'https://pin.it/abc'],
      ['https://a.example/b', 'https://a.example/b'],
      ['words', 'https://c.example/d'],
      ['https://list.example/1', 'https://list.example/1'],
    ]);
    // In the same tab a link took the journal away, and an open entry with it.
    for (const a of links) expect(a).toHaveAttribute('target', '_blank');
    expect(container.textContent).toContain('DAb_c-1/, and (https://pin.it/abc).');

    rerender(<MarkdownContent forVisitors>{text}</MarkdownContent>);
    await waitFor(() => expect(container.querySelector('a')).toBeNull());
  });

  it.each([
    ['\u201chttps://a.co/x\u201d', 'https://a.co/x'],
    ['https://a.co/x\u2026', 'https://a.co/x'],
    ['https://a.co/x\u2014look', 'https://a.co/x'],
    ['https://a.co/x\u2019s', 'https://a.co/x'],
    ['https://a.co/x\u{1f495}\u{1f495}omg', 'https://a.co/x'],
    ['https://a.co/x\u2764\ufe0f', 'https://a.co/x'],
    ['(see https://a.co/A_(b)).', 'https://a.co/A_(b)'],
    ['(https://a.co/x)', 'https://a.co/x'],
    ['https://a.co/p/C_a-/', 'https://a.co/p/C_a-/'],
    ['https://a.co/p/C_a-', 'https://a.co/p/C_a-'],
    ['https://a.co/?q=caf\u00e9', 'https://a.co/?q=caf\u00e9'],
  ])('links only the address in %s', async (text, address) => {
    const { container } = render(<MarkdownContent>{text}</MarkdownContent>);
    await waitFor(() => expect(container.querySelector('a')).toBeInTheDocument());
    expect(container.querySelector('a')!.textContent).toBe(address);
    expect(container.textContent).toBe(text);
  });

  it('never links an address the feed cut short', async () => {
    const { container, rerender } = render(
      <MarkdownContent cut>{'**ok** look https://www.instagram.com/p/DA'}</MarkdownContent>
    );
    await waitFor(() => expect(container.querySelector('strong')).toBeInTheDocument());
    expect(container.querySelector('a')).toBeNull();

    rerender(<MarkdownContent cut>{'**ok** [my pics](https://www.insta'}</MarkdownContent>);
    await waitFor(() => expect(container.textContent).toBe('ok my pics ...'));
  });

  it('shows what was typed when it only looks like Markdown', async () => {
    // Each of these used to vanish or change: a link definition, HTML, an indented
    // paragraph, and stars taking turns with tildes.
    const typed = '[mood]: happy\n\n<rant>\nmondays\n</rant>\n\n    once upon a time\n\n~*~ xo ~*~';
    const { container } = render(<MarkdownContent>{`**b**\n\n${typed}`}</MarkdownContent>);

    expect((await screen.findByText('b')).tagName).toBe('STRONG');
    for (const words of [
      '[mood]: happy',
      '<rant> mondays </rant>',
      'once upon a time',
      '~*~ xo ~*~',
    ])
      expect(container).toHaveTextContent(words);
    expect(container.querySelector('pre, em, rant')).toBeNull();
  });

  it('keeps bold around tildes, and stars inside code', async () => {
    const { container } = render(<MarkdownContent>{'**~ hi ~** `~*~`'}</MarkdownContent>);
    expect((await screen.findByText('~ hi ~')).tagName).toBe('STRONG');
    expect(container.querySelector('code')).toHaveTextContent(/^~\*~$/);
  });

  it('keeps the spacing visitors saw before: indents, and line breaks in lists', async () => {
    const { container } = render(
      <MarkdownContent forVisitors>
        {'**roses**\n   are red\n      *violets*\n\n- milk\nand eggs'}
      </MarkdownContent>
    );
    await screen.findByText('roses');
    const [poem, item] = container.querySelectorAll('p');
    expect(poem!.textContent).toBe(
      `roses\n${'\u00a0'.repeat(3)}are red\n${'\u00a0'.repeat(6)}violets`
    );
    // A paragraph, because `.prose-line-breaks p` is what shows the line break.
    expect(item!.closest('li')).not.toBeNull();
    expect(item!.textContent).toBe('milk\nand eggs');
  });

  it.each([
    ['**b** ![](https://pics.example/a.jpg)', 'b (picture)'],
    ['**b** <me@site.example>', 'b me@site.example'],
    ['**b** <https://site.example/ü>', 'b https://site.example/ü'],
    ['**b** [mail me](mailto:me@site.example)', 'b mail me (me@site.example)'],
  ])('tells visitors %s once', async (text, shown) => {
    const { container } = render(<MarkdownContent forVisitors>{text}</MarkdownContent>);
    await screen.findByText('b');
    expect(container.textContent).toBe(shown);
  });

  it.each([
    ['**b** so [my page](https://site.example/a/ve', 'b so my page ...'],
    ['**b** so [my pa', 'b so my pa ...'],
    ['**b** then **this is bo', 'b then this is bo ...'],
    ['**b** then **', 'b then ...'],
    ['**b** 5 * 3 snake_case ok', 'b 5 * 3 snake_case ok ...'],
  ])('ends cut text %s cleanly', async (text, shown) => {
    const { container } = render(
      <MarkdownContent forVisitors cut>
        {text}
      </MarkdownContent>
    );
    await screen.findByText('b');
    expect(container.textContent).toBe(shown);
  });

  it('leaves the words on the page when the renderer will not load', async () => {
    vi.resetModules();
    vi.doMock('../../../lib/entry-markdown', () => {
      throw new Error('Failed to fetch dynamically imported module');
    });
    try {
      const { default: Fresh } = await import('../MarkdownContent');
      const { container } = render(
        <Fresh forVisitors cut>
          {'**dear** diary'}
        </Fresh>
      );
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(container).toHaveTextContent('**dear** diary ...');
    } finally {
      vi.doUnmock('../../../lib/entry-markdown');
      vi.resetModules();
    }
  });

  it('passes wrapper classes and styles through', async () => {
    const { container } = render(
      <MarkdownContent className="prose prose-sm" style={{ color: 'rgb(1, 2, 3)' }}>
        {'text'}
      </MarkdownContent>
    );

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass('prose', 'prose-sm');
    expect(wrapper.style.color).toBe('rgb(1, 2, 3)');
    await waitFor(() => expect(screen.getByText('text')).toBeInTheDocument());
  });
});
