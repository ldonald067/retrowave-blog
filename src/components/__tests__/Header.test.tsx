import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import Header from '../Header';

describe('the status box', () => {
  it('has the focus as soon as it is tapped, so the keyboard opens the first time', () => {
    render(<Header onNewPost={vi.fn()} profile={null} onSignOut={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Click to edit your status'));
    expect(screen.getByLabelText('Set your status message')).toHaveFocus();
  });

  it('can be left after a refusal without sending the same words again', async () => {
    const onSaveStatus = vi.fn().mockResolvedValue({ error: 'no' });
    render(
      <Header onNewPost={vi.fn()} profile={null} onSignOut={vi.fn()} onSaveStatus={onSaveStatus} />
    );
    fireEvent.click(screen.getByTitle('Click to edit your status'));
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
    expect(await screen.findByTitle('Click to edit your status')).toHaveTextContent(
      '~ set your status ~'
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
    fireEvent.click(screen.getByTitle('Click to edit your status'));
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
});
