import {
  useState,
  useId,
  useEffect,
  useRef,
  FormEvent,
  useCallback,
  type ReactNode,
  type KeyboardEvent,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Avatar,
  AvatarPicker,
  Input,
  ModalCloseButton,
  ModalFooter,
  ModalFrame,
  ModalHeader,
  ModalOverlay,
  Select,
  StyledEmoji,
  Textarea,
  Pepicon,
  Windows95Mspaint,
  Windows95Notepad,
  Windows95WordPad,
  Windows95Configuration,
  Windows95Password,
  Winamp as WinampIcon,
  VisualStudioFace,
} from './ui';
import {
  VALIDATION,
  ERROR_MESSAGES,
  SUCCESS_MESSAGES,
  MOOD_SELECT_OPTIONS,
  SWIPE_DISMISS_THRESHOLD,
} from '../lib/constants';
import { THEMES, applyTheme, DEFAULT_THEME } from '../lib/themes';
import { EMOJI_STYLES, getEmojiStyle, setEmojiStyle, type EmojiStyleId } from '../lib/emojiStyles';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useBlocks, type BlockedUser } from '../hooks/useBlocks';
import { formatDate } from '../utils/formatDate';
import { sparkleBurst, emojiRain } from '../lib/celebrations';
import { buildPublicProfileUrl } from '../lib/publicProfile';
import {
  normalizeUsername,
  validateUsername,
  usernameCooldownEndsAt,
  formatUsernameCooldownDate,
  USERNAME_LIMITS,
} from '../lib/validation';
import { isUsernameAvailable } from '../lib/username';
import type { Profile } from '../types/profile';
import ConfirmDialog from './ConfirmDialog';
import PublicPageSettings from './PublicPageSettings';

type ProfileSection = 'profile' | 'vibe' | 'public' | 'safety';

const PROFILE_SECTIONS: Array<{ id: ProfileSection; label: string }> = [
  { id: 'profile', label: 'profile' },
  { id: 'vibe', label: 'vibe' },
  { id: 'public', label: 'public page' },
  { id: 'safety', label: 'safety' },
];

function getSectionTabId(section: ProfileSection): string {
  return `profile-section-tab-${section}`;
}

function getSectionPanelId(section: ProfileSection): string {
  return `profile-section-panel-${section}`;
}

function ProfileSectionPanel({
  id,
  tabbed,
  visible,
  children,
}: {
  id: ProfileSection;
  tabbed: boolean;
  visible: boolean;
  children: ReactNode;
}) {
  return (
    <div
      id={tabbed ? getSectionPanelId(id) : undefined}
      role={tabbed ? 'tabpanel' : undefined}
      aria-labelledby={tabbed ? getSectionTabId(id) : undefined}
      className="space-y-4"
      hidden={!visible}
    >
      {children}
    </div>
  );
}

export interface ProfileSaveOptions {
  /** Aborted when the editor closes during the checks: nothing may be saved after that. */
  cancel?: AbortSignal;
  /** Called when the checks are done and the save itself begins. */
  onWrite?: () => void;
}

interface ProfileModalProps {
  profile: Profile;
  userId?: string;
  onSave: (
    updates: Partial<Profile>,
    options?: ProfileSaveOptions
  ) => Promise<{ error: string | null }>;
  onClose: () => void;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

export default function ProfileModal({
  profile,
  userId,
  onSave,
  onClose,
  onSuccess,
  onError,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [currentMood, setCurrentMood] = useState('');
  const [currentMusic, setCurrentMusic] = useState('');
  // Turning the page on checks every entry first, which can take a minute. That
  // part can be called off. The write after it cannot, so it locks the editor.
  const [phase, setPhase] = useState<'checking' | 'writing' | null>(null);
  const saving = phase !== null;
  const checkRef = useRef<AbortController | null>(null);
  // However the editor goes away, a switch of account included.
  useEffect(() => () => checkRef.current?.abort(), []);
  const [errors, setErrors] = useState<{
    displayName?: string;
    username?: string;
    statusMessage?: string;
    bio?: string;
  }>({});
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  // What the open picker is showing, once the person has picked something.
  // "save changes" stays on screen beside the picker and used to save the old
  // avatar, closing the editor on a choice it had quietly dropped (finding 86).
  const [pickedAvatarUrl, setPickedAvatarUrl] = useState<string | null>(null);
  const [selectedTheme, setSelectedTheme] = useState<string>(DEFAULT_THEME);
  const [selectedEmojiStyle, setSelectedEmojiStyle] = useState<EmojiStyleId>(getEmojiStyle());
  const [isPublic, setIsPublic] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [activeSection, setActiveSection] = useState<ProfileSection>('profile');
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  // Unblock locks while its call is in flight: a double tap ran it twice, and
  // both succeeded, so "unblocked" showed twice. The ref catches a second tap
  // that lands before the disabled state renders.
  const unblockingRef = useRef(false);
  const [unblocking, setUnblocking] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Keep local previews reversible until the user saves.
  const originalEmojiStyleRef = useRef<EmojiStyleId>(getEmojiStyle());
  const { toggleBlock, fetchBlockedUsers } = useBlocks();

  const handleCancel = useCallback(() => {
    // Closing would not stop the write, which can be putting the page online.
    if (phase === 'writing') return;
    if (phase === 'checking') {
      checkRef.current?.abort();
      onError?.('~ stopped, so nothing was saved ~');
    }
    // Revert previewed theme and emoji style changes
    applyTheme(profile.theme || DEFAULT_THEME);
    setEmojiStyle(originalEmojiStyleRef.current);
    onClose();
  }, [phase, profile.theme, onClose, onError]);

  const handleEscape = useCallback(() => {
    if (showPublishConfirm) return;
    if (showAvatarPicker && !saving) {
      setShowAvatarPicker(false);
    } else {
      handleCancel();
    }
  }, [saving, showPublishConfirm, showAvatarPicker, handleCancel]);
  useFocusTrap(dialogRef, true, handleEscape);

  // Sync form fields from the profile — adjusted during render instead of
  // in an effect so stale field values never paint. A field that was edited keeps
  // the edit: after a save that got no answer, useAuth reads the profile again in
  // the background, and that can arrive while they are typing.
  const [prevProfile, setPrevProfile] = useState<Profile | null>(null);
  if (profile !== prevProfile) {
    setPrevProfile(profile);
    const sync = <T,>(value: T, set: (next: T) => void, read: (from: Profile) => T) => {
      if (!prevProfile || value === read(prevProfile)) set(read(profile));
    };
    sync(displayName, setDisplayName, (p) => p.display_name || '');
    sync(username, setUsername, (p) => p.username || '');
    sync(statusMessage, setStatusMessage, (p) => p.status_message || '');
    sync(bio, setBio, (p) => p.bio || '');
    sync(avatarUrl, setAvatarUrl, (p) => p.avatar_url || '');
    sync(currentMood, setCurrentMood, (p) => p.current_mood || '');
    sync(currentMusic, setCurrentMusic, (p) => p.current_music || '');
    sync(selectedTheme, setSelectedTheme, (p) => p.theme || DEFAULT_THEME);
    sync(isPublic, setIsPublic, (p) => p.is_public ?? false);
  }

  useEffect(() => {
    if (!userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag must flip synchronously with the fetch it guards
    setBlockedLoading(true);
    void fetchBlockedUsers().then(({ data }) => {
      setBlockedUsers(data);
      setBlockedLoading(false);
    });
  }, [userId, fetchBlockedUsers]);

  // If the safety section empties out (last user unblocked), bounce back to
  // the profile section — guarded render adjustment, converges in one pass.
  if (activeSection === 'safety' && !blockedLoading && blockedUsers.length === 0) {
    setActiveSection('profile');
  }

  const usernameChanged = normalizeUsername(username) !== (profile.username ?? '');
  // One rename every 30 days, the first one free. The database is what enforces
  // it (guard_username_change); this just means nobody types a new name, waits
  // for a save, and only then gets told no.
  const cooldownEndsAt = usernameCooldownEndsAt(profile.username_changed_at);
  const usernameHintId = useId();

  const validate = (): boolean => {
    const newErrors: {
      displayName?: string;
      username?: string;
      statusMessage?: string;
      bio?: string;
    } = {};

    // Only a changed username is checked: names generated before usernames
    // were chosen can be up to 50 characters, and must still save untouched.
    if (usernameChanged) {
      const problem = validateUsername(normalizeUsername(username));
      if (problem) newErrors.username = problem;
      else if (cooldownEndsAt) {
        newErrors.username = `~ u can change it again on ${formatUsernameCooldownDate(cooldownEndsAt)} ~`;
      }
    }

    if (displayName.length > VALIDATION.displayName.maxLength) {
      newErrors.displayName = ERROR_MESSAGES.profile.displayNameTooLong;
    }

    if (bio.length > VALIDATION.bio.maxLength) {
      newErrors.bio = ERROR_MESSAGES.profile.bioTooLong;
    }

    if (statusMessage.length > VALIDATION.statusMessage.maxLength) {
      newErrors.statusMessage = ERROR_MESSAGES.profile.statusMessageTooLong;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      setActiveSection('profile');
      return;
    }

    const check = new AbortController();
    checkRef.current = check;
    setPhase('checking');

    if (usernameChanged) {
      const name = normalizeUsername(username);
      // null (the check failed) falls through: the unique index still guards,
      // and updateProfile turns a clash into "That username is taken."
      const available = await isUsernameAvailable(name);
      if (check.signal.aborted) return;
      if (available === false) {
        setErrors((prev) => ({ ...prev, username: `~ @${name} is taken, try another ~` }));
        setActiveSection('profile');
        setPhase(null);
        return;
      }
    }

    const updates: Partial<Profile> = {
      display_name: displayName.trim() || null,
      status_message: statusMessage.trim() || null,
      bio: bio.trim() || null,
      avatar_url: ((showAvatarPicker && pickedAvatarUrl) || avatarUrl).trim() || null,
      theme: selectedTheme,
      current_mood: currentMood.trim() || null,
      current_music: currentMusic.trim() || null,
    };

    // Only write is_public when the user actually toggled it in this session.
    // Sending the value loaded at open time could republish a journal that was
    // unpublished elsewhere in the meantime: open the modal while public,
    // unpublish on another device, then save an unrelated bio change here and
    // the stale `true` goes back up. Publishing state is the one field where a
    // last-write-wins blind update is a privacy problem, not just a lost edit.
    if (isPublic !== (profile.is_public ?? false)) {
      updates.is_public = isPublic;
    }

    // Sent only when changed, so saving a bio never rewrites the username.
    if (usernameChanged) {
      updates.username = normalizeUsername(username);
    }

    const { error } = await onSave(updates, {
      cancel: check.signal,
      onWrite: () => setPhase('writing'),
    });
    if (check.signal.aborted) return;

    setPhase(null);

    if (error) {
      onError?.(error);
    } else {
      sparkleBurst();
      emojiRain(['✨', '💕', '⭐', '🌈'], 10);
      onSuccess?.(SUCCESS_MESSAGES.profile.updated);
      onClose();
    }
  };

  const handleAvatarSelect = (url: string) => {
    setAvatarUrl(url);
    setShowAvatarPicker(false);
  };

  const openAvatarPicker = () => {
    setPickedAvatarUrl(null);
    setShowAvatarPicker(true);
  };

  const fallbackSeed = userId || 'guest';
  const savedIsPublic = profile.is_public ?? false;
  const publicProfileUrl = profile.username ? buildPublicProfileUrl(profile.username) : null;
  const shareSupported = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const visibleSections = PROFILE_SECTIONS.filter(
    (section) => section.id !== 'safety' || blockedLoading || blockedUsers.length > 0
  );
  const showSection = (section: ProfileSection) => activeSection === section;

  const focusSection = useCallback((section: ProfileSection) => {
    setActiveSection(section);
    requestAnimationFrame(() => {
      document.getElementById(getSectionTabId(section))?.focus();
    });
  }, []);

  const handleSectionKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, section: ProfileSection) => {
      const currentIndex = visibleSections.findIndex((item) => item.id === section);
      if (currentIndex < 0) return;

      const lastIndex = visibleSections.length - 1;
      let nextIndex = currentIndex;

      if (event.key === 'ArrowRight') nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1;
      else if (event.key === 'ArrowLeft')
        nextIndex = currentIndex === 0 ? lastIndex : currentIndex - 1;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = lastIndex;
      else return;

      event.preventDefault();
      const nextSection = visibleSections[nextIndex]?.id;
      if (nextSection) focusSection(nextSection);
    },
    [focusSection, visibleSections]
  );

  const flashCopiedUrl = () => {
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleCopyPublicUrl = async () => {
    if (!publicProfileUrl) return;
    try {
      if (shareSupported) {
        await navigator.share({
          title: `${displayName || profile.username || 'My'} journal`,
          text: 'come read my public journal',
          url: publicProfileUrl,
        });
      } else {
        await navigator.clipboard.writeText(publicProfileUrl);
      }
      flashCopiedUrl();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(publicProfileUrl);
        flashCopiedUrl();
      } catch {
        // Ignore share/copy failures in restricted browsers.
      }
    }
  };

  return (
    <AnimatePresence>
      <ModalOverlay onClick={handleCancel}>
        <ModalFrame
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Edit profile"
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={{ left: 0, right: 0.5 }}
          dragSnapToOrigin
          onDragEnd={(_, info) => {
            if (info.offset.x > SWIPE_DISMISS_THRESHOLD) {
              handleCancel();
            }
          }}
          // A set height, which .modal-panel-safe still caps. Sized by its
          // content, the centred panel shrank on the short sections and the tab
          // row dropped 189px under the finger between "vibe" and "safety".
          className="max-w-lg flex flex-col h-dvh sm:h-[46rem]"
        >
          <ModalHeader>
            <div className="flex items-center justify-between">
              <h2 className="xanga-title text-lg sm:text-2xl flex items-center gap-2">
                ✨ ~ edit profile ~
              </h2>
              <ModalCloseButton onClick={handleCancel} disabled={phase === 'writing'} />
            </div>
            <p className="xanga-subtitle mt-1 tuck-while-typing">
              ~ ur pic, ur vibe & ur public page ~
            </p>
          </ModalHeader>

          <div
            className="px-3 sm:px-4 py-2 border-b-2 border-dotted overflow-x-auto flex-shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-primary) 40%, var(--modal-bg))',
              borderColor: 'var(--border-primary)',
            }}
          >
            <div
              className="grid grid-flow-col auto-cols-max gap-2"
              role="tablist"
              aria-label="Profile settings sections"
            >
              {visibleSections.map((section) => {
                const selected = activeSection === section.id;
                return (
                  <button
                    key={section.id}
                    id={getSectionTabId(section.id)}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={getSectionPanelId(section.id)}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveSection(section.id)}
                    onKeyDown={(event) => handleSectionKeyDown(event, section.id)}
                    className="rounded border-2 border-dotted px-3 py-2 text-xs title-bold transition min-h-[44px] whitespace-nowrap"
                    style={{
                      backgroundColor: selected
                        ? 'color-mix(in srgb, var(--accent-primary) 16%, var(--card-bg))'
                        : 'var(--card-bg)',
                      borderColor: selected ? 'var(--accent-primary)' : 'var(--border-primary)',
                      // Accent text on its own tint failed AA (3.79); the border
                      // and fill mark the selected tab.
                      color: 'var(--text-body)',
                    }}
                  >
                    {section.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Content takes whatever the panel has left. It must not compute its
              own height: .modal-panel-safe already shortens the panel when the
              keyboard opens, and a body that measured the viewport instead of
              its parent stayed full-size, pushing the footer out of the
              overflow-hidden panel and clipping Save. */}
          <div
            className="overflow-y-auto keyboard-safe-scroll flex-1 min-h-0"
            style={{ backgroundColor: 'var(--modal-bg)' }}
          >
            <fieldset disabled={saving}>
              <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
                <ProfileSectionPanel id="profile" tabbed visible={showSection('profile')}>
                  {/* Avatar Section */}
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <Windows95Mspaint size={20} alt="" />
                      profile pic
                    </h3>

                    <AnimatePresence mode="wait">
                      {showAvatarPicker ? (
                        <motion.div
                          key="picker"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ duration: 0.2 }}
                        >
                          <AvatarPicker
                            userId={userId}
                            onSelect={handleAvatarSelect}
                            onChange={setPickedAvatarUrl}
                            onCancel={() => setShowAvatarPicker(false)}
                          />
                        </motion.div>
                      ) : (
                        <motion.div
                          key="preview"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="flex flex-col items-center gap-3"
                        >
                          <Avatar
                            src={avatarUrl}
                            alt="Your avatar"
                            size="xl"
                            fallbackSeed={fallbackSeed}
                            editable
                            onClick={openAvatarPicker}
                          />
                          <button
                            type="button"
                            onClick={openAvatarPicker}
                            className="xanga-button-ghost title-bold px-4 py-2 text-xs min-h-[44px]"
                          >
                            ~ choose avatar ~
                          </button>
                          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            tap 2 pick from our avatar collection
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Display Name */}
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <Windows95Notepad size={20} alt="" />
                      display name
                    </h3>
                    <Input
                      type="text"
                      value={displayName}
                      aria-label="Display name"
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        if (errors.displayName) {
                          setErrors((prev) => ({ ...prev, displayName: undefined }));
                        }
                      }}
                      placeholder="what should we call u?"
                      error={errors.displayName}
                      maxLength={VALIDATION.displayName.maxLength}
                    />
                    <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                      this is how u&apos;ll appear 2 others
                    </p>
                  </div>

                  {/* Username */}
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <span aria-hidden="true" style={{ fontSize: '20px', lineHeight: 1 }}>
                        🏷️
                      </span>
                      username
                    </h3>
                    <Input
                      type="text"
                      value={username}
                      aria-label="Username"
                      onChange={(e) => {
                        setUsername(e.target.value.toLowerCase());
                        if (errors.username) {
                          setErrors((prev) => ({ ...prev, username: undefined }));
                        }
                      }}
                      onBlur={() => {
                        if (!usernameChanged) return;
                        const name = normalizeUsername(username);
                        const problem = validateUsername(name);
                        if (problem) {
                          setErrors((prev) => ({ ...prev, username: problem }));
                          return;
                        }
                        void isUsernameAvailable(name).then((available) => {
                          if (available === false) {
                            setErrors((prev) => ({
                              ...prev,
                              username: `~ @${name} is taken, try another ~`,
                            }));
                          }
                        });
                      }}
                      placeholder="glitterqueen2005"
                      error={errors.username}
                      autoComplete="nickname"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={USERNAME_LIMITS.max}
                      readOnly={!!cooldownEndsAt}
                      // Not faded: opacity-60 put the name at 3.44 on cottage-core.
                      // The hint below says it is locked and until when.
                      className={cooldownEndsAt ? 'cursor-not-allowed' : ''}
                      // A locked field has to say why to VoiceOver too, not just
                      // on screen (finding 75).
                      aria-describedby={usernameHintId}
                    />
                    <p
                      id={usernameHintId}
                      className="text-xs mt-2"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {cooldownEndsAt
                        ? `u can change ur username again on ${formatUsernameCooldownDate(cooldownEndsAt)} ~ one change every 30 days keeps ur links pointing at u`
                        : usernameChanged
                          ? 'heads up: ur public link changes 2, so links u already shared stop working. ur old @handle stays urs — nobody else can take it'
                          : 'ur @handle and ur public page link. lowercase letters, numbers, _ and -'}
                    </p>
                  </div>

                  {/* Status Message */}
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      {/* 📟, the glyph Header and PublicProfileView already use for
                          status. This was a 14px monochrome Pepicon while every
                          other section heading in the modal carried a 20px retro
                          icon — Pepicons mark controls here, retro icons mark
                          sections, and this was the control system doing a
                          section's job. No `color`: emoji ignore it. */}
                      <span aria-hidden="true" style={{ fontSize: '20px', lineHeight: 1 }}>
                        📟
                      </span>
                      status message
                    </h3>
                    <Input
                      type="text"
                      value={statusMessage}
                      aria-label="Status message"
                      onChange={(e) => {
                        setStatusMessage(e.target.value);
                        if (errors.statusMessage) {
                          setErrors((prev) => ({ ...prev, statusMessage: undefined }));
                        }
                      }}
                      placeholder="what's on ur mind..."
                      error={errors.statusMessage}
                      maxLength={VALIDATION.statusMessage.maxLength}
                    />
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        shows in ur header, sidebar, and public page
                      </p>
                      <p className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {statusMessage.length}/{VALIDATION.statusMessage.maxLength}
                      </p>
                    </div>
                  </div>

                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <Windows95WordPad size={20} alt="" />
                      about me
                    </h3>
                    <Textarea
                      value={bio}
                      aria-label="About me"
                      onChange={(e) => {
                        setBio(e.target.value);
                        if (errors.bio) {
                          setErrors((prev) => ({ ...prev, bio: undefined }));
                        }
                      }}
                      placeholder="tell the world about urself... ur interests, ur dreams, ur fav song lyrics..."
                      rows={4}
                      error={errors.bio}
                      charCount={{ current: bio.length, max: VALIDATION.bio.maxLength }}
                      hint="share a bit about urself"
                    />
                  </div>
                </ProfileSectionPanel>

                <ProfileSectionPanel id="vibe" tabbed visible={showSection('vibe')}>
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <VisualStudioFace size={20} alt="" />
                      current mood
                    </h3>
                    <Select
                      value={currentMood}
                      onChange={(e) => setCurrentMood(e.target.value)}
                      placeholder="no mood set"
                      options={MOOD_SELECT_OPTIONS}
                      aria-label="Select your current mood"
                    />
                    <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                      shows on ur sidebar - update anytime!
                    </p>
                  </div>

                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <WinampIcon size={20} alt="" />
                      currently listening 2
                    </h3>
                    <Input
                      type="text"
                      value={currentMusic}
                      aria-label="Currently listening to"
                      onChange={(e) => setCurrentMusic(e.target.value)}
                      placeholder="song, artist, or youtube link..."
                      maxLength={200}
                    />
                    <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                      what's on ur playlist rn?
                    </p>
                  </div>

                  {/* Theme Picker */}
                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      <Windows95Configuration size={20} alt="" />
                      theme
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:gap-3">
                      {THEMES.map((theme) => (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => {
                            setSelectedTheme(theme.id);
                            applyTheme(theme.id);
                          }}
                          aria-pressed={selectedTheme === theme.id}
                          className="p-2 sm:p-3 rounded-lg text-left transition-all border-2 border-dotted"
                          style={{
                            backgroundColor:
                              selectedTheme === theme.id
                                ? 'color-mix(in srgb, var(--accent-primary) 15%, var(--card-bg))'
                                : 'var(--card-bg)',
                            borderColor:
                              selectedTheme === theme.id
                                ? 'var(--accent-primary)'
                                : 'var(--border-primary)',
                            transform: selectedTheme === theme.id ? 'scale(1.02)' : 'scale(1)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            {theme.previewColors.map((color, i) => (
                              <div
                                key={i}
                                className="w-4 h-4 rounded-full"
                                style={{
                                  backgroundColor: color,
                                  border: '1px solid var(--border-primary)',
                                }}
                              />
                            ))}
                          </div>
                          <p className="text-xs title-bold" style={{ color: 'var(--text-body)' }}>
                            {theme.name}
                          </p>
                          <p
                            className="text-[0.6875rem]"
                            // Muted text on the selected tint is 4.29 on emo-dark.
                            style={{
                              color:
                                selectedTheme === theme.id
                                  ? 'var(--text-body)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            {theme.description}
                          </p>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                      change the whole room whenever you feel like it
                    </p>
                  </div>

                  <div className="xanga-box p-4">
                    <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                      {/* The same `stars` glyph was doing duty for both this
                            and `status message`, so it encoded nothing. This
                            section is about emoji; there is no retro icon that
                            fits, and an emoji describes it exactly. */}
                      <span aria-hidden="true" style={{ fontSize: '20px', lineHeight: 1 }}>
                        😀
                      </span>
                      emoji style
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {EMOJI_STYLES.map((emojiStyle) => (
                        <button
                          key={emojiStyle.id}
                          type="button"
                          onClick={() => {
                            setSelectedEmojiStyle(emojiStyle.id);
                            setEmojiStyle(emojiStyle.id);
                          }}
                          aria-pressed={selectedEmojiStyle === emojiStyle.id}
                          className="p-2 sm:p-3 rounded-lg text-left transition-all border-2 border-dotted"
                          style={{
                            backgroundColor:
                              selectedEmojiStyle === emojiStyle.id
                                ? 'color-mix(in srgb, var(--accent-primary) 15%, var(--card-bg))'
                                : 'var(--card-bg)',
                            borderColor:
                              selectedEmojiStyle === emojiStyle.id
                                ? 'var(--accent-primary)'
                                : 'var(--border-primary)',
                            transform:
                              selectedEmojiStyle === emojiStyle.id ? 'scale(1.02)' : 'scale(1)',
                          }}
                        >
                          {/* Preview row showing 3 sample emoji */}
                          <div className="flex items-center gap-1 mb-1">
                            {['❤️', '🔥', '😂'].map((emoji) => (
                              <StyledEmoji
                                key={emoji}
                                emoji={emoji}
                                size={18}
                                overrideStyle={emojiStyle.id}
                              />
                            ))}
                          </div>
                          <p className="text-xs title-bold" style={{ color: 'var(--text-body)' }}>
                            {emojiStyle.name}
                          </p>
                          <p
                            className="text-xs"
                            style={{
                              color:
                                selectedEmojiStyle === emojiStyle.id
                                  ? 'var(--text-body)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            {emojiStyle.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </ProfileSectionPanel>

                <ProfileSectionPanel id="public" tabbed visible={showSection('public')}>
                  {/* Public Page Settings */}
                  <PublicPageSettings
                    enabled={isPublic}
                    savedEnabled={savedIsPublic}
                    publicUrl={publicProfileUrl}
                    copied={copiedUrl}
                    shareSupported={shareSupported}
                    onRequestPublish={() => setShowPublishConfirm(true)}
                    onUnpublish={() => {
                      setIsPublic(false);
                      setCopiedUrl(false);
                    }}
                    onCopy={() => void handleCopyPublicUrl()}
                  />
                </ProfileSectionPanel>

                <ProfileSectionPanel id="safety" tabbed visible={showSection('safety')}>
                  {/* Blocked Users Section */}
                  {blockedUsers.length > 0 && (
                    <div className="xanga-box p-4">
                      <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                        <Windows95Password size={20} alt="" />
                        blocked users
                      </h3>
                      {blockedLoading ? (
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          loading...
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {blockedUsers.map((block) => (
                            <div
                              key={block.blocked_id}
                              className="flex items-center justify-between gap-2 p-2 rounded"
                              style={{
                                backgroundColor:
                                  'color-mix(in srgb, var(--bg-primary) 50%, var(--card-bg))',
                              }}
                            >
                              {/* Was the first 8 characters of a user id, which
                                  told you nothing about whom you were unblocking
                                  (finding 100). The name is withheld once their
                                  page is private; the date then tells two such
                                  rows apart. */}
                              <div className="flex-1 min-w-0 text-xs">
                                {block.username ? (
                                  <>
                                    <p
                                      className="font-semibold truncate"
                                      style={{ color: 'var(--text-body)' }}
                                    >
                                      {block.display_name?.trim() || `@${block.username}`}
                                    </p>
                                    {block.display_name?.trim() && (
                                      <p
                                        className="truncate"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        @{block.username}
                                      </p>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <p style={{ color: 'var(--text-body)' }}>
                                      someone w/ a private page
                                    </p>
                                    {block.created_at && (
                                      <p style={{ color: 'var(--text-muted)' }}>
                                        blocked {formatDate(block.created_at)}
                                      </p>
                                    )}
                                  </>
                                )}
                              </div>
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                type="button"
                                disabled={unblocking}
                                onClick={async () => {
                                  if (unblockingRef.current) return;
                                  unblockingRef.current = true;
                                  setUnblocking(true);
                                  // toggleBlock never throws, so the lock always lifts.
                                  const { error } = await toggleBlock(block.blocked_id);
                                  unblockingRef.current = false;
                                  setUnblocking(false);
                                  if (error) {
                                    onError?.(error);
                                  } else {
                                    setBlockedUsers((prev) =>
                                      prev.filter((b) => b.blocked_id !== block.blocked_id)
                                    );
                                    onSuccess?.(SUCCESS_MESSAGES.block.unblocked);
                                  }
                                }}
                                // Secondary tier: unblocking is an action. It was
                                // accent-secondary on its own tint (3.73:1); the
                                // ghost paints --card-bg under its accent label.
                                className="xanga-button-ghost title-bold text-xs px-3 py-1 min-h-[44px] flex items-center"
                              >
                                ~ unblock ~
                              </motion.button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </ProfileSectionPanel>

                {/* Preview Section */}
                <div className="xanga-box p-4" hidden={!showSection('profile')}>
                  <h3 className="xanga-title text-base sm:text-lg mb-3">~ preview ~</h3>
                  <div className="flex items-start gap-3 sm:gap-4">
                    <Avatar src={avatarUrl} alt="Preview" size="lg" fallbackSeed={fallbackSeed} />
                    <div className="flex-1 min-w-0">
                      <h4 className="xanga-title text-lg sm:text-xl truncate">
                        {displayName || '✨ new user ✨'}
                      </h4>
                      <p
                        className="text-xs mt-1 italic line-clamp-2"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {bio || 'no bio yet...'}
                      </p>
                      {statusMessage && <p className="aim-status mt-2">📟 ~ {statusMessage} ~</p>}
                      {currentMood && (
                        <p className="text-xs mt-1" style={{ color: 'var(--accent-primary)' }}>
                          mood: {currentMood}
                        </p>
                      )}
                      {currentMusic && (
                        <p className="text-xs mt-1" style={{ color: 'var(--accent-secondary)' }}>
                          🎵 {currentMusic}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </form>
            </fieldset>
          </div>

          <ModalFooter className="flex flex-col items-center gap-2 flex-shrink-0">
            {/* centred as a pair, matching the composer footer */}
            <div className="editor-actions flex w-full justify-center gap-4">
              <button
                type="button"
                onClick={handleCancel}
                disabled={phase === 'writing'}
                className="xanga-button-ghost px-4 py-2 text-xs title-bold min-h-[44px] disabled:opacity-50"
              >
                cancel
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSubmit}
                className="xanga-button flex items-center gap-2 text-sm whitespace-nowrap"
              >
                <span className="title-flourish flex">
                  <Pepicon name="floppyDisk" size={14} />
                </span>
                {phase === 'checking'
                  ? 'checking...'
                  : phase === 'writing'
                    ? 'saving...'
                    : '~ save changes ~'}
              </button>
            </div>
          </ModalFooter>
        </ModalFrame>

        {showPublishConfirm && (
          <ConfirmDialog
            title="~ publish ur public page? ~"
            message={
              <div className="space-y-2">
                <p>this makes a public page for the entries u mark public.</p>
                <p style={{ color: 'var(--text-muted)' }}>
                  private entries & private chapters stay hidden. anyone with the link can read ur
                  public entries after u save.
                </p>
              </div>
            }
            confirmLabel="~ publish page ~"
            cancelLabel="keep private"
            onConfirm={() => {
              setIsPublic(true);
              setShowPublishConfirm(false);
            }}
            onCancel={() => setShowPublishConfirm(false)}
          />
        )}
      </ModalOverlay>
    </AnimatePresence>
  );
}
