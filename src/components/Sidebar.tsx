import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { Profile } from '../types/profile';
import { LOOSE_ENTRIES } from '../utils/chapterFilter';
import { isChapterPrivate } from '../utils/chapterPrivacy';
import {
  Avatar,
  YouTubeCard,
  Pepicon,
  Windows95Notepad,
  Windows98DateTime,
  Winamp as WinampIcon,
} from './ui';
import { useYouTubeInfo } from '../hooks/useYouTubeInfo';
import { useTrailMode, TRAIL_MODE_OPTIONS } from '../lib/cursorTrail';
import { buildPublicProfileUrl } from '../lib/publicProfile';
import { openUrl } from '../lib/capacitor';
import type { Chapter } from '../hooks/useChapters';

interface SidebarProps {
  user: SupabaseUser;
  profile: Profile | null;
  onEditProfile?: () => void;
  /** A string when it is only a floor, e.g. "20+". */
  postCount?: number | string;
  chapters?: Chapter[];
  activeChapter?: string | null;
  onChapterSelect?: (chapter: string | null) => void;
  looseCount?: number;
  looseKey?: string;
  privateChapters?: string[];
}

export default function Sidebar({
  user,
  profile,
  onEditProfile,
  postCount = 0,
  chapters = [],
  activeChapter = null,
  onChapterSelect,
  looseCount = 0,
  looseKey = LOOSE_ENTRIES,
  privateChapters = [],
}: SidebarProps) {
  const SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      // Default to collapsed (true) so mobile users see the feed first.
      // Desktop sidebar is always visible via `hidden lg:block`, unaffected.
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [shareCopied, setShareCopied] = useState(false);
  const shareSupported = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleToggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        /* private browsing */
      }
      return next;
    });
  };

  const userData = {
    username: profile?.username || user.email?.split('@')[0] || 'guest',
    displayName: profile?.display_name || '✨ New User ✨',
    avatar: profile?.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.id}`,
    bio: profile?.bio || 'Welcome to my journal!',
    mood: profile?.current_mood || null,
    music: profile?.current_music || null,
    memberSince: profile?.created_at
      ? new Date(profile.created_at).getFullYear().toString()
      : '2026',
  };

  const ytInfo = useYouTubeInfo(userData.music);
  const [trailMode, setTrail] = useTrailMode();
  const publicProfileUrl =
    profile?.is_public && profile?.username ? buildPublicProfileUrl(profile.username) : null;
  const statusMessage = profile?.status_message?.trim() ?? '';

  const flashShareState = () => {
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  };

  const handleSharePublicPage = async () => {
    if (!publicProfileUrl) return;
    try {
      if (shareSupported) {
        await navigator.share({
          title: `${userData.displayName}'s journal`,
          text: `come read ${userData.displayName}'s journal`,
          url: publicProfileUrl,
        });
      } else {
        await navigator.clipboard.writeText(publicProfileUrl);
      }
      flashShareState();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(publicProfileUrl);
        flashShareState();
      } catch {
        // Ignore share/copy failures in restricted browsers.
      }
    }
  };

  // Full sidebar content — shared between mobile expanded and desktop
  const sidebarContent = (
    <>
      {/* Profile Card */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="xanga-box p-4"
      >
        <div className="text-center">
          <div className="relative inline-block mb-3">
            <Avatar
              src={userData.avatar}
              alt={userData.username}
              size="lg"
              fallbackSeed={user.id}
              onClick={onEditProfile}
              editable={!!onEditProfile}
            />
            {onEditProfile && (
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={onEditProfile}
                className="absolute -bottom-1 -right-1 min-h-[44px] min-w-[44px] flex items-center justify-center border-2 rounded-full shadow-md transition"
                title="Edit Profile"
                aria-label="Edit Profile"
                style={{
                  backgroundColor: 'var(--card-bg)',
                  borderColor: 'var(--border-primary)',
                }}
              >
                <Pepicon name="person" size={12} color="var(--accent-primary)" />
              </motion.button>
            )}
          </div>
          <h2 className="xanga-title text-xl mb-1 break-words">{userData.displayName}</h2>
          <p className="xanga-subtitle break-words">@{userData.username}</p>
          {publicProfileUrl && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              {/* Sharing is an action, so it is outlined; opening the page is a link. */}
              <button
                onClick={() => void handleSharePublicPage()}
                className="xanga-button-ghost title-bold px-3 py-2 text-xs min-h-[44px]"
                title={shareSupported ? 'Share public page link' : 'Copy public page link'}
                aria-label={shareSupported ? 'Share public page link' : 'Copy public page link'}
              >
                {shareCopied
                  ? shareSupported
                    ? 'shared'
                    : 'copied'
                  : shareSupported
                    ? 'share public page'
                    : 'copy public page'}
              </button>
              {/* openUrl, not target="_blank" — a no-op inside the Capacitor WebView. */}
              <a
                href={publicProfileUrl}
                onClick={(e) => {
                  e.preventDefault();
                  void openUrl(publicProfileUrl);
                }}
                className="xanga-link text-xs inline-flex items-center gap-1 min-h-[44px]"
              >
                open public page
              </a>
            </div>
          )}
          {statusMessage && <p className="aim-status mt-1">📟 ~ {statusMessage} ~</p>}
        </div>

        <div className="mt-4 space-y-2 text-sm">
          {/* Current Mood - from profile */}
          {userData.mood && (
            <div
              className="p-2 rounded-lg border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 10%, var(--card-bg))',
                borderColor: 'var(--border-primary)',
              }}
            >
              {/* One row, like "current mood:" on an entry; a long mood wraps
                  under the label instead of forcing a second row every time. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Pepicon name="heartFilled" size={14} color="var(--accent-primary)" />
                <span className="font-bold" style={{ color: 'var(--text-body)' }}>
                  current mood:
                </span>
                <span className="min-w-0 break-words" style={{ color: 'var(--text-muted)' }}>
                  {userData.mood}
                </span>
              </div>
            </div>
          )}

          {/* Currently Listening - Winamp-style mini player */}
          {userData.music && (
            <div className="winamp-player">
              <div className="winamp-titlebar">
                <span className="flex items-center gap-1">
                  <WinampIcon size={12} alt="" /> WINAMP
                </span>
                <span style={{ fontSize: '7px', opacity: 0.7 }}>v2.91</span>
              </div>
              <div className="winamp-display">{ytInfo?.title || userData.music}</div>
              <div className="winamp-progress">
                <div className="winamp-progress-bar" />
              </div>
              <div className="winamp-controls" aria-hidden="true">
                <button className="winamp-btn" tabIndex={-1}>
                  ⏮
                </button>
                <button className="winamp-btn" tabIndex={-1}>
                  ▶
                </button>
                <button className="winamp-btn" tabIndex={-1}>
                  ⏸
                </button>
                <button className="winamp-btn" tabIndex={-1}>
                  ⏹
                </button>
                <button className="winamp-btn" tabIndex={-1}>
                  ⏭
                </button>
              </div>
              {ytInfo && (
                <div className="px-1 pb-1">
                  <YouTubeCard ytInfo={ytInfo} size="sm" />
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* About Me */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="xanga-box p-4"
      >
        <h3
          className="xanga-title text-lg mb-2 border-b-2 border-dotted pb-1"
          style={{ borderColor: 'var(--border-primary)' }}
        >
          about me
        </h3>
        <p
          className="text-xs leading-relaxed italic break-words"
          style={{ color: 'var(--text-body)' }}
        >
          {userData.bio}
        </p>
      </motion.div>

      {/* Stats — desktop only, like Chapters below, and for the same reason.
          On mobile the sidebar stacks above the feed, so this card sat between
          you and your own entries: a full box with a heading as heavy as "About
          Me", spending roughly 100pt to tell you your own entry count (visible
          by scrolling the feed underneath it) and the year you joined (which you
          know, and which reads 2026 for everyone until the app has been live a
          second year). On a new account it says "Entries: 0" directly above an
          empty state that already says the journal is empty.
          The desktop column has room to spare and the stats are a genuine Xanga
          flourish there, so this hides rather than deletes. */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="xanga-box p-4 hidden lg:block"
      >
        <h3
          className="xanga-title text-lg mb-3 border-b-2 border-dotted pb-1"
          style={{ borderColor: 'var(--border-primary)' }}
        >
          stats
        </h3>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Windows95Notepad size={14} alt="" />
              entries:
            </span>
            <span className="font-bold" style={{ color: 'var(--accent-primary)' }}>
              {postCount}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Windows98DateTime size={14} alt="" />
              member since:
            </span>
            <span className="font-bold" style={{ color: 'var(--accent-secondary)' }}>
              {userData.memberSince} ✨
            </span>
          </div>
        </div>
      </motion.div>

      {/* Chapters — desktop only; mobile uses ChapterChips above the feed */}
      {chapters.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="xanga-box p-4 hidden lg:block"
        >
          <h3
            className="xanga-title text-lg mb-2 border-b-2 border-dotted pb-1"
            style={{ borderColor: 'var(--border-primary)' }}
          >
            📖 chapters
          </h3>
          <div className="space-y-0.5">
            {/* "All entries" option */}
            <button
              onClick={() => onChapterSelect?.(null)}
              className="w-full text-left px-2 py-1.5 rounded text-[0.8125rem] transition min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2"
              style={{
                // Body text with an accent bar, not accent text: accent on its own
                // 10% tint measured 4.19:1. Bold and the bar mark the active row.
                color: 'var(--text-body)',
                boxShadow: activeChapter === null ? 'inset 3px 0 0 var(--accent-primary)' : 'none',
                fontFamily: 'var(--title-font)',
                backgroundColor:
                  activeChapter === null
                    ? 'color-mix(in srgb, var(--accent-primary) 10%, transparent)'
                    : 'transparent',
              }}
              aria-label={`Show all entries (${postCount})`}
              aria-pressed={activeChapter === null}
            >
              <span className={activeChapter === null ? 'title-bold' : ''}>✨ all entries</span>
              <span
                className="text-xs font-normal"
                style={{ color: 'var(--text-muted)', fontFamily: 'sans-serif' }}
              >
                {postCount}
              </span>
            </button>
            {looseCount > 0 && (
              <button
                onClick={() => onChapterSelect?.(activeChapter === looseKey ? null : looseKey)}
                className="w-full text-left px-2 py-1.5 rounded text-[0.8125rem] transition min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2"
                style={{
                  color: 'var(--text-body)',
                  boxShadow:
                    activeChapter === looseKey ? 'inset 3px 0 0 var(--accent-primary)' : 'none',
                  fontFamily: 'var(--title-font)',
                  backgroundColor:
                    activeChapter === looseKey
                      ? 'color-mix(in srgb, var(--accent-primary) 10%, transparent)'
                      : 'transparent',
                }}
                aria-label={`Show loose entries (${looseCount})`}
                aria-pressed={activeChapter === looseKey}
              >
                <span className={activeChapter === looseKey ? 'title-bold' : ''}>
                  🍃 loose entries
                </span>
                <span
                  className="text-xs font-normal"
                  style={{ color: 'var(--text-muted)', fontFamily: 'sans-serif' }}
                >
                  {looseCount}
                </span>
              </button>
            )}
            {chapters.map((ch) => {
              // Normalized, to match toggleChapterPrivacy and get_public_profile.
              // Raw .includes() showed an unlocked book on a chapter the server was
              // hiding, and the toggle beside it then offered to "make private" a
              // chapter it would actually have made public.
              const isPrivate = isChapterPrivate(privateChapters, ch.chapter);
              // The leading icon is the privacy state; changing it lives in the
              // labelled "make private / make public" button above the feed once
              // a chapter is picked. A lock toggle used to sit beside each row, but
              // it showed the action, not the state - a lock beside a public
              // chapter read as "locked" - and its column pushed this row's count
              // out of line with all entries and loose entries.
              return (
                <button
                  key={ch.chapter}
                  onClick={() =>
                    onChapterSelect?.(activeChapter === ch.chapter ? null : ch.chapter)
                  }
                  className="w-full text-left px-2 py-1.5 rounded text-[0.8125rem] transition min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2 min-w-0"
                  style={{
                    color: 'var(--text-body)',
                    boxShadow:
                      activeChapter === ch.chapter ? 'inset 3px 0 0 var(--accent-primary)' : 'none',
                    fontFamily: 'var(--title-font)',
                    backgroundColor:
                      activeChapter === ch.chapter
                        ? 'color-mix(in srgb, var(--accent-primary) 10%, transparent)'
                        : 'transparent',
                  }}
                  aria-pressed={activeChapter === ch.chapter}
                  aria-label={`Filter by chapter: ${ch.chapter}${isPrivate ? ', private' : ''} (${ch.post_count} ${ch.post_count === 1 ? 'entry' : 'entries'})`}
                >
                  <span className={`truncate ${activeChapter === ch.chapter ? 'title-bold' : ''}`}>
                    {isPrivate ? '🤫' : '📖'} {ch.chapter}
                  </span>
                  <span
                    className="text-xs font-normal flex-shrink-0"
                    style={{ color: 'var(--text-muted)', fontFamily: 'sans-serif' }}
                  >
                    {ch.post_count}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* Cursor Trail Picker — desktop only */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="xanga-box p-4 hidden lg:block"
      >
        <h3
          className="xanga-title text-lg mb-2 border-b-2 border-dotted pb-1"
          style={{ borderColor: 'var(--border-primary)' }}
        >
          cursor trail ✦
        </h3>
        <div className="flex flex-wrap gap-1">
          {TRAIL_MODE_OPTIONS.map((opt) => {
            const selected = trailMode === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => setTrail(opt.id)}
                // Chips, like the avatar picker's — not .xanga-button. Three solid
                // fills in a row were three primaries, and fading the unpicked ones
                // to 0.6 left their labels at 2.52-3.92:1 on 7 of 8 themes.
                className="text-xs px-2 py-1 rounded-lg border-2 border-dotted transition min-h-[44px]"
                style={{
                  backgroundColor: selected
                    ? 'color-mix(in srgb, var(--accent-primary) 15%, var(--card-bg))'
                    : 'var(--card-bg)',
                  borderColor: selected ? 'var(--accent-primary)' : 'var(--border-primary)',
                  color: 'var(--text-body)',
                  fontFamily: 'var(--title-font)',
                }}
                aria-label={`Set cursor trail to ${opt.label}`}
                aria-pressed={selected}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </motion.div>
    </>
  );

  return (
    <aside className="w-full lg:w-64 space-y-4" role="complementary" aria-label="Blog sidebar">
      {/* Mobile: compact summary bar + collapsible */}
      <div className="lg:hidden">
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={handleToggleCollapsed}
          className="xanga-box w-full p-3 flex items-center gap-3 min-h-[44px]"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <Avatar src={userData.avatar} alt={userData.username} size="sm" fallbackSeed={user.id} />
          {/* Only while collapsed. This row summarises what is hidden, so once
              the panel is open it is repeating the card directly beneath it —
              same avatar, same display name, same @username, one above the
              other. The collapsed state persists in localStorage, so for anyone
              who expands once that duplication is permanent. The row stays a
              44pt control with its own aria-label either way. */}
          <div className="flex-1 text-left min-w-0">
            {collapsed ? (
              <>
                <p className="text-sm title-bold truncate" style={{ color: 'var(--text-title)' }}>
                  {userData.displayName}
                </p>
                <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                  {userData.mood || `@${userData.username}`}
                </p>
              </>
            ) : (
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                ~ hide profile ~
              </p>
            )}
          </div>
          <span style={{ color: 'var(--text-muted)' }}>
            {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </span>
        </motion.button>

        <AnimatePresence>
          {!collapsed && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden space-y-4 mt-4"
            >
              {sidebarContent}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop: always visible */}
      <div className="hidden lg:block space-y-4">{sidebarContent}</div>
    </aside>
  );
}
