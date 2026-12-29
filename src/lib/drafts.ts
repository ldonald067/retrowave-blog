// Where an unfinished new entry waits on the device. PostModal writes it; deleting
// the account has to remove it, because the server cannot.

/** From before drafts belonged to an account. Only ever removed now. */
export const LEGACY_DRAFT_KEY = 'post-draft';

export const draftKey = (userId: string) => `${LEGACY_DRAFT_KEY}:${userId}`;

export function forgetDraft(userId: string): void {
  try {
    localStorage.removeItem(draftKey(userId));
    localStorage.removeItem(LEGACY_DRAFT_KEY);
  } catch {
    // Storage is blocked, so nothing was stored either.
  }
}
