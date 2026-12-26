// Supabase Edge Function — emails the operator when a content report is filed.
//
// Deploy with: supabase functions deploy notify-report
// Set secret:  supabase secrets set RESEND_API_KEY=re_xxx
//
// Triggered by a Database Webhook on INSERT into public.content_reports
// (Dashboard → Database → Webhooks, type "Supabase Edge Functions").
//
// WHY THIS EXISTS
// content_reports has RLS enabled with no policies, so the queue is invisible
// to the API by design and only reachable via the dashboard. For a solo
// operator that means reports would sit unread indefinitely — and App Review
// Guideline 1.2 asks not just that reporting exists but that reports get a
// timely response. This turns the durable row into an actual signal.
//
// The email carries the reported title, an excerpt, the author's @username and
// how many times the entry has been reported, because a mail containing only
// UUIDs cannot be triaged — it can only start an investigation. Most reports
// are resolved by reading rather than acting, and this makes that possible from
// the phone.
//
// FAIL-SOFT: the report row is already committed before this runs. If the email
// fails we log and still return 200, because a webhook retry storm must never
// be able to affect the reporting path the user sees. The row remains the
// source of truth; the email is a convenience layer on top of it. Enrichment is
// fail-soft within that — if the lookups fail the mail still goes out, just
// thinner.

import { renderEmail, p, callout, escapeHtml, BRAND } from '../_shared/email.ts';
import { secretKey } from '../_shared/keys.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://retrowaveblog.com';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SECRET_KEY = secretKey();
const TO_EMAIL = 'support@retrowaveblog.com';
// Resend requires a verified sending domain — retrowaveblog.com is already
// verified there for the auth emails.
const FROM_EMAIL = 'Retrowave Journal <support@retrowaveblog.com>';
// Opens the moderation screen on the website. An https link, not the app's own
// scheme: mail apps can drop links they do not know, and a computer has nothing
// to open one with. It carries only the report id and no authority of its own:
// the screen is gated on is_admin(), so a leaked or prefetched URL grants
// nothing.
const reviewLink = (reportId: unknown) => `${SITE_URL}/#/report/${escapeHtml(reportId)}`;

/** "Dec 22, 2026, 1:37 PM UTC". The formatter's narrow space is not in every mail font. */
const formatDate = (iso: unknown) =>
  new Date(String(iso))
    .toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
    .replace(/\u202f/g, ' ') + ' UTC';

const EXCERPT_LIMIT = 600;

// WHO CAN CALL THIS: anyone. verify_jwt accepts the public key and any signed-in
// user, so the request is only a hint that a report exists. Nothing in it is
// used except the report's id, which must be a report filed moments ago. The id
// is random and never leaves the database, so only the webhook knows it.
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_REPORT_AGE_MS = 10 * 60 * 1000;

// Emails a day, from the same Resend allowance as sign-up and password mail.
// Anyone can report signed out, so those stop first and a flood of them cannot
// silence a signed-in reporter. Past the cap the report is still in the app's
// moderation screen; only the email is skipped.
const DAILY_CAP_ANONYMOUS = 25;
const DAILY_CAP_SIGNED_IN = 50;

const REASON_LABELS: Record<string, string> = {
  harassment: 'Harassment or bullying',
  adult: 'Adult or sexual content',
  violence: 'Violence or self-harm',
  spam: 'Spam or scam',
  other: 'Something else',
};

async function restGet(path: string): Promise<Record<string, unknown>[]> {
  if (!SUPABASE_URL || !SECRET_KEY) {
    console.error('notify-report: missing SUPABASE_URL or SUPABASE_SECRET_KEYS');
    return [];
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SECRET_KEY },
  });
  if (!res.ok) {
    console.error('notify-report: lookup failed', path, res.status);
    return [];
  }
  return (await res.json()) as Record<string, unknown>[];
}

/** The report as the database has it, or null if this call should send nothing. */
async function loadReport(id: unknown): Promise<Record<string, unknown> | null> {
  if (typeof id !== 'string' || !UUID.test(id)) {
    console.warn('notify-report: ignored a call without a report id');
    return null;
  }
  const since = (ms: number) => encodeURIComponent(new Date(Date.now() - ms).toISOString());
  const [row] = await restGet(
    `content_reports?id=eq.${id}&created_at=gte.${since(MAX_REPORT_AGE_MS)}` +
      '&select=id,post_id,reported_user_id,reporter_id,reason,details,created_at,page_copy'
  );
  if (!row) {
    console.warn('notify-report: no recent report with that id');
    return null;
  }
  const cap = row.reporter_id ? DAILY_CAP_SIGNED_IN : DAILY_CAP_ANONYMOUS;
  const today = await restGet(
    `content_reports?created_at=gte.${since(24 * 60 * 60 * 1000)}&select=id&limit=${cap + 1}`
  );
  if (today.length > cap) {
    console.warn('notify-report: daily email cap reached, report kept without an email', id);
    return null;
  }
  return row;
}

interface ReportContext {
  /** What was reported: an entry, or its author's public page (post_id is null). */
  kind: 'entry' | 'page';
  title?: string;
  excerpt?: string;
  isPrivate?: boolean;
  authorUsername?: string;
  reporterUsername?: string;
  reportCount?: number;
}

/** Everything needed to judge the report without opening the dashboard. */
async function loadContext(row: Record<string, unknown>): Promise<ReportContext> {
  const ctx: ReportContext = { kind: row.post_id ? 'entry' : 'page' };
  try {
    const [posts, authors, reporters, reports] = await Promise.all([
      row.post_id
        ? restGet(`posts?id=eq.${row.post_id}&select=title,content,is_private`)
        : Promise.resolve([]),
      restGet(`profiles?id=eq.${row.reported_user_id}` + '&select=username,display_name,is_public'),
      row.reporter_id
        ? restGet(`profiles?id=eq.${row.reporter_id}&select=username`)
        : Promise.resolve([]),
      restGet(
        row.post_id
          ? `content_reports?post_id=eq.${row.post_id}&select=id`
          : `content_reports?post_id=is.null&reported_user_id=eq.${row.reported_user_id}&select=id`
      ),
    ]);

    const post = posts[0];
    if (post) {
      ctx.title = String(post.title ?? '');
      const content = String(post.content ?? '');
      ctx.excerpt =
        content.length > EXCERPT_LIMIT ? `${content.slice(0, EXCERPT_LIMIT)}…` : content;
      ctx.isPrivate = Boolean(post.is_private);
    }
    const author = authors[0];
    if (author) ctx.authorUsername = String(author.username ?? '');
    if (author && ctx.kind === 'page') {
      ctx.title = String(author.display_name || author.username);
      // The page as it was reported: its owner may have changed it since.
      if (row.page_copy) ctx.excerpt = String(row.page_copy);
      ctx.isPrivate = !author.is_public;
    }
    if (reporters[0]) ctx.reporterUsername = String(reporters[0].username ?? '');
    if (reports.length) ctx.reportCount = reports.length;
  } catch (err) {
    console.error('notify-report: context lookup failed, sending thin email', err);
  }
  return ctx;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const payload = await req.json();
    if (!RESEND_API_KEY) {
      // Deliberately not an error response: the report is already saved, and
      // failing loudly here would just make the webhook retry forever.
      console.error('notify-report: RESEND_API_KEY not set — report saved but no email sent');
      return new Response(JSON.stringify({ ok: true, emailed: false }), { status: 200 });
    }

    // Supabase Database Webhooks send { type, table, record, old_record, schema }
    const row = await loadReport(payload?.record?.id);
    // One answer for every refusal, so a caller learns nothing about which ids exist.
    if (!row) {
      return new Response(JSON.stringify({ ok: true, emailed: false }), { status: 200 });
    }

    const ctx = await loadContext(row);
    const reason = REASON_LABELS[String(row.reason)] ?? String(row.reason);
    const reporter = ctx.reporterUsername
      ? `@${ctx.reporterUsername}`
      : row.reporter_id
        ? 'signed in'
        : 'anonymous visitor';
    const author = ctx.authorUsername ? `@${ctx.authorUsername}` : String(row.reported_user_id);
    const repeat =
      ctx.reportCount && ctx.reportCount > 1
        ? callout(
            `<strong>${ctx.reportCount} reports</strong> have been filed against this ${ctx.kind}.`,
            'amber'
          )
        : '';
    const alreadyPrivate = ctx.isPrivate
      ? callout(
          `This ${ctx.kind} is private right now. Unless you hid it, its author can make it ` +
            'public again: hide it to stop that.',
          'purple'
        )
      : '';

    // One line: Resend refuses a subject with a line break in it, and a name or a
    // title saved without the app can hold one.
    const subjectTitle = ctx.title
      ? `“${ctx.title.replace(/[\s\p{Cc}]+/gu, ' ').slice(0, 60)}”`
      : `${ctx.kind} ${String(row.post_id ?? row.reported_user_id).slice(0, 8)}`;

    // The operator's email, so plain English where it counts: this is a
    // decision, made quickly, often from a phone. The shell is the same as
    // every user-facing email (_shared/email.ts).
    const entry = `<div style="margin:6px 0 16px;padding:12px 16px;border:2px dotted ${BRAND.border};border-radius:10px;background:#fff8fb;">
        <p style="margin:0 0 6px;font-family:Verdana,sans-serif;font-size:11px;letter-spacing:1px;color:${BRAND.subtitle};">${ctx.kind === 'page' ? 'PAGE OF' : 'ENTRY BY'} ${escapeHtml(author)}</p>
        <p style="margin:0 0 8px;font-family:'Comic Sans MS','Comic Neue',cursive;font-size:17px;font-weight:bold;color:${BRAND.title};">${escapeHtml(ctx.title ?? '(no title)')}</p>
        <div style="white-space:pre-wrap;font-family:Verdana,sans-serif;font-size:14px;line-height:1.5;color:${BRAND.body};">${escapeHtml(ctx.excerpt ?? '(content unavailable)')}</div>
      </div>`;
    const note = row.details
      ? p('<strong>Reporter&rsquo;s note</strong>', '0 0 4px') +
        `<blockquote style="margin:0 0 14px;padding:8px 12px;border-left:4px solid ${BRAND.border};white-space:pre-wrap;font-family:Verdana,sans-serif;font-size:14px;color:${BRAND.body};">${escapeHtml(row.details)}</blockquote>`
      : '';
    const html = renderEmail({
      // Escaped: the reporter's username is user-controlled, and prod does not
      // constrain its characters (see 20260315000002, drift found 2026-09-19).
      preheader: escapeHtml(`${reason} — reported by ${reporter}`),
      heading: '~ new report 2 review ~',
      body:
        p(
          `<strong>${escapeHtml(reason)}</strong><br><span style="color:${BRAND.muted};font-size:13px;">reported by ${escapeHtml(reporter)} · ${escapeHtml(formatDate(row.created_at))}</span>`
        ) +
        repeat +
        alreadyPrivate +
        entry +
        note,
      cta: {
        href: reviewLink(row.id),
        label: '~ review it ~',
      },
      footNote:
        'Opens the moderation screen on the website, where you can hide it or dismiss the report. You must be signed in as an admin. The link grants nothing on its own.',
      signOff: '&#10024; thanks 4 keeping it kind &#10024;',
    });

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      // Bounded: a hung email must never hold the response. In delete-account the
      // account is already gone by now, and a request left hanging until the
      // platform's limit reached the app as a failure — which it then reported
      // as "nothing was removed".
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [TO_EMAIL],
        subject: `[report] ${reason} — ${subjectTitle}`,
        html,
      }),
    });

    if (!res.ok) {
      console.error('notify-report: resend failed', res.status, (await res.text()).slice(0, 300));
      return new Response(JSON.stringify({ ok: true, emailed: false }), { status: 200 });
    }

    return new Response(JSON.stringify({ ok: true, emailed: true }), { status: 200 });
  } catch (err) {
    console.error('notify-report: unexpected error', err);
    return new Response(JSON.stringify({ ok: true, emailed: false }), { status: 200 });
  }
});
