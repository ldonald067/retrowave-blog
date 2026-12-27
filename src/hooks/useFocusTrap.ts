import { useEffect, useRef, useCallback, type RefObject } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open traps, newest last: a key pressed while nothing has the focus is for that one. */
const openTraps: RefObject<HTMLElement | null>[] = [];

/**
 * Traps keyboard focus within a container element.
 * When active, Tab/Shift+Tab cycle through focusable children.
 * On mount: focuses the first focusable element.
 * On unmount: restores focus to the previously-focused element.
 *
 * Also handles Escape key — calls `onEscape` if provided.
 * Focusable element list is re-queried on every Tab press so
 * dynamic content (e.g. AvatarPicker opening) is always captured.
 *
 * Both keys also work when nothing has the focus. A save button that is disabled
 * while it saves loses it, and Escape did nothing after a save that failed.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void
) {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;

      if (e.key === 'Escape' && onEscape) {
        e.preventDefault();
        onEscape();
        return;
      }

      if (e.key !== 'Tab') return;

      // Re-query focusable elements on every Tab press to handle dynamic content
      const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusable.length === 0) return;

      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;

      if (!container.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey) {
        // Shift+Tab: if focus is on the first element, wrap to last
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        // Tab: if focus is on the last element, wrap to first
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    },
    [containerRef, onEscape]
  );

  // Focus management runs ONLY when the trap opens or closes. It must not depend
  // on handleKeyDown: PostModal's onEscape is re-created on every keystroke (its
  // isDirty dep chain includes the field values), so re-running this effect would
  // yank focus out of the input the user is typing in after a single character.
  useEffect(() => {
    if (!active) return;

    const container = containerRef.current;
    if (!container) return;

    // Save the currently focused element so we can restore it later
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    // Focus the first focusable element inside the container
    const focusableElements = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (focusableElements.length > 0) {
      focusableElements[0]!.focus();
    }

    return () => {
      // Restore focus to the element that was focused before the trap
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [containerRef, active]);

  useEffect(() => {
    if (!active) return;
    openTraps.push(containerRef);
    return () => {
      openTraps.splice(openTraps.lastIndexOf(containerRef), 1);
    };
  }, [containerRef, active]);

  // Re-attaching the listener when the handler changes is safe — no focus side effect.
  useEffect(() => {
    if (!active) return;

    const container = containerRef.current;
    if (!container) return;

    // With nothing focused, a key goes to the body and never reaches the container.
    const handleUnfocusedKey = (e: KeyboardEvent) => {
      if (e.target === document.body && openTraps[openTraps.length - 1] === containerRef)
        handleKeyDown(e);
    };

    container.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keydown', handleUnfocusedKey);
    return () => {
      container.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keydown', handleUnfocusedKey);
    };
  }, [containerRef, active, handleKeyDown]);
}
