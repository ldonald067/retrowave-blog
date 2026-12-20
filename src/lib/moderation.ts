// Content moderation: a local regex and URL check for instant feedback, then
// the moderate-content edge function (OpenAI) for entries that will be public.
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

// Blocked adult/porn domains (common ones)
const BLOCKED_DOMAINS = [
  // Major porn sites
  'pornhub',
  'xvideos',
  'xnxx',
  'xhamster',
  'redtube',
  'youporn',
  'tube8',
  'spankbang',
  'xozilla',
  'eporner',
  'pornone',
  'thumbzilla',
  'xtube',
  'porn.com',
  'porn',
  'xxx',
  'sex.com',
  'brazzers',
  'bangbros',
  'realitykings',
  'naughtyamerica',
  'mofos',
  'fakehub',
  'teamskeet',
  'blacked',
  'tushy',
  'vixen',
  // Cam sites
  'chaturbate',
  'stripchat',
  'bongacams',
  'livejasmin',
  'cam4',
  'camsoda',
  'myfreecams',
  'flirt4free',
  // OnlyFans and similar
  'onlyfans',
  'fansly',
  'fanvue',
  'loyalfans',
  'justforfans',
  // Hentai/animated
  'hentai',
  'nhentai',
  'hanime',
  'rule34',
  'e621',
  'gelbooru',
  'danbooru',
  // Image sharing adult
  'imgur.com/a/', // Imgur albums can contain NSFW
  'redgifs',
  'gfycat', // Often used for NSFW
  // Escort/hookup
  'backpage',
  'skipthegames',
  'bedpage',
  'escortdirectory',
  // Gore/shock
  'liveleak',
  'bestgore',
  'rotten',
  'theync',
  'documenting',
  'kaotic',
  // Piracy (bonus protection)
  'thepiratebay',
  'kickass',
  '1337x',
  'rarbg',
];

// Adult content keywords in URLs
const ADULT_URL_KEYWORDS = [
  'porn',
  'xxx',
  'sex',
  'nude',
  'naked',
  'nsfw',
  'adult',
  'escort',
  'camgirl',
  'onlyfan',
  'hentai',
  'erotic',
  'fetish',
  'bdsm',
  'milf',
  // 'teen' and 'gay' deliberately omitted — extremely high false-positive rate
  // for legitimate content (e.g., "teenager", "gay rights", "teen vogue").
  // Actually-adult URLs with these terms are caught by the domain blocklist.
  'fuck',
  'pussy',
  'cock',
  'dick',
  'boob',
  'tits',
  // 'ass' deliberately omitted — matches 'class', 'massachusetts', 'bass', etc.
  'anal',
  'blowjob',
  'creampie',
  'cumshot',
  'gangbang',
  'threesome',
  'orgasm',
  'masturbat',
  'dildo',
  'vibrator',
  'stripper',
  'hooker',
  'whore',
  'slut',
];

interface ModerationResult {
  allowed: boolean;
  reason?: string;
  flagged_content?: string;
  severity: 'blocked' | 'warning' | 'clean';
}

function extractUrls(text: string): string[] {
  const urlPattern = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
  return text.match(urlPattern) || [];
}

function isBlockedUrl(url: string): { blocked: boolean; reason?: string } {
  const lowerUrl = url.toLowerCase();

  for (const domain of BLOCKED_DOMAINS) {
    if (lowerUrl.includes(domain)) {
      return {
        blocked: true,
        reason: 'Links to adult or inappropriate websites are not allowed.',
      };
    }
  }

  // Keywords count in the path, query or hostname. A URL that will not parse
  // is matched as plain text.
  for (const keyword of ADULT_URL_KEYWORDS) {
    try {
      const urlObj = new URL(url);
      const pathAndQuery = (urlObj.pathname + urlObj.search).toLowerCase();
      if (pathAndQuery.includes(keyword)) {
        return {
          blocked: true,
          reason: 'Links containing adult content are not allowed.',
        };
      }
      if (urlObj.hostname.includes(keyword)) {
        return {
          blocked: true,
          reason: 'Links to adult websites are not allowed.',
        };
      }
    } catch {
      if (lowerUrl.includes(keyword)) {
        return {
          blocked: true,
          reason: 'Links containing adult content are not allowed.',
        };
      }
    }
  }

  return { blocked: false };
}

function checkUrls(text: string): ModerationResult {
  for (const url of extractUrls(text)) {
    const result = isBlockedUrl(url);
    if (result.blocked) {
      return {
        allowed: false,
        reason: result.reason,
        flagged_content: url,
        severity: 'blocked',
      };
    }
  }

  return { allowed: true, severity: 'clean' };
}

/** The local check: blocked URLs and slur patterns. Synchronous, no network. */
export function quickContentCheck(text: string): ModerationResult {
  if (!text || text.trim().length === 0) {
    return { allowed: true, severity: 'clean' };
  }

  const urlCheck = checkUrls(text);
  if (!urlCheck.allowed) {
    return urlCheck;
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
  const response = await supabase.functions.invoke<ModerationResult>('moderate-content', {
    body: { title, content },
  });
  if (response.error || !response.data) {
    console.warn('Moderation check failed, using local check only:', response.error);
    return { allowed: true, severity: 'clean' };
  }
  return response.data;
}
