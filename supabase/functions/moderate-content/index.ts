// Supabase Edge Function for AI content moderation
// Deploy with: supabase functions deploy moderate-content
// Set secret: supabase secrets set OPENAI_API_KEY=your_key
// Set secret: supabase secrets set SITE_URL=https://yourapp.com
//
// INTENTIONAL FAIL-OPEN BEHAVIOR:
// When the OpenAI API is unavailable (missing key, timeout, network error,
// or non-200 response), this function returns { allowed: true }. This is
// a deliberate design choice: the client-side regex filter already catches
// obvious slurs, hate speech, and blocked URLs. Blocking ALL posts because
// the moderation API is down would be a worse user experience than the small
// risk of subtle harmful content slipping through during an outage.
// The client-side moderation.ts mirrors this same fail-open pattern.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { BLOCKED_LINK_REASON, extractUrls, isBlockedUrl } from '../_shared/blocked-links.ts';
import { publishableKey } from '../_shared/keys.ts';

// CORS: only allow the app's origins (not '*'). SITE_URL is the canonical apex
// (https://retrowaveblog.com); the www host serves the same app, so allow both.
//
// capacitor://localhost is the iOS app's own origin, and WKWebView enforces
// CORS like a browser. It was missing until 2026-09-18, so the answer to every
// call from the app carried the website's origin, the web view discarded it,
// and moderation.ts failed open — public entries posted from iPhone never
// reached the AI check. 5174 is the Vite dev port.
const SITE_URL = Deno.env.get('SITE_URL') ?? 'http://localhost:5173';
const WWW_ORIGIN = SITE_URL.replace('https://', 'https://www.');
const ALLOWED_ORIGINS = [
  SITE_URL,
  WWW_ORIGIN,
  'capacitor://localhost',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5174',
];

function corsHeaders(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

/**
 * Validate all URLs — from text content AND from embedded_links. The app runs the
 * same check first; this one does not rest on the client having done so. It is
 * still a client-side gate: an insert sent straight to the REST API never comes
 * here.
 * Returns a ModerationResult if any URL is blocked, or null if all clean.
 */
function checkAllUrls(
  title: string,
  content: string,
  embeddedLinks?: Array<{ url?: string }>
): ModerationResult | null {
  // Collect all URLs: from text + from embedded_links
  const urls = new Set<string>([...extractUrls(title), ...extractUrls(content)]);

  if (embeddedLinks) {
    for (const link of embeddedLinks) {
      if (typeof link?.url === 'string' && link.url) {
        urls.add(link.url);
      }
    }
  }

  const blockedUrl = [...urls].find(isBlockedUrl);
  if (blockedUrl) {
    return {
      allowed: false,
      reason: BLOCKED_LINK_REASON,
      flagged_content: blockedUrl,
      severity: 'blocked',
    };
  }

  return null;
}
interface ModerationRequest {
  title: string;
  content: string;
  embedded_links?: Array<{ url?: string }>;
}

interface ModerationResult {
  allowed: boolean;
  reason?: string;
  flagged_content?: string;
  severity: 'blocked' | 'warning' | 'clean';
  /** False when the AI check was skipped (fail-open) — missing key, timeout, or OpenAI error. */
  checked?: boolean;
}

function jsonResponse(
  body: ModerationResult | { error: string },
  origin: string | null,
  status = 200
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

// An entry may be 50,000 characters, and one can take 6 bytes in JSON. At 100 KB
// a long entry in Japanese was refused here, and the app let it through unchecked.
const MAX_BODY_SIZE = 320_000;

// OpenAI's checker errors on long text that is not Latin script (from about 6,000
// characters), which also lets the entry through. It takes a list of pieces.
const PIECE = /[\s\S]{1,2000}/gu;

// OpenAI fetch timeout (5 seconds)
const OPENAI_TIMEOUT_MS = 5_000;

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, origin, 405);
  }

  // Reject oversized request bodies before parsing
  const contentLength = req.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_SIZE) {
    return jsonResponse({ error: 'Request body too large' }, origin, 413);
  }

  // ── JWT Authentication ───────────────────────────────────────────────
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing or invalid Authorization header' }, origin, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const apiKey = publishableKey();

  if (!supabaseUrl || !apiKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEYS env vars');
    return jsonResponse({ error: 'Server misconfiguration' }, origin, 500);
  }

  const supabase = createClient(supabaseUrl, apiKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    console.warn('moderate-content: sign-in check failed:', authError?.message);
    return jsonResponse({ error: 'Unauthorized' }, origin, 401);
  }
  // ── End auth check ───────────────────────────────────────────────────

  try {
    const { title, content, embedded_links } = (await req.json()) as ModerationRequest;

    if (!title && !content) {
      return jsonResponse({ allowed: true, severity: 'clean' }, origin);
    }

    // URL check first: it needs no network call
    const urlResult = checkAllUrls(title ?? '', content ?? '', embedded_links);
    if (urlResult) {
      return jsonResponse(urlResult, origin);
    }

    const openaiKey = Deno.env.get('OPENAI_API_KEY');

    if (!openaiKey) {
      console.warn('OPENAI_API_KEY not configured for content moderation');
      return jsonResponse({ allowed: true, severity: 'clean', checked: false }, origin);
    }

    const text = `${title}\n\n${content}`;
    const pieces = text.match(PIECE) ?? [];

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);

    let moderationResponse: Response;
    try {
      moderationResponse = await fetch('https://api.openai.com/v1/moderations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ input: pieces.length > 1 ? pieces : text }),
        signal: controller.signal,
      });
    } catch (fetchError) {
      // Timeout or network error — fail open (intentional design choice)
      console.error('OpenAI fetch error (timeout or network):', fetchError);
      return jsonResponse({ allowed: true, severity: 'clean', checked: false }, origin);
    } finally {
      clearTimeout(timeoutId);
    }

    if (!moderationResponse.ok) {
      console.error('OpenAI moderation failed:', await moderationResponse.text());
      return jsonResponse({ allowed: true, severity: 'clean', checked: false }, origin);
    }

    const moderationData = await moderationResponse.json();
    const results = moderationData.results as
      | Array<{ flagged: boolean; categories: Record<string, boolean> }>
      | undefined;

    if (!results?.length) {
      console.error('OpenAI returned unexpected response shape:', moderationData);
      return jsonResponse({ allowed: true, severity: 'clean', checked: false }, origin);
    }

    const flaggedResults = results.filter((result) => result.flagged);
    if (flaggedResults.length > 0) {
      const flaggedCategories = [
        ...new Set(
          flaggedResults.flatMap(({ categories }) =>
            Object.keys(categories).filter((category) => categories[category])
          )
        ),
      ];

      const severeCategories = [
        'hate',
        'hate/threatening',
        'self-harm',
        'self-harm/intent',
        'sexual/minors',
        'violence/graphic',
      ];
      const isSevere = flaggedCategories.some((cat) => severeCategories.includes(cat));

      const response: ModerationResult = {
        allowed: false,
        reason: isSevere
          ? 'Your post contains content that violates our community guidelines and cannot be published.'
          : 'Your post may contain inappropriate content. Please review and revise before posting.',
        flagged_content: flaggedCategories.join(', '),
        severity: isSevere ? 'blocked' : 'warning',
      };

      return jsonResponse(response, origin);
    }

    return jsonResponse({ allowed: true, severity: 'clean', checked: true }, origin);
  } catch (error) {
    console.error('Moderation error:', error);
    return jsonResponse({ allowed: true, severity: 'clean', checked: false }, origin);
  }
});
