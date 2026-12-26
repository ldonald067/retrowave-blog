import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import Header from '../Header';

describe('the status box', () => {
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
