import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';

// When the iOS keyboard opens, initCapacitor scrolls the box being typed in back
// into view and measures the room left for it. index.css caps a textarea to that
// room: taller, its lower lines sat under the editor's buttons on an iPhone SE.

const { listeners, stub } = vi.hoisted(() => ({
  listeners: new Map<string, (info: { keyboardHeight: number }) => void>(),
  stub: () => new Proxy({}, { get: () => vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock('../supabase', () => ({ supabase: { auth: { getSession: vi.fn() } } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/app', () => ({ App: stub() }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: stub(), Style: {} }));
vi.mock('@capacitor/haptics', () => ({ Haptics: stub(), ImpactStyle: {} }));
vi.mock('@capacitor/browser', () => ({ Browser: stub() }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: stub() }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: stub(), Directory: {}, Encoding: {} }));
vi.mock('@capacitor/share', () => ({ Share: stub() }));
vi.mock('@capacitor/keyboard', () => ({
  KeyboardResize: {},
  Keyboard: {
    setResizeMode: vi.fn().mockResolvedValue(undefined),
    setAccessoryBarVisible: vi.fn().mockResolvedValue(undefined),
    addListener: vi.fn(async (name: string, fn: () => void) => {
      listeners.set(name, fn);
      return { remove: vi.fn() };
    }),
  },
}));

import { initCapacitor } from '../capacitor';

describe('opening the keyboard', () => {
  beforeAll(async () => {
    initCapacitor();
    await vi.waitFor(() => expect(listeners.has('keyboardWillShow')).toBe(true));
  });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('centres the box being typed in and measures the room around it', () => {
    document.body.innerHTML =
      '<div style="overflow-y: auto"><form><textarea></textarea></form></div>';
    // jsdom measures nothing.
    Object.defineProperty(document.body.firstElementChild!, 'clientHeight', { value: 135 });
    const box = document.querySelector('textarea')!;
    box.scrollIntoView = vi.fn();
    box.focus();

    listeners.get('keyboardWillShow')!({ keyboardHeight: 328 });
    vi.runAllTimers();

    const root = document.documentElement.style;
    expect(root.getPropertyValue('--keyboard-inset')).toBe('328px');
    expect(root.getPropertyValue('--typing-room')).toBe('119px');
    expect(box.scrollIntoView).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ block: 'center' })
    );
  });

  it.each([
    [200, 'the whole small form when there is room for it'],
    [500, 'only its field when there is not'],
  ])('shows, at %ipx tall, %s', (height) => {
    document.body.innerHTML =
      '<div style="overflow-y: auto"><div data-reveal-together><input /></div></div>';
    const [scroller, group, field] = ['body > div', '[data-reveal-together]', 'input'].map(
      (at) => document.querySelector<HTMLElement>(at)!
    );
    Object.defineProperty(scroller!, 'clientHeight', { value: 240 });
    Object.defineProperty(group!, 'offsetHeight', { value: height });
    group!.scrollIntoView = vi.fn();
    field!.scrollIntoView = vi.fn();
    field!.focus();

    listeners.get('keyboardWillShow')!({ keyboardHeight: 328 });
    vi.runAllTimers();

    expect(group!.scrollIntoView).toHaveBeenCalledTimes(height < 240 ? 1 : 0);
    expect(field!.scrollIntoView).toHaveBeenCalledTimes(height < 240 ? 0 : 1);
  });
});
