import { describe, it, expect, vi, afterEach } from 'vitest';
import { youtubeTitleCache } from '../cache';

const HOUR = 60 * 60 * 1000;

describe('youtubeTitleCache', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('has nothing for a video it has not seen', () => {
    expect(youtubeTitleCache.has('unseen')).toBe(false);
    expect(youtubeTitleCache.get('unseen')).toBeUndefined();
  });

  it('keeps a title', () => {
    youtubeTitleCache.set('abc123', 'Never Gonna Give You Up');
    expect(youtubeTitleCache.get('abc123')).toBe('Never Gonna Give You Up');
  });

  it('remembers a failed lookup', () => {
    youtubeTitleCache.set('bad-id', null);
    expect(youtubeTitleCache.has('bad-id')).toBe(true);
    expect(youtubeTitleCache.get('bad-id')).toBeNull();
  });

  it('forgets after an hour', () => {
    vi.useFakeTimers();
    youtubeTitleCache.set('old', 'title');
    vi.advanceTimersByTime(HOUR - 1);
    expect(youtubeTitleCache.has('old')).toBe(true);
    vi.advanceTimersByTime(2);
    expect(youtubeTitleCache.has('old')).toBe(false);
  });

  it('drops the oldest title once it holds 200', () => {
    vi.useFakeTimers();
    for (let i = 0; i <= 200; i++) {
      youtubeTitleCache.set(`full-${i}`, 'title');
      vi.advanceTimersByTime(1);
    }
    expect(youtubeTitleCache.has('full-0')).toBe(false);
    expect(youtubeTitleCache.has('full-1')).toBe(true);
    expect(youtubeTitleCache.has('full-200')).toBe(true);
  });
});
