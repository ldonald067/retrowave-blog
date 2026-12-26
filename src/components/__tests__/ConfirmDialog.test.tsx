import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ConfirmDialog from '../ConfirmDialog';

function open(props: { loading?: boolean; canCancelWhileLoading?: boolean }) {
  const onCancel = vi.fn();
  render(
    <ConfirmDialog title="sure?" message="hm" onConfirm={vi.fn()} onCancel={onCancel} {...props} />
  );
  const dialog = screen.getByRole('alertdialog');
  const waysOut = {
    escape: () => fireEvent.keyDown(dialog, { key: 'Escape' }),
    outside: () => fireEvent.click(dialog.parentElement!),
    button: () => fireEvent.click(screen.getByRole('button', { name: 'cancel' })),
  };
  return { onCancel, waysOut };
}

describe('ConfirmDialog', () => {
  it.each(['escape', 'outside', 'button'] as const)(
    'closes by %s, but not over work that would carry on',
    (way) => {
      const idle = open({});
      idle.waysOut[way]();
      expect(idle.onCancel).toHaveBeenCalledOnce();
      document.body.innerHTML = '';

      const working = open({ loading: true });
      working.waysOut[way]();
      expect(working.onCancel).not.toHaveBeenCalled();
      document.body.innerHTML = '';

      const stoppable = open({ loading: true, canCancelWhileLoading: true });
      stoppable.waysOut[way]();
      expect(stoppable.onCancel).toHaveBeenCalledOnce();
    }
  );
});
