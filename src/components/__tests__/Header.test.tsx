import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import Header from '../Header';
import type { Profile } from '../../types/profile';

describe('the status box', () => {
  it('has the focus as soon as it is tapped, so the keyboard opens the first time', () => {
    render(<Header onNewPost={vi.fn()} profile={null} onSignOut={vi.fn()} />);
    fireEvent.click(screen.getByTitle('click 2 edit ur status'));
    expect(screen.getByLabelText('Set your status message')).toHaveFocus();
  });

  it('can be left after a refusal without sending the same words again', async () => {
    const onSaveStatus = vi.fn().mockResolvedValue({ error: 'no' });
    render(
      <Header onNewPost={vi.fn()} profile={null} onSignOut={vi.fn()} onSaveStatus={onSaveStatus} />
    );
    fireEvent.click(screen.getByTitle('click 2 edit ur status'));
    const box = await screen.findByLabelText('Set your status message');
    fireEvent.change(box, { target: { value: 'awful' } });
    await act(async () => fireEvent.blur(box));
    expect(onSaveStatus).toHaveBeenCalledTimes(1);

    fireEvent.focus(box);
    await act(async () => fireEvent.blur(box));
    expect(onSaveStatus).toHaveBeenCalledTimes(1);

    // Different words, or Enter, still save.
    fireEvent.change(box, { target: { value: 'better' } });
    await act(async () => fireEvent.blur(box));
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }));
    expect(onSaveStatus.mock.calls).toEqual([['awful'], ['better'], ['better']]);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing your status' }));
    expect(await screen.findByTitle('click 2 edit ur status')).toHaveTextContent(
      '~ set ur status ~'
    );
    expect(onSaveStatus).toHaveBeenCalledTimes(3);
  });

  it('takes no typing and does not close while its save is running', async () => {
    let finish!: (result: { error: string | null }) => void;
    const onSaveStatus = vi.fn(
      () => new Promise<{ error: string | null }>((resolve) => (finish = resolve))
    );
    render(
      <Header
        onNewPost={vi.fn()}
        profile={null}
        onSignOut={vi.fn()}
        onProfileClick={vi.fn()}
        onSettingsClick={vi.fn()}
        onSaveStatus={onSaveStatus}
      />
    );
    fireEvent.click(screen.getByTitle('click 2 edit ur status'));
    const box = await screen.findByLabelText('Set your status message');
    expect(box).not.toHaveAttribute('readonly');
    fireEvent.change(box, { target: { value: 'feeling ok' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    expect(box).toHaveAttribute('readonly');
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.getByLabelText('Set your status message')).toBeInTheDocument();

    await act(async () => finish({ error: 'no' }));
    expect(box).not.toHaveAttribute('readonly');
    expect(box).toHaveValue('feeling ok');
  });

  it('does not sign a phone out on a second tap where the ✕ was', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const onSignOut = vi.fn();
      const onSettingsClick = vi.fn();
      render(
        <Header
          onNewPost={vi.fn()}
          profile={null}
          onSignOut={onSignOut}
          onSettingsClick={onSettingsClick}
        />
      );
      const tapBoth = () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sign out of your account' }));
        fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
      };
      fireEvent.click(screen.getByTitle('click 2 edit ur status'));
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel editing your status' }));
      tapBoth();
      expect(onSignOut).not.toHaveBeenCalled();
      expect(onSettingsClick).not.toHaveBeenCalled();

      vi.setSystemTime(Date.now() + 1000);
      tapBoth();
      expect(onSignOut).toHaveBeenCalledOnce();
      expect(onSettingsClick).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is read out with its words, and comes in the order it is drawn', () => {
    const order = () =>
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'));
    const header = (
      <Header
        onNewPost={vi.fn()}
        profile={{ status_message: 'listening 2 the rain' } as Profile}
        onSignOut={vi.fn()}
      />
    );
    const phone = render(header);
    const status = 'Edit your status: listening 2 the rain';
    expect(order().slice(0, 3)).toEqual([status, 'Open settings', 'Sign out of your account']);
    phone.unmount();

    // Wider, the greeting row with the buttons is drawn above the status.
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(header);
    expect(order().slice(0, 3)).toEqual(['Open settings', 'Sign out of your account', status]);
    vi.unstubAllGlobals();
  });
});
