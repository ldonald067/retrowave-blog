import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import type { Profile } from '../types/profile';
import { Pepicon, Windows95Notepad } from './ui';
import { sparkleBurst } from '../lib/celebrations';
import { useMediaQuery } from '../hooks/useMediaQuery';

const STRAY_TAP_MS = 600;

interface HeaderProps {
  onNewPost: () => void;
  profile: Profile | null;
  onSignOut: () => void;
  onProfileClick?: () => void;
  onSettingsClick?: () => void;
  onSaveStatus?: (statusMessage: string | null) => Promise<{ error: string | null }>;
}

export default function Header({
  onNewPost,
  profile,
  onSignOut,
  onProfileClick,
  onSettingsClick,
  onSaveStatus,
}: HeaderProps) {
  const currentStatus = profile?.status_message?.trim() ?? '';
  const [editingStatus, setEditingStatus] = useState(false);
  const [draftStatus, setDraftStatus] = useState(currentStatus);
  const [statusSaved, setStatusSaved] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** What the last failed save sent. Leaving the box must not send it again. */
  const failedStatusRef = useRef<string | null>(null);
  const twoRows = useMediaQuery('(min-width: 640px)'); // Tailwind's `sm`
  /** On a phone, taps on settings and log out count again from this time. */
  const buttonsLiveFromRef = useRef(0);

  useEffect(() => {
    if (editingStatus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editingStatus]);

  // Keep the idle draft in sync with the saved status — adjusted during
  // render instead of in an effect so a stale draft never paints.
  const [prevSync, setPrevSync] = useState({ currentStatus, editingStatus });
  if (prevSync.currentStatus !== currentStatus || prevSync.editingStatus !== editingStatus) {
    setPrevSync({ currentStatus, editingStatus });
    if (!editingStatus) {
      setDraftStatus(currentStatus);
    }
  }

  const startEditing = () => {
    setDraftStatus(currentStatus);
    failedStatusRef.current = null;
    setEditingStatus(true);
  };

  // On a phone settings and log out come back where the ✕ just was, so a second tap
  // on it, or one made while a slow save had it disabled, would sign the person out.
  const stopEditing = () => {
    if (!twoRows) buttonsLiveFromRef.current = Date.now() + STRAY_TAP_MS;
    setEditingStatus(false);
  };
  const isStrayTap = () => Date.now() < buttonsLiveFromRef.current;

  const saveStatus = async () => {
    if (statusSaving) return;
    const trimmed = draftStatus.trim();
    if (trimmed === currentStatus) {
      stopEditing();
      return;
    }

    setStatusSaving(true);
    const { error } = (await onSaveStatus?.(trimmed || null)) ?? { error: null };
    if (error) {
      failedStatusRef.current = trimmed;
      setStatusSaving(false);
      return;
    }

    stopEditing();
    setStatusSaving(false);
    if (trimmed) {
      setStatusSaved(true);
      sparkleBurst(undefined, undefined, 8);
      setTimeout(() => setStatusSaved(false), 1200);
    }
  };

  const cancelEdit = () => {
    if (statusSaving) return; // closing would not stop the save
    stopEditing();
  };

  // Top banner - very Xanga. Its buttons step aside while a phone's status is being
  // typed, or the box would be about 100px wide.
  const banner = (
    <div
      key="banner"
      className={`flex-shrink-0 py-1 pr-4 sm:py-2 sm:px-4 ${editingStatus ? 'hidden sm:block' : ''}`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between text-xs">
        <div className="hidden sm:flex items-center gap-4 min-w-0 flex-1">
          {profile ? (
            <span className="truncate" style={{ color: 'var(--text-muted)' }}>
              <Pepicon name="starFilled" size={12} color="var(--accent-primary)" /> Welcome back,{' '}
              {profile.display_name || 'friend'}!
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              <Pepicon name="starFilled" size={12} color="var(--accent-primary)" /> Welcome to My
              Journal
            </span>
          )}
        </div>
        {/* --text-title, not grey and not the accent: --accent-primary on this
            gradient measured 2.38:1 on classic-xanga, --text-title clears 4.70
            everywhere (the modal ✕ uses it for the same reason). */}
        <div
          className="flex items-center gap-1 sm:gap-3 flex-shrink-0"
          style={{ color: 'var(--text-title)' }}
        >
          <>
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => {
                if (!isStrayTap()) onSettingsClick?.();
              }}
              className="icon-btn-hover transition rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center px-1"
              style={{ color: 'inherit' }}
              aria-label="Open settings"
            >
              <Pepicon name="gear" size={16} color="var(--text-title)" />
              <span className="hidden sm:inline ml-1">settings</span>
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => {
                if (!isStrayTap()) onSignOut();
              }}
              className="icon-btn-hover transition rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center px-1"
              style={{ color: 'inherit' }}
              aria-label="Sign out of your account"
            >
              {/* Labelled on phones too: settings and log-out were two identical
                  icons, and log-out does not ask first. */}
              <Pepicon name="leave" size={16} color="var(--text-title)" />
              <span className="ml-1">logout</span>
            </motion.button>
          </>
        </div>
      </div>
    </div>
  );

  // AIM-style status
  const statusRow = (
    <div
      key="status"
      className="flex-1 min-w-0 py-1 pl-4 pr-2 sm:px-4 sm:bg-[color-mix(in_srgb,var(--header-gradient-via)_30%,var(--card-bg))]"
    >
      <div className="max-w-7xl mx-auto flex items-center gap-2">
        <span style={{ fontSize: '11px' }} aria-hidden="true">
          📟
        </span>
        <span
          className="aim-status font-bold flex-shrink-0 hidden sm:inline"
          style={{ color: 'var(--text-muted)', fontStyle: 'normal' }}
        >
          status:
        </span>
        {/* The button's label stays "Edit your status", so these are said here. */}
        <span className="sr-only" aria-live="polite">
          {statusSaving ? 'Saving your status' : statusSaved ? 'Status saved' : ''}
        </span>
        {/* popLayout, not wait: the box has to be there in the same moment as
            the tap for the focus effect to find it, and Safari only opens the
            keyboard from inside a tap. */}
        <AnimatePresence mode="popLayout">
          {editingStatus ? (
            <motion.div
              key="input"
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 min-w-0 flex items-center"
            >
              <input
                ref={inputRef}
                className="aim-status-edit"
                value={draftStatus}
                // Typing during a save would be lost when it finishes.
                readOnly={statusSaving}
                aria-busy={statusSaving}
                style={{ opacity: statusSaving ? 0.6 : 1 }}
                onChange={(e) => setDraftStatus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveStatus();
                  if (e.key === 'Escape') cancelEdit();
                }}
                onBlur={() => {
                  if (draftStatus.trim() !== failedStatusRef.current) void saveStatus();
                }}
                maxLength={100}
                placeholder="what's on ur mind..."
                aria-label="Set your status message"
              />
              {/* A phone has no Escape key, so without this a status that was
                  refused could not be left alone. */}
              <button
                type="button"
                // Keeps the focus in the box, because losing it saves.
                onMouseDown={(e) => e.preventDefault()}
                onClick={cancelEdit}
                disabled={statusSaving}
                className="icon-btn-hover rounded-full transition min-h-[44px] min-w-[44px] flex flex-shrink-0 items-center justify-center disabled:opacity-40"
                style={{ color: 'var(--text-title)' }}
                aria-label="Cancel editing your status"
              >
                <X size={16} />
              </button>
            </motion.div>
          ) : (
            <motion.button
              key="display"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={startEditing}
              className="aim-status min-w-0 min-h-[44px] flex items-center"
              title="click 2 edit ur status"
              // The label replaces the words inside, so it carries the status.
              aria-label={currentStatus ? `Edit your status: ${currentStatus}` : 'Edit your status'}
            >
              {/* truncate on a child: text-overflow does nothing to the bare
                  text of a flex container, so a long status was cut mid-word
                  with no ellipsis. A phone shares this row with two buttons, so
                  it gets a second line, which fits in the same 44px. */}
              <span className={twoRows ? 'truncate' : 'line-clamp-2 break-words text-left'}>
                {statusSaving
                  ? '~ saving... ~'
                  : statusSaved
                    ? '✨ saved!'
                    : currentStatus
                      ? `~ ${currentStatus} ~`
                      : '~ set ur status ~'}
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  return (
    <motion.header
      initial={{ y: -50, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      // safe-area-top is load-bearing on iOS, for two reasons. capacitor.config
      // sets StatusBar.overlaysWebView and index.html uses viewport-fit=cover, so
      // the WebView really does extend under the status bar: without this the
      // greeting row below rendered underneath the clock and Dynamic Island. It also
      // fixes the status bar itself — setStatusBarForTheme switches to white text
      // for the six dark themes, and with no padding the strip behind it stayed
      // light, so the clock and signal icons vanished into white-on-white. The
      // padding extends this header's themed --card-bg up behind the status bar.
      className="border-b-4 shadow-md safe-area-top"
      style={{
        backgroundColor: 'var(--card-bg)',
        borderColor: 'var(--border-primary)',
      }}
    >
      {/* No marquee here. The header is only ever seen by the journal's owner,
          so a fixed "welcome to my xanga ~ thanks 4 stopping by" greeted people
          as visitors to their own page, identically on every account, and cost
          a row of height on a phone. The visitor-facing marquee, which names
          the owner, lives on PublicProfileView; the owner's own one-liner is the
          status message below. */}
      {/* One row on phones, two from `sm`. As two rows the top of the page took 60%
          of a phone before the first entry. The greeting is the part that goes: the
          profile card just below already says whose journal it is. The two parts
          swap places in the page itself, not in CSS, so VoiceOver and Tab follow
          the order they are drawn in. */}
      <div
        className="flex sm:block border-b"
        style={{
          background:
            'linear-gradient(to right, var(--header-gradient-from), var(--header-gradient-via), var(--header-gradient-to))',
          borderColor: 'color-mix(in srgb, var(--border-primary) 50%, transparent)',
        }}
      >
        {twoRows ? [banner, statusRow] : [statusRow, banner]}
      </div>

      {/* Main header */}
      <div className="max-w-7xl mx-auto px-4 py-2 sm:py-4">
        <div className="flex items-center justify-between gap-2">
          {/* Site title */}
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="flex-1 min-w-0">
            {/* Wraps rather than truncates: at larger text sizes "truncate" cut
                the site title to "My Journa…". A second line is better than an
                ellipsis. It still fits on one line at the default size. */}
            <h1 className="xanga-title glitter-text text-xl sm:text-3xl mb-0 sm:mb-1 break-words">
              <span className="title-flourish" aria-hidden="true">
                ✨{' '}
              </span>
              My Journal
              <span className="title-flourish" aria-hidden="true">
                {' '}
                ✨
              </span>
            </h1>
            <p className="xanga-subtitle hidden sm:block">~ where my thoughts come alive ~</p>
          </motion.div>

          {/* Navigation */}
          {/* Three tiers, not three identical buttons. All three were
              `.xanga-button` — solid accent, same size — and on mobile the
              labels are hidden, so the nav read as three interchangeable
              magenta squares. Writing an entry is what the app is for; scrolling
              to the top is the least consequential thing here. Order is left to
              right by ascending importance, so the primary sits at the thumb
              end. */}
          <nav className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="icon-btn-hover flex items-center gap-1 px-2 py-2 rounded-lg min-h-[44px] min-w-[44px] justify-center"
              // Accent, not grey. The tier is quieter because it carries no
              // border and no fill, not because the colour was drained out of
              // it — a muted palette is an anti-pattern here.
              style={{ color: 'var(--accent-primary)' }}
              aria-label="Scroll to top"
            >
              <Pepicon name="house" size={14} />
              <span className="hidden lg:inline">Home</span>
            </motion.button>

            <>
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={onProfileClick}
                className="xanga-button-ghost flex items-center gap-1 px-3 py-2 min-h-[44px] min-w-[44px] justify-center"
                aria-label="Edit profile"
              >
                <Pepicon name="person" size={14} />
                <span className="hidden lg:inline">Profile</span>
              </motion.button>

              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={onNewPost}
                className="xanga-button flex items-center gap-1"
                aria-label="Create new entry"
              >
                <Windows95Notepad size={18} alt="" />
                <span className="hidden lg:inline">New Entry</span>
              </motion.button>
            </>
          </nav>
        </div>
      </div>

      {/* Decorative border */}
      <div
        className="h-1"
        style={{
          background:
            'linear-gradient(to right, var(--accent-primary), var(--accent-secondary), var(--border-primary))',
        }}
      />
    </motion.header>
  );
}
