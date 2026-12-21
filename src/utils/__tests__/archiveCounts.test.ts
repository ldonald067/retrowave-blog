import { describe, it, expect } from 'vitest';
import { archiveCounts } from '../archiveCounts';

const chapters = [{ post_count: 40 }, { post_count: 15 }];

describe('archiveCounts', () => {
  it('counts the whole journal, not the 20 entries loaded so far', () => {
    expect(
      archiveCounts({ loaded: 20, looseLoaded: 2, hasMore: true, serverTotal: 64, chapters })
    ).toEqual({ total: 64, loose: 9 });
  });

  it('trusts the loaded entries once the last page is in, over a stale server count', () => {
    expect(
      archiveCounts({ loaded: 63, looseLoaded: 8, hasMore: false, serverTotal: 64, chapters })
    ).toEqual({ total: 63, loose: 8 });
  });

  it('leaves the total unknown rather than passing off the loaded count as it', () => {
    expect(
      archiveCounts({ loaded: 20, looseLoaded: 2, hasMore: true, serverTotal: null, chapters })
    ).toEqual({ total: null, loose: 2 });
  });

  it('never reports fewer loose entries than are already on screen', () => {
    // The chapter list and the count are separate requests, so they can disagree.
    expect(
      archiveCounts({ loaded: 20, looseLoaded: 3, hasMore: true, serverTotal: 50, chapters })
    ).toEqual({ total: 50, loose: 3 });
  });
});
