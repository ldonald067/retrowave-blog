import { describe, it, expect } from 'vitest';
import { MIN_AGE, VALIDATION, ERROR_MESSAGES, SUCCESS_MESSAGES } from '../constants';

describe('constants', () => {
  it('MIN_AGE is 13 for COPPA compliance', () => {
    expect(MIN_AGE).toBe(13);
  });

  it('VALIDATION has correct display name limits', () => {
    expect(VALIDATION.displayName.maxLength).toBe(50);
  });

  it('VALIDATION has correct bio limit', () => {
    expect(VALIDATION.bio.maxLength).toBe(500);
  });

  it('ERROR_MESSAGES name the limit that was passed', () => {
    expect(ERROR_MESSAGES.profile.displayNameTooLong).toContain('50');
    expect(ERROR_MESSAGES.profile.bioTooLong).toContain('500');
  });

  it('SUCCESS_MESSAGES includes expected keys', () => {
    expect(SUCCESS_MESSAGES.auth.signedOut).toBeTruthy();
    expect(SUCCESS_MESSAGES.profile.updated).toBeTruthy();
    expect(SUCCESS_MESSAGES.post.created).toBeTruthy();
    expect(SUCCESS_MESSAGES.post.deleted).toBeTruthy();
  });
});
