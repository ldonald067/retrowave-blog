import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Input } from './ui';
import type { EntryLink } from '../lib/entry-link';

interface EntryLinkFormProps {
  link: EntryLink;
  onChange: (link: EntryLink) => void;
  onAdd: () => void;
  onCancel: () => void;
}

export const LINK_ADDRESS_ID = 'entry-link-address';

/**
 * "link a post" in the composer: the address of a photo or post on another site,
 * and the words to show for it. PostModal keeps what is typed, so saving can stop
 * on a link that was never added.
 */
export default function EntryLinkForm({ link, onChange, onAdd, onCancel }: EntryLinkFormProps) {
  const formRef = useRef<HTMLDivElement>(null);

  // It opens under the writing box, so its button would start off the screen. At
  // once, not smoothly: iOS scrolls to the focused field too, and stopped it midway.
  // The braces matter: Chrome's scrollIntoView returns a promise, and React would run
  // that as the clean-up, which took the whole page down when the form closed.
  useEffect(() => {
    formRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  // These fields sit inside the entry's form, where Enter would save the entry.
  const addOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onAdd();
  };

  return (
    <div
      ref={formRef}
      className="xanga-box p-3 sm:p-4 mt-3 space-y-3"
      role="group"
      aria-label="Link a post"
      data-reveal-together
    >
      <Input
        id={LINK_ADDRESS_ID}
        label="🔗 link 2 a photo or post:"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        value={link.address}
        error={link.error}
        onChange={(e) => onChange({ ...link, address: e.target.value, error: undefined })}
        onKeyDown={addOnEnter}
        placeholder="paste it here..."
      />
      <Input
        label="words 2 show (optional):"
        value={link.words}
        onChange={(e) => onChange({ ...link, words: e.target.value })}
        onKeyDown={addOnEnter}
        placeholder="my beach pics"
        maxLength={200}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={onAdd}
          className="xanga-button-ghost px-4 py-2 text-xs title-bold min-h-[44px]"
        >
          ~ add link ~
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-2 text-xs title-bold min-h-[44px]"
          style={{ color: 'var(--accent-primary)' }}
        >
          never mind
        </button>
      </div>
    </div>
  );
}
