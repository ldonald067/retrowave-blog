import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } }, error: null }) },
  }),
}));

// As in notify-report's test: stub what it takes from Deno, drive the real handler.
let handler: (req: Request) => Promise<Response>;
let sentToOpenAI: (string | string[])[];

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: {
      get: (name: string) =>
        name === 'SUPABASE_PUBLISHABLE_KEYS' ? '{"default":"sb_publishable_test"}' : `test-${name}`,
    },
    serve: (fn: typeof handler) => {
      handler = fn;
    },
  });
  await import('./index.ts');
});

beforeEach(() => {
  sentToOpenAI = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((_, init) => {
    const { input } = JSON.parse(init?.body as string) as { input: string | string[] };
    sentToOpenAI.push(input);
    const results = [input].flat().map((text) => ({
      flagged: text.includes('BAD'),
      categories: { hate: text.includes('BAD'), violence: false },
    }));
    return Promise.resolve(Response.json({ results }));
  });
});
afterEach(() => vi.restoreAllMocks());

const moderate = async (title: string, content: string) => {
  const body = JSON.stringify({ title, content });
  const res = await handler(
    new Request('https://fn.test', {
      method: 'POST',
      body,
      headers: {
        Authorization: 'Bearer user-token',
        'content-length': String(new TextEncoder().encode(body).length),
      },
    })
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

describe('moderate-content', () => {
  it('sends an ordinary entry whole', async () => {
    const { body } = await moderate('hi', 'a nice day');
    expect(body).toMatchObject({ allowed: true, checked: true });
    expect(sentToOpenAI).toEqual(['hi\n\na nice day']);
  });

  it.each(['あ', '😀', 'я', '"'])(
    'checks the longest entry the app allows, in %s',
    async (char) => {
      const content = char.repeat(50_000 / char.length);
      const { status, body } = await moderate('hi', content);
      expect(status).toBe(200);
      expect(body).toMatchObject({ allowed: true, checked: true });
      expect([sentToOpenAI[0]!].flat().join('')).toBe(`hi\n\n${content}`);
    }
  );

  it('refuses a long entry when only one piece of it is flagged', async () => {
    const { body } = await moderate('hi', `${'あ'.repeat(30_000)} BAD ${'あ'.repeat(10_000)}`);
    expect(body).toMatchObject({ allowed: false, severity: 'blocked', flagged_content: 'hate' });
  });

  it('refuses an adult link without asking OpenAI, and lets an ordinary one through', async () => {
    const adult = await moderate('hi', 'see https://www.pornhub.com/x');
    expect(adult.body).toMatchObject({ allowed: false, severity: 'blocked' });
    expect(sentToOpenAI).toEqual([]);

    const ordinary = await moderate('hi', 'see https://www.rottentomatoes.com/m/mean_girls');
    expect(ordinary.body).toMatchObject({ allowed: true });
  });
});
