import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ModalCloseButton,
  ModalFooter,
  ModalFrame,
  ModalHeader,
  ModalOverlay,
  Pepicon,
  Windows95MyComputer,
  Windows95WordPad,
  FloppyDisk,
  Windows95RecycleBin,
} from './ui';
import ConfirmDialog from './ConfirmDialog';
import { PRIVACY_URL, SUPPORT_URL, SWIPE_DISMISS_THRESHOLD, TERMS_URL } from '../lib/constants';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { toUserMessage } from '../lib/errors';
import { withRetry, withTimeLimit } from '../lib/retry';
import { hapticImpact, openUrl, saveTextFile } from '../lib/capacitor';
import { requireAuth } from '../lib/auth-guard';
import { forgetDraft } from '../lib/drafts';

const HELP_LINKS = [
  { label: 'get help', url: SUPPORT_URL },
  { label: 'privacy policy', url: PRIVACY_URL },
  { label: 'terms of service', url: TERMS_URL },
];

interface SettingsModalProps {
  onClose: () => void;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
  /**
   * useAuth's signOut, not supabase.auth.signOut. Only the hook's version marks
   * the sign-out as deliberate; a direct call looked to useAuth like an expired
   * session, so deleting an account showed "ur session expired" beside the
   * farewell.
   */
  onSignOut: (options?: { scope?: 'global' | 'local' }) => Promise<unknown>;
}

const DELETE_FAILED_NOTHING_REMOVED =
  'Your account could not be deleted, and nothing was removed. Please try again.';
/** The function waits up to 8s for its email after the account is already gone. */
const DELETE_LIMIT_MS = 30_000;
const DELETE_OUTCOME_UNKNOWN =
  "We couldn't confirm whether your account was deleted. Check your connection, then try signing in — if that fails, it was deleted.";

/**
 * What to say when deletion did not report success. "Nothing was removed" is a
 * promise, so it is only made when the function itself answered that the
 * one-transaction delete failed and rolled back. A dropped connection, a relay
 * error or a platform timeout can arrive after the server finished deleting,
 * and claiming nothing happened would then be false — the account is gone.
 * Not toUserMessage: its generic foreign-key text read like a half-deleted
 * account.
 */
async function deletionFailureMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await (error.context as Response).clone().json()) as { deleted?: boolean };
      if (body?.deleted === false) return DELETE_FAILED_NOTHING_REMOVED;
    } catch {
      // Not our function's JSON — a gateway or platform error. Unknown.
    }
  }
  return DELETE_OUTCOME_UNKNOWN;
}

export default function SettingsModal({
  onClose,
  onSuccess,
  onError,
  onSignOut,
}: SettingsModalProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteAccountLoading, setDeleteAccountLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, true, onClose);

  const handleExportData = async () => {
    setExporting(true);
    try {
      const auth = await requireAuth();
      if (auth.error) {
        onError?.(auth.error);
        return;
      }

      const { data, error } = await withRetry(async () => supabase.rpc('export_user_data'));
      if (error) throw error;

      // saveTextFile throws if the write or share fails, so the success message
      // below can never fire without a file actually reaching the user. The old
      // code used an <a download> click, which is a no-op in the iOS WebView —
      // it reported success while producing nothing.
      const delivered = await saveTextFile(
        `my-journal-data-${new Date().toISOString().split('T')[0]}.json`,
        JSON.stringify(data, null, 2)
      );

      // Dismissing the iOS share sheet is not success and not an error — say nothing.
      if (delivered) onSuccess?.('~ ur data has been exported! ~');
    } catch (err) {
      onError?.(toUserMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteAccountLoading(true);
    try {
      const auth = await requireAuth();
      if (auth.error !== null) {
        onError?.(auth.error);
        return;
      }

      // The delete-account edge function runs delete_user_account() as this
      // user and then emails them a confirmation — to the address on their own
      // session, never one the client supplies. Not wrapped in withRetry: a
      // retry after a deletion that succeeded but whose response was lost
      // would only fail with 401.
      const response = await withTimeLimit(
        (signal) =>
          supabase.functions.invoke<{
            deleted: boolean;
            emailed?: boolean;
          }>('delete-account', { method: 'POST', signal }),
        DELETE_LIMIT_MS
      );
      if (response.error || !response.data?.deleted) {
        onError?.(await deletionFailureMessage(response.error));
        return;
      }

      forgetDraft(auth.user.id);
      await hapticImpact();

      // Local scope: the user and all its sessions are already gone
      // server-side, so there is nothing for a global sign-out to revoke. It still
      // asks the server first, and a stall there must not hide the farewell.
      await withTimeLimit(() => onSignOut({ scope: 'local' })).catch(() => {});

      onSuccess?.('~ ur account has been deleted. farewell friend ~');
      onClose();
    } catch (err) {
      // Anything thrown here (requireAuth, the sign-out) happened without a
      // confirmed deletion, so the outcome is unknown, not "nothing removed".
      onError?.(await deletionFailureMessage(err));
    } finally {
      setDeleteAccountLoading(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <AnimatePresence>
      <ModalOverlay onClick={onClose}>
        <ModalFrame
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Account settings"
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={{ left: 0, right: 0.5 }}
          dragSnapToOrigin
          onDragEnd={(_, info) => {
            if (info.offset.x > SWIPE_DISMISS_THRESHOLD) {
              onClose();
            }
          }}
          className="max-w-md flex flex-col"
        >
          <ModalHeader
            title={
              <>
                <Pepicon name="gear" size={18} color="var(--accent-primary)" />~ settings ~
              </>
            }
            subtitle="~ manage ur account ~"
            action={<ModalCloseButton onClick={onClose} />}
          />

          {/* Content — scrolls, or a short window cuts off "delete account". */}
          <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
            {/* Export My Data */}
            <div className="xanga-box p-4">
              <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                <Windows95MyComputer size={20} alt="" />
                data
              </h3>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={handleExportData}
                disabled={exporting}
                // Outline tier: accent text, not --text-body. Near-black on a
                // dotted outline read as a disabled control beside the caution
                // button below it.
                className="xanga-button-ghost w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs title-bold min-h-[44px]"
              >
                <FloppyDisk size={18} alt="" />
                {exporting ? '~ exporting... ~' : '~ export my data ~'}
              </motion.button>
              <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                download all ur posts, reactions & profile as a json file
              </p>
            </div>

            {/* The only place these are linked once someone is signed in. Apple asks
                for the privacy policy to be easy to reach inside the app (5.1.1),
                and the age gate, which links it too, is seen once. */}
            <div className="xanga-box p-4">
              <h3 className="xanga-title text-base sm:text-lg mb-1 flex items-center gap-2">
                <Windows95WordPad size={20} alt="" />
                help & fine print
              </h3>
              <ul>
                {HELP_LINKS.map(({ label, url }) => (
                  <li key={url}>
                    {/* openUrl: a plain blank-target link does nothing in the
                        iOS app (see AgeVerification). */}
                    <a
                      href={url}
                      onClick={(e) => {
                        e.preventDefault();
                        void openUrl(url);
                      }}
                      className="xanga-link text-xs"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Delete Account — danger zone */}
            <div className="xanga-box p-4">
              <h3 className="xanga-title text-base sm:text-lg mb-3 flex items-center gap-2">
                <Windows95RecycleBin size={20} alt="" />
                leaving 4 good?
              </h3>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs title-bold border-2 transition min-h-[44px]"
                // --link-caution, not --accent-secondary: this is 12px bold
                // text, so it needs 4.5:1, and accent-secondary measures 3.23:1
                // on emo-dark and 3.54:1 on cottage-core. The most destructive
                // button in the app was unreadable on two of eight themes.
                // No caution tint behind it: a 12% tint pulled the text to 4.26
                // on classic-xanga and 4.06 on cottage-core.
                style={{
                  backgroundColor: 'var(--card-bg)',
                  color: 'var(--link-caution)',
                  borderColor: 'var(--link-caution)',
                }}
              >
                ~ delete account ~
              </motion.button>
              <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                this will permanently delete ur account & all ur data. this can't be undone!
              </p>
            </div>
          </div>

          <ModalFooter className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="xanga-button-ghost px-4 py-2 text-xs title-bold min-h-[44px]"
            >
              close
            </button>
          </ModalFooter>
        </ModalFrame>

        {/* Delete Account Confirmation */}
        {showDeleteConfirm && (
          <ConfirmDialog
            title="~ delete account? ~"
            message="this will permanently delete ur account, all ur posts, reactions & data. this can NOT be undone. r u absolutely sure?"
            confirmLabel="~ yes, delete everything ~"
            tone="danger"
            loading={deleteAccountLoading}
            onConfirm={handleDeleteAccount}
            onCancel={() => setShowDeleteConfirm(false)}
          />
        )}
      </ModalOverlay>
    </AnimatePresence>
  );
}
