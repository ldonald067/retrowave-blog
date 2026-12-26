import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The function runs on Deno. It only needs env and serve from it, so a stub is
// enough to drive the real handler and see which requests it makes.
let handler: (req: Request) => Promise<Response>;

const ID = '11111111-2222-4333-8444-555555555555';
const report = {
  id: ID,
  post_id: 'aaaaaaaa-2222-4333-8444-555555555555',
  reported_user_id: 'bbbbbbbb-2222-4333-8444-555555555555',
  reporter_id: null as string | null,
  reason: 'spam',
  details: 'from the database',
  created_at: '2026-12-21T00:00:00Z',
};
let found: (typeof report)[];
let reportsToday: number;
let calls: { url: string; body?: string; headers?: HeadersInit }[];

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: {
      get: (name: string) =>
        ({
          SUPABASE_URL: 'https://db.test',
          SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test","other":"wrong"}',
        })[name] ?? `test-${name}`,
    },
    serve: (fn: typeof handler) => {
      handler = fn;
    },
  });
  await import('./index.ts');
});

beforeEach(() => {
  found = [report];
  reportsToday = 1;
  calls = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input);
    calls.push({ url, body: init?.body as string | undefined, headers: init?.headers });
    if (url.includes(`content_reports?id=eq.`)) return Promise.resolve(Response.json(found));
    if (url.includes('content_reports?created_at=')) {
      return Promise.resolve(Response.json(Array.from({ length: reportsToday }, () => ({}))));
    }
    return Promise.resolve(Response.json([]));
  });
});
afterEach(() => vi.restoreAllMocks());

const call = async (record: unknown) => {
  const res = await handler(
    new Request('https://fn.test', { method: 'POST', body: JSON.stringify({ record }) })
  );
  return { body: (await res.json()) as unknown, email: calls.find((c) => /resend/.test(c.url)) };
};

describe('notify-report', () => {
  it('emails a report that was just filed', async () => {
    const { body, email } = await call({ id: ID });
    expect(body).toEqual({ ok: true, emailed: true });
    expect(email?.body).toContain('from the database');
  });

  it('reads the database with the secret key, never as a bearer token', async () => {
    await call({ id: ID });
    const lookups = calls.filter((c) => c.url.startsWith('https://db.test/rest/'));
    expect(lookups.length).toBeGreaterThan(1);
    // The new keys are not JWTs: in an Authorization header they are refused.
    for (const { headers } of lookups) expect(headers).toEqual({ apikey: 'sb_secret_test' });
    expect(calls.find((c) => /resend/.test(c.url))?.body).not.toContain('sb_secret_test');
  });

  it('links to the website, not the app, with a readable date', async () => {
    const html = (JSON.parse((await call({ id: ID })).email!.body!) as { html: string }).html;
    // Mail apps can drop a link with the app's own scheme, and a computer cannot open one.
    expect(html).not.toContain('com.retrowave.journal');
    expect(html).toContain(`/#/report/${ID}"`);
    expect(html).toContain('Dec 21, 2026, 12:00 AM UTC');
    // Mail apps show a folded <details> open, with its label run into the text before it.
    expect(html).not.toContain('<details');
  });

  it('uses nothing from the request but the id', async () => {
    const { email } = await call({
      id: ID,
      post_id: "x' or true; --",
      reason: 'FORGED REASON',
      details: 'FORGED NOTE',
      reported_user_id: 'x&select=*',
    });
    expect(email?.body).not.toMatch(/FORGED|or true/);
    expect(calls.some((c) => c.url.includes('select=*'))).toBe(false);
  });

  it.each([undefined, null, {}, { id: 7 }, { id: 'x&select=*' }, { id: `${ID}&or=(id.neq.0)` }])(
    'asks the database nothing for a call without a real id: %j',
    async (record) => {
      const { body } = await call(record);
      expect(body).toEqual({ ok: true, emailed: false });
      expect(calls).toHaveLength(0);
    }
  );

  it('sends nothing for an id that is not a recent report', async () => {
    found = [];
    const { body, email } = await call({ id: ID });
    expect(body).toEqual({ ok: true, emailed: false });
    expect(email).toBeUndefined();
    expect(calls[0]?.url).toContain('created_at=gte.');
  });

  it('stops emailing signed-out reports at the daily cap, and signed-in ones later', async () => {
    reportsToday = 25;
    expect((await call({ id: ID })).email).toBeDefined();
    calls = [];
    reportsToday = 26;
    expect((await call({ id: ID })).email).toBeUndefined();
    found = [{ ...report, reporter_id: 'cccccccc-2222-4333-8444-555555555555' }];
    expect((await call({ id: ID })).email).toBeDefined();
    calls = [];
    reportsToday = 51;
    expect((await call({ id: ID })).email).toBeUndefined();
  });

  it('describes a reported page by its words when reported, in a one-line subject', async () => {
    const copy = { post_id: null as unknown as string, page_copy: 'mood: cruel <mood>' };
    found = [{ ...report, ...copy }];
    const plain = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation((input, init) =>
      String(input).includes('/profiles?')
        ? Promise.resolve(
            Response.json([
              { username: 'meanie', display_name: 'nice\n\u2028person', is_public: true },
            ])
          )
        : plain(input, init)
    );
    const { email } = await call({ id: ID });
    const { html, subject } = JSON.parse(email!.body!) as { html: string; subject: string };
    // Resend refuses a line break here, and then no email comes at all.
    expect(subject).toContain('“nice person”');
    expect(html).toContain('PAGE OF @meanie');
    expect(html).toContain('cruel &lt;mood&gt;');
    expect(calls.some((c) => c.url.includes('/posts?') || c.url.includes('eq.null'))).toBe(false);
  });
});
