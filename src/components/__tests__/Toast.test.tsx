import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render } from '@testing-library/react';
import Toast from '../Toast';

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes away on time while the page around it keeps re-rendering', () => {
    const onClose = vi.fn<() => void>();
    // App hands it a new onClose on every render, as here.
    const toast = () => <Toast message="saved" duration={3000} onClose={() => onClose()} />;
    const { rerender } = render(toast());

    for (let second = 1; second <= 3; second++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      rerender(toast());
    }

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('sits above the keyboard, which hid a refused status', () => {
    const { container } = render(<Toast message="nope" type="error" onClose={vi.fn()} />);
    expect(container.firstElementChild?.getAttribute('style')).toContain('--keyboard-inset');
  });
});
