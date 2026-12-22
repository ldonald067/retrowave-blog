import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { setSession, getSession } = vi.hoisted(() => ({
  setSession: vi.fn().mockResolvedValue({ error: null }),
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
}));

vi.mock('../supabase', () => ({
  supabase: { auth: { setSession, getSession } },
}));

// isNativePlatform is read at module load, so each platform needs its own
// import. vi.resetModules + dynamic import keeps that honest.
async function loadWith(native: boolean) {
  vi.doMock('../capacitor', () => ({ isNativePlatform: native }));
  vi.resetModules();
  return import('../auth-callback');
}

const HASH = '#access_token=tok-abc&refresh_token=ref-xyz&type=signup';
const hashInUrl = () => window.location.hash;

describe('consumeAuthCallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSession.mockResolvedValue({ error: null });
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    vi.doUnmock('../capacitor');
    vi.resetModules();
  });

  it('turns a confirmation hash into a session', async () => {
    const { consumeAuthCallback } = await loadWith(true);

    await expect(consumeAuthCallback(HASH)).resolves.toEqual({ status: 'signed-in' });
    expect(setSession).toHaveBeenCalledWith({
      access_token: 'tok-abc',
      refresh_token: 'ref-xyz',
    });
  });

  it('strips the spent tokens out of the URL', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    window.history.replaceState(null, '', `/${HASH}`);

    await consumeAuthCallback(HASH);

    expect(hashInUrl()).toBe('');
  });

  it('strips the tokens even when the exchange FAILS', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    window.history.replaceState(null, '', `/${HASH}`);
    setSession.mockResolvedValueOnce({ error: new Error('token expired') });

    const result = await consumeAuthCallback(HASH);

    // The failure path is the one where credentials linger, so it is the one
    // that matters. Cleanup used to sit after an early return and never ran here.
    expect(hashInUrl()).toBe('');
    expect(result).toEqual({ status: 'error', message: expect.stringContaining('expired') });
  });

  it('strips the tokens even when setSession throws', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    window.history.replaceState(null, '', `/${HASH}`);
    setSession.mockRejectedValueOnce(new Error('network down'));

    // Previously an unhandled rejection out of a `void` call, with the tokens
    // left in the URL and nothing shown to the user.
    const result = await consumeAuthCallback(HASH);

    expect(hashInUrl()).toBe('');
    expect(result.status).toBe('error');
  });

  it('explains an expired link instead of looking like an ordinary route', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    const dead = '#error=access_denied&error_code=otp_expired&error_description=Email+link+expired';
    window.history.replaceState(null, '', `/${dead}`);

    const result = await consumeAuthCallback(dead);

    // A dead link carries no tokens at all. Without recognising the error
    // params it was indistinguishable from #/u/name — which is exactly how an
    // expired link used to dump the user back on signup with no explanation.
    expect(result).toEqual({ status: 'error', message: expect.stringContaining('expired') });
    expect(hashInUrl()).toBe('');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('ignores an ordinary route instead of clobbering it', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    window.history.replaceState(null, '', '/#/u/retrodemo');

    await expect(consumeAuthCallback('#/u/retrodemo')).resolves.toEqual({ status: 'none' });
    // A real route must survive — clearing it would break deep links.
    expect(hashInUrl()).toBe('#/u/retrodemo');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('needs both tokens — an access token alone is not a session', async () => {
    const { consumeAuthCallback } = await loadWith(true);

    await expect(consumeAuthCallback('#access_token=tok-abc')).resolves.toEqual({
      status: 'none',
    });
    expect(setSession).not.toHaveBeenCalled();
  });
});

describe('initAuthCallback', () => {
  afterEach(() => {
    vi.doUnmock('../capacitor');
    vi.resetModules();
    window.history.replaceState(null, '', '/');
  });

  it('leaves tokens alone on web, where the Supabase client already owns them', async () => {
    const { initAuthCallback } = await loadWith(false);
    window.history.replaceState(null, '', `/${HASH}`);

    initAuthCallback();
    await Promise.resolve();

    // detectSessionInUrl consumes this during client construction. Two
    // consumers racing for one set of single-use tokens is not a fallback.
    expect(setSession).not.toHaveBeenCalled();
    expect(hashInUrl()).not.toBe('');
  });

  it('explains a dead link on web too, where it used to land silently on the intro', async () => {
    // What GoTrue sends back when a confirmation link was replaced by a resend
    // (2026-09-25: the first email's link opened the site's ordinary intro).
    const { initAuthCallback, AUTH_CALLBACK_ERROR, takePendingAuthCallbackError } =
      await loadWith(false);
    const heard = vi.fn();
    window.addEventListener(AUTH_CALLBACK_ERROR, heard);
    window.history.replaceState(
      null,
      '',
      '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );

    initAuthCallback();

    expect(heard).toHaveBeenCalledOnce();
    expect(String((heard.mock.calls[0]![0] as CustomEvent).detail)).toMatch(
      /newer email replaced it/
    );
    expect(hashInUrl()).toBe('');
    expect(setSession).not.toHaveBeenCalled();
    // Nobody was listening yet in real life (this runs before React renders),
    // so the message also waits for App to take it — once.
    expect(takePendingAuthCallbackError()).toMatch(/doesn't work anymore/);
    expect(takePendingAuthCallbackError()).toBeNull();
    window.removeEventListener(AUTH_CALLBACK_ERROR, heard);
  });

  it('announces a failed callback so the UI can say something', async () => {
    const { initAuthCallback, AUTH_CALLBACK_ERROR } = await loadWith(true);
    setSession.mockResolvedValueOnce({ error: new Error('token expired') });
    const heard = vi.fn();
    window.addEventListener(AUTH_CALLBACK_ERROR, heard);
    window.history.replaceState(null, '', `/${HASH}`);

    initAuthCallback();
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());

    window.removeEventListener(AUTH_CALLBACK_ERROR, heard);
  });
});

describe('authRedirectTo', () => {
  afterEach(() => {
    vi.doUnmock('../capacitor');
    vi.resetModules();
  });

  it('sends native links to https, never the app scheme', async () => {
    const { authRedirectTo } = await loadWith(true);

    // A com.retrowave.journal:// redirect only works when the email is opened
    // on the phone running the app. Opened on a laptop the browser is handed a
    // scheme it cannot resolve and the link does nothing — a blank page, not an
    // error. That cost a signup confirmation and a password reset before it was
    // taken seriously, so this asserts the scheme is NOT used.
    expect(authRedirectTo()).toBe('https://retrowaveblog.com');
    expect(authRedirectTo()).not.toContain('com.retrowave.journal');
  });

  it('sends web signups to the current origin', async () => {
    const { authRedirectTo } = await loadWith(false);

    expect(authRedirectTo()).toBe(window.location.origin);
  });
});

describe('recovery callbacks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSession.mockResolvedValue({ error: null });
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    vi.doUnmock('../capacitor');
    vi.resetModules();
  });

  it('tells a recovery link apart from an ordinary sign-in', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    const recovery = '#access_token=tok-abc&refresh_token=ref-xyz&type=recovery';

    // Same token pair as any other callback. Without reading `type` the app
    // signs the user in and drops them on the feed, having promised a new
    // password and then never asking for one.
    await expect(consumeAuthCallback(recovery)).resolves.toEqual({ status: 'recovery' });
    // The session still has to be established — it is what authorises the change.
    expect(setSession).toHaveBeenCalled();
  });

  it('announces recovery so the app can open the new-password screen', async () => {
    const { initAuthCallback, AUTH_PASSWORD_RECOVERY } = await loadWith(true);
    const heard = vi.fn();
    window.addEventListener(AUTH_PASSWORD_RECOVERY, heard);
    window.history.replaceState(null, '', '/#access_token=a&refresh_token=b&type=recovery');

    initAuthCallback();
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());

    window.removeEventListener(AUTH_PASSWORD_RECOVERY, heard);
  });
});

describe('a link for a different account', () => {
  const token = (id: string) => `h.${btoa(JSON.stringify({ sub: id }))}.sig`;
  const hashFor = (id: string, type = 'magiclink') =>
    `#access_token=${token(id)}&refresh_token=r&type=${type}`;
  /** What the server says about the link's token, whatever the token claims. */
  const serverSays = (status: number, id = '') =>
    vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(Response.json({ id, email: `${id}@test.dev` }, { status }))
      );

  beforeEach(() => {
    vi.clearAllMocks();
    setSession.mockResolvedValue({ error: null });
    getSession.mockResolvedValue({ data: { session: { user: { id: 'me' } } }, error: null });
    localStorage.setItem('sb-127-auth-token', JSON.stringify({ user: { id: 'me' } }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    localStorage.clear();
    vi.doUnmock('../capacitor');
    vi.resetModules();
    window.history.replaceState(null, '', '/');
  });

  it.each([true, false])(
    'changes nothing until the person says yes (native: %s)',
    async (native) => {
      serverSays(200, 'someone');
      const { initAuthCallback, getHeldLink, resolveHeldLink } = await loadWith(native);
      window.history.replaceState(null, '', `/${hashFor('someone')}`);

      initAuthCallback();
      await vi.waitFor(() => expect(getHeldLink()?.email).toBe('someone@test.dev'));
      expect(setSession).not.toHaveBeenCalled();
      expect(hashInUrl()).toBe('');

      await resolveHeldLink(true);
      expect(setSession).toHaveBeenCalledExactlyOnceWith({
        access_token: token('someone'),
        refresh_token: 'r',
      });
      expect(getHeldLink()).toBeNull();
    }
  );

  it('forgets the link on no', async () => {
    serverSays(200, 'someone');
    const { consumeAuthCallback, getHeldLink, resolveHeldLink } = await loadWith(true);
    await expect(consumeAuthCallback(hashFor('someone'))).resolves.toEqual({ status: 'held' });

    await resolveHeldLink(false);
    await resolveHeldLink(true);
    expect(setSession).not.toHaveBeenCalled();
    expect(getHeldLink()).toBeNull();
  });

  it('does not ask about a link for the same account', async () => {
    serverSays(200, 'me');
    const { consumeAuthCallback } = await loadWith(true);
    await expect(consumeAuthCallback(hashFor('me'))).resolves.toEqual({ status: 'signed-in' });
  });

  it('believes the server, not the name written in the link', async () => {
    // setSession never checks an expired access token, only the refresh token
    // beside it, so "me" on the outside can be anyone's account inside.
    serverSays(403);
    const { consumeAuthCallback } = await loadWith(true);
    const refused = await consumeAuthCallback(hashFor('me'));
    expect(refused.status).toBe('error');

    serverSays(200, 'someone');
    await expect(consumeAuthCallback(hashFor('me'))).resolves.toEqual({ status: 'held' });
    expect(setSession).not.toHaveBeenCalled();
  });

  it('leaves the account alone when nobody can say whose link it is', async () => {
    const { consumeAuthCallback } = await loadWith(true);
    serverSays(503);
    expect((await consumeAuthCallback(hashFor('someone'))).status).toBe('error');

    const { AuthRetryableFetchError } = await import('@supabase/supabase-js');
    getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('offline', 0),
    });
    expect((await consumeAuthCallback(hashFor('someone'))).status).toBe('error');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('still asks for a new password after switching through a reset link', async () => {
    serverSays(200, 'someone');
    const { consumeAuthCallback, resolveHeldLink, AUTH_PASSWORD_RECOVERY } = await loadWith(true);
    const heard = vi.fn();
    window.addEventListener(AUTH_PASSWORD_RECOVERY, heard);
    await consumeAuthCallback(hashFor('someone', 'recovery'));
    expect(heard).not.toHaveBeenCalled();
    await resolveHeldLink(true);
    expect(heard).toHaveBeenCalledOnce();
    window.removeEventListener(AUTH_PASSWORD_RECOVERY, heard);
  });
});
