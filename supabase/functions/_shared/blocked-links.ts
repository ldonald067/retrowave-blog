// The link blocklist, used by both the app (src/lib/moderation.ts) and the
// moderate-content function. No imports, so Vite and Deno can both load it.
//
// Every entry used to match anywhere in a link, so ordinary ones were refused:
// "rotten" in rottentomatoes.com, "sex" in essex.ac.uk, "anal" in "analysis",
// "dick" in Charles_Dickens (finding 145).

/** Blocked anywhere in a link: names and words that ordinary links do not contain. */
const BLOCKED_ANYWHERE = new RegExp(
  [
    // Adult sites. "porn" also covers pornhub, youporn, eporner and the like.
    'porn',
    '\\bxxx\\b',
    'hentai',
    'nsfw',
    'onlyfan',
    'xvideos',
    'xnxx',
    'xhamster',
    'redtube',
    'spankbang',
    'xozilla',
    'thumbzilla',
    'brazzers',
    'bangbros',
    'realitykings',
    'naughtyamerica',
    'fakehub',
    'teamskeet',
    'chaturbate',
    'stripchat',
    'bongacams',
    'livejasmin',
    'camsoda',
    'camgirl',
    'myfreecams',
    'flirt4free',
    'fansly',
    'fanvue',
    'loyalfans',
    'justforfans',
    'rule34',
    'gelbooru',
    'danbooru',
    'redgifs',
    'gfycat',
    'imgur\\.com/a/', // Imgur albums can contain NSFW
    'blowjob',
    'creampie',
    'cumshot',
    'gangbang',
    'bdsm',
    // Escorts
    'skipthegames',
    'bedpage',
    'escortdirectory',
    // Gore
    'liveleak',
    'bestgore',
    'documentingreality',
    'kaotic',
    // Piracy
    'thepiratebay',
    'rarbg',
  ].join('|'),
  'i'
);

/**
 * Blocked only as a whole word of the site's name: sex.com, not essex.ac.uk, and
 * not an article about Moby-Dick. "teen", "gay" and "ass" are left out on purpose.
 */
const BLOCKED_IN_SITE_NAME = new RegExp(
  `\\b(${[
    'sex',
    'nudes?',
    'naked',
    'adult',
    'escorts?',
    'erotic',
    'fetish',
    'milfs?',
    'fuck',
    'pussy',
    'cock',
    'dick',
    'boobs?',
    'tits',
    'anal',
    'threesome',
    'orgasm',
    'masturbation',
    'dildos?',
    'vibrators?',
    'strippers?',
    'hookers?',
    'whores?',
    'sluts?',
    'tube8',
    'xtube',
    'mofos',
    'blacked',
    'tushy',
    'vixen',
    'cam4',
    'e621',
    'hanime',
    'backpage',
    'rotten',
    'theync',
    'kickass',
    '1337x',
  ].join('|')})\\b`,
  'i'
);

export const BLOCKED_LINK_REASON = 'Links to adult or inappropriate websites are not allowed.';

/** Every http(s) link in a piece of text. */
export function extractUrls(text: string): string[] {
  return text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) ?? [];
}

export function isBlockedUrl(url: string): boolean {
  const siteName = url.split(/[/?#]/)[2] ?? '';
  return BLOCKED_ANYWHERE.test(url) || BLOCKED_IN_SITE_NAME.test(siteName);
}
