import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import PostModal from '../PostModal';
import type { Post } from '../../types/post';

// The focus trap, framer-motion and the entry renderer are the real ones: "link a
// post" moves the focus itself, and Escape goes through the trap.
vi.mock('../../hooks/useYouTubeInfo', () => ({ useYouTubeInfo: vi.fn(() => null) }));

// As in Chrome. The form's effect once handed this promise to React, which ran it as
// the clean-up: closing the form took the page down. jsdom has no scrollIntoView.
beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: () => Promise.resolve(),
  });
});
afterAll(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

const PAGE = 'https://www.instagram.com/p/DAbc123/';

function open(props: Partial<React.ComponentProps<typeof PostModal>> = {}) {
  const onSave = vi.fn(async () => {});
  const onClose = vi.fn();
  render(<PostModal onSave={onSave} onClose={onClose} {...props} />);
  return { onSave, onClose };
}
const box = () => document.getElementById('post-content') as HTMLTextAreaElement;
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });
const openForm = () => fireEvent.click(screen.getByRole('button', { name: /link a post/ }));
const address = () => screen.getByLabelText(/link 2 a photo or post/);
const words = () => screen.getByLabelText(/words 2 show/);
const paste = (text: string) => fireEvent.change(address(), { target: { value: text } });
const add = () => fireEvent.click(screen.getByRole('button', { name: '~ add link ~' }));
const save = () => fireEvent.click(screen.getByRole('button', { name: /save private entry/ }));

describe('PostModal, link a post', () => {
  it('puts the link at the cursor and goes back to the writing', () => {
    open();
    write('beach day so fun');
    box().focus();
    box().setSelectionRange(9, 9);
    openForm();
    expect(address()).toHaveFocus();
    paste(PAGE);
    fireEvent.change(words(), { target: { value: 'my pics' } });
    add();

    const text = `beach day [my pics](${PAGE}) so fun`;
    expect(box().value).toBe(text);
    expect(box()).toHaveFocus();
    expect(box().selectionStart).toBe(text.indexOf(' so fun'));
    expect(screen.queryByLabelText(/link 2 a photo or post/)).toBeNull();
  });

  it('starts with the selected words, and links those', () => {
    open();
    write('see my pics ok');
    box().focus();
    box().setSelectionRange(4, 11);
    openForm();
    expect(words()).toHaveValue('my pics');
    paste(PAGE);
    add();
    expect(box().value).toBe(`see [my pics](${PAGE}) ok`);
  });

  it('goes at the end of an entry opened 2 edit', () => {
    const post = { id: '1', title: 't', content: 'old words', is_private: true } as Post;
    open({ post, mode: 'edit' });
    openForm();
    paste(PAGE);
    add();
    expect(box().value).toBe(`old words [instagram.com](${PAGE}) `);
  });

  it('adds on Enter without saving the entry', () => {
    const { onSave } = open();
    openForm();
    paste(PAGE);
    expect(fireEvent.keyDown(address(), { key: 'Enter' })).toBe(false);
    expect(box().value).toBe(`[instagram.com](${PAGE}) `);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('says when it is not a link, or not an allowed one', () => {
    open();
    openForm();
    paste('my beach pics');
    add();
    expect(screen.getByRole('alert')).toHaveTextContent("that doesn't look like a link");
    expect(address()).toHaveFocus();
    paste('https://imgur.com/a/abc');
    add();
    expect(screen.getByRole('alert')).toHaveTextContent('Links to adult or inappropriate');
    expect(box().value).toBe('');
  });

  it('will not save while a pasted link is not in the entry yet', async () => {
    const { onSave } = open();
    write('hi');
    openForm();
    paste(PAGE);
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('add this link b4 u save');
    expect(onSave).not.toHaveBeenCalled();

    add();
    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ content: `hi [instagram.com](${PAGE}) ` })
      )
    );
  });

  it('closes the form on Escape or never mind, not the entry', () => {
    const { onClose } = open();
    write('hi');
    openForm();
    paste(PAGE);
    fireEvent.keyDown(address(), { key: 'Escape' });
    expect(screen.queryByLabelText(/link 2 a photo or post/)).toBeNull();
    expect(box()).toHaveFocus();
    openForm();
    expect(address()).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'never mind' }));
    expect(box().value).toBe('hi');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/keep/i)).toBeNull();
  });

  it('stays on the selected words while something else is fixed', () => {
    open();
    write('see my pics ok');
    box().focus();
    box().setSelectionRange(4, 11);
    openForm();
    paste(PAGE);
    box().focus();
    write('oh see my pics ok');
    box().setSelectionRange(0, 0);
    act(() => address().focus());
    add();
    expect(box().value).toBe(`oh see [my pics](${PAGE}) ok`);
  });

  it('links words selected after the form was opened, and never deletes them', () => {
    open();
    write('see my pics ok');
    openForm();
    paste(PAGE);
    box().focus();
    box().setSelectionRange(4, 11);
    act(() => address().focus());
    expect(words()).toHaveValue('my pics');
    add();
    expect(box().value).toBe(`see [my pics](${PAGE}) ok`);
  });

  it('will not close over a pasted link, but closes after never mind', () => {
    const { onClose } = open();
    const cancel = () => fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    openForm();
    paste(PAGE);
    cancel();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('add this link b4 u go');
    expect(address()).toHaveFocus();
    expect(address()).toHaveValue(PAGE);

    fireEvent.click(screen.getByRole('button', { name: 'never mind' }));
    cancel();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps a pasted link on Escape in the preview, and shows it', async () => {
    const { onClose } = open();
    write('hi');
    openForm();
    paste(PAGE);
    fireEvent.click(screen.getByRole('button', { name: '~ preview ~' }));
    const edit = await screen.findByRole('button', { name: '~ edit ~' });
    await waitFor(() => expect(document.getElementById('entry-link-address')).toBeNull());

    fireEvent.keyDown(edit, { key: 'Escape' });
    await waitFor(() => expect(address()).toHaveValue(PAGE));
    expect(screen.getByRole('alert')).toHaveTextContent('add this link b4 u go');
    expect(onClose).not.toHaveBeenCalled();
  });
});
