/**
 * Application Constants
 * Centralized configuration for the app
 */

// Modal — swipe-to-dismiss pixel threshold (shared by PostModal, ProfileModal, Toast)
export const SWIPE_DISMISS_THRESHOLD = 80;

// Canonical public origin. MUST be used instead of window.location.origin for any
// URL a user sees, shares, or opens: inside the Capacitor WebView the origin is
// `capacitor://localhost`, which produces links nobody can open.
export const SITE_URL = 'https://retrowaveblog.com';
export const TERMS_URL = `${SITE_URL}/terms`;
export const PRIVACY_URL = `${SITE_URL}/privacy`;
export const SUPPORT_URL = `${SITE_URL}/support`;

// Age Verification
export const MIN_AGE = 13; // COPPA compliance

// Validation Rules — derived from PROFILE_LIMITS in validation.ts (single source of truth)
import { PROFILE_LIMITS } from './validation';

export const VALIDATION = {
  displayName: {
    maxLength: PROFILE_LIMITS.display_name.max,
  },
  bio: {
    maxLength: PROFILE_LIMITS.bio.max,
  },
  statusMessage: {
    maxLength: PROFILE_LIMITS.status_message.max,
  },
};

// Error Messages — Xanga voice! not corporate speak
export const ERROR_MESSAGES = {
  profile: {
    displayNameTooLong: `~ ur display name is 2 long! ${VALIDATION.displayName.maxLength} chars max ~`,
    bioTooLong: `~ ur bio is 2 long! ${VALIDATION.bio.maxLength} chars max ~`,
    statusMessageTooLong: `~ ur status is 2 long! ${VALIDATION.statusMessage.maxLength} chars max ~`,
  },
} as const;

// Success Messages — keep it fun & personal
export const SUCCESS_MESSAGES = {
  auth: {
    signedOut: '~ goodbye 👋 come back soon! ~',
  },
  profile: {
    updated: '✨ ur profile is looking gr8! ✨',
  },
  post: {
    created: '✨ ur entry is live!! 💕',
    updated: '~ entry updated! looking good ✨ ~',
    deleted: '~ entry deleted 💨 ~',
  },
  block: {
    unblocked: '~ unblocked that user ~',
  },
} as const;

// Feed — content truncation thresholds
export const FEED_EXCERPT_MAX = 300; // characters before "read more" appears

/**
 * Raised when a session could not be refreshed on resume — the user is about to
 * be signed out without having asked to be. Lives here rather than beside the
 * other auth events in `auth-callback.ts` because `capacitor.ts` raises it and
 * `auth-callback.ts` already imports `capacitor.ts`; the other direction would
 * be a cycle.
 */
export const AUTH_SESSION_EXPIRED = 'auth-session-expired';

// Mood options for posts - Xanga/LiveJournal style!
const MOODS = [
  { emoji: '😊', label: 'happy' },
  { emoji: '😁', label: 'grinning' },
  { emoji: '😄', label: 'joyful' },
  { emoji: '😆', label: 'excited' },
  { emoji: '🥰', label: 'in love' },
  { emoji: '😍', label: 'loved' },
  { emoji: '🤗', label: 'grateful' },
  { emoji: '😌', label: 'peaceful' },
  { emoji: '😇', label: 'blessed' },
  { emoji: '🥳', label: 'partying' },
  { emoji: '🤩', label: 'starstruck' },
  { emoji: '😋', label: 'yummy' },
  { emoji: '😎', label: 'cool' },
  { emoji: '🙃', label: 'silly' },
  { emoji: '😏', label: 'smirking' },
  { emoji: '🤪', label: 'crazy' },
  { emoji: '😜', label: 'playful' },
  { emoji: '🤓', label: 'nerdy' },
  { emoji: '🥸', label: 'disguised' },
  { emoji: '😴', label: 'sleepy' },
  { emoji: '🥱', label: 'tired' },
  { emoji: '😪', label: 'exhausted' },
  { emoji: '😢', label: 'sad' },
  { emoji: '😭', label: 'crying' },
  { emoji: '😔', label: 'disappointed' },
  { emoji: '😞', label: 'down' },
  { emoji: '😟', label: 'worried' },
  { emoji: '🥺', label: 'lonely' },
  { emoji: '😩', label: 'frustrated' },
  { emoji: '😫', label: 'tired of this' },
  { emoji: '💔', label: 'heartbroken' },
  { emoji: '😤', label: 'annoyed' },
  { emoji: '😠', label: 'angry' },
  { emoji: '😡', label: 'furious' },
  { emoji: '🤬', label: 'cursing' },
  { emoji: '😰', label: 'anxious' },
  { emoji: '😱', label: 'shocked' },
  { emoji: '😨', label: 'scared' },
  { emoji: '😬', label: 'awkward' },
  { emoji: '🫣', label: 'embarrassed' },
  { emoji: '😳', label: 'flustered' },
  { emoji: '🤒', label: 'sick' },
  { emoji: '🤕', label: 'hurt' },
  { emoji: '🤧', label: 'sneezing' },
  { emoji: '🤢', label: 'nauseous' },
  { emoji: '🥴', label: 'dizzy' },
  { emoji: '🤔', label: 'thoughtful' },
  { emoji: '🤨', label: 'skeptical' },
  { emoji: '😕', label: 'confused' },
  { emoji: '😐', label: 'meh' },
  { emoji: '😑', label: 'expressionless' },
  { emoji: '🙄', label: 'eye rolling' },
  { emoji: '🤐', label: 'quiet' },
  { emoji: '😶', label: 'speechless' },
  { emoji: '🫥', label: 'invisible' },
  { emoji: '😮‍💨', label: 'relieved' },
  { emoji: '🥹', label: 'touched' },
  { emoji: '✨', label: 'magical' },
  { emoji: '💫', label: 'dreamy' },
  { emoji: '⭐', label: 'stellar' },
  { emoji: '🌈', label: 'rainbow mood' },
  { emoji: '🎭', label: 'dramatic' },
  { emoji: '👻', label: 'spooky' },
  { emoji: '🤖', label: 'robotic' },
  { emoji: '👽', label: 'alien' },
] as const;

// Pre-computed Select options from MOODS — used by PostModal + ProfileModal
export const MOOD_SELECT_OPTIONS = MOODS.map((m) => ({
  value: `${m.emoji} ${m.label}`,
  label: `${m.emoji} ${m.label}`,
}));
