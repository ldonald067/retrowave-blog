// Content moderation: a local regex and URL check for instant feedback, then
// the moderate-content edge function (OpenAI) for entries that will be public.
import {
  BLOCKED_LINK_REASON,
  extractUrls,
  isBlockedUrl,
} from '../../supabase/functions/_shared/blocked-links';
import { withTimeLimit } from './retry';
import { supabase } from './supabase';

// Obvious slurs and hate speech, checked client-side as a first pass.
const BLOCKED_PATTERNS = [
  // Slurs and hate speech (regex patterns)
  /\bn[i1!|]gg[e3a@][r5s]?\b/gi,
  /\bf[a@4]gg?[o0][t7]s?\b/gi,
  /\br[e3]t[a@4]rd(ed|s)?\b/gi,
  /\bk[i1!][k]+[e3]s?\b/gi,
  /\bsp[i1!][c]+s?\b/gi,
  /\bch[i1!]nks?\b/gi,
  /\bgooks?\b/gi,
  /\bw[e3]tb[a@4]cks?\b/gi,
  /\btr[a@4]nn(y|ies)\b/gi,
  /\bd[y1!]k[e3]s?\b/gi,
  // Violence
  /\bk[i1!]ll\s*(yourself|urself|your\s*self)\b/gi,
  /\bk[y1!]s\b/gi,
  /\bsuicide\s*is\s*(the\s*)?(answer|solution)\b/gi,
  // Nazi/white supremacy
  /\bh[e3][i1!]l\s*h[i1!]tl[e3]r\b/gi,
  /\b14\s*88\b/gi,
  /\bwh[i1!]t[e3]\s*p[o0]w[e3]r\b/gi,
  /\bwh[i1!]t[e3]\s*suprem/gi,
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  flagged_content?: string;
  severity: 'blocked' | 'warning' | 'clean';
  /** False when the AI never looked at it: allowed only because the check fails open. */
  checked?: boolean;
}

/** The local check: blocked URLs and slur patterns. Synchronous, no network. */
export function quickContentCheck(text: string): ModerationResult {
  if (!text || text.trim().length === 0) {
    return { allowed: true, severity: 'clean' };
  }

  const blockedUrl = extractUrls(text).find(isBlockedUrl);
  if (blockedUrl) {
    return {
      allowed: false,
      reason: BLOCKED_LINK_REASON,
      flagged_content: blockedUrl,
      severity: 'blocked',
    };
  }

  for (const pattern of BLOCKED_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      return {
        allowed: false,
        reason: 'Your post contains content that violates our community guidelines.',
        flagged_content: match[0],
        severity: 'blocked',
      };
    }
  }

  return { allowed: true, severity: 'clean' };
}

/**
 * The local check, then the moderate-content edge function. `functions.invoke`
 * sends the session's JWT, which the function verifies.
 *
 * Intentionally fails open: if the service is unavailable the local check
 * stands, so the service never becomes a single point of failure that blocks
 * all posting. Subtle harmful content may slip through during an outage, but
 * blocking every post is worse. Mirrored in the edge function.
 */
export async function moderateContent(title: string, content: string): Promise<ModerationResult> {
  const quickCheck = quickContentCheck(`${title} ${content}`);
  if (!quickCheck.allowed) {
    return quickCheck;
  }

  // Everything goes to AI moderation regardless of length — a length threshold
  // would let short harmful content that evades the regex patterns skip AI
  // review, and OpenAI's moderation endpoint is free.
  // The function gives OpenAI 5s. Past the limit the check counts as down, so a
  // stalled connection cannot hold a save forever. `invoke` has a timeout of its
  // own, but that one starts only after the sign-in is refreshed.
  const response = await withTimeLimit((signal) =>
    supabase.functions.invoke<ModerationResult>('moderate-content', {
      body: { title, content },
      signal,
    })
  ).catch((error: unknown) => ({ data: null, error }));
  if (response.error || !response.data) {
    console.warn('Moderation check failed, using local check only:', response.error);
    return { allowed: true, severity: 'clean', checked: false };
  }
  return response.data;
}
