import { useCallback, useSyncExternalStore } from 'react';

/** Whether a CSS media query matches now. For what CSS cannot do; prefer `sm:` and friends. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    // jsdom has no matchMedia.
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  );
}
