import { supabase } from './supabase';
import { toUserMessage } from './errors';
import { withRetry, withTimeLimit } from './retry';

/** Report categories shown to the user. Must match the DB check constraint. */
export const REPORT_REASONS = [
  { value: 'harassment', label: 'harassment or bullying' },
  { value: 'adult', label: 'adult or sexual content' },
  { value: 'violence', label: 'violence or self-harm' },
  { value: 'spam', label: 'spam or scam' },
  { value: 'other', label: 'something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export type ReportTarget =
  | { kind: 'entry'; id: string; title: string }
  | { kind: 'page'; username: string };

/**
 * Files a report against a public entry, or against a public page itself.
 *
 * This used to be a `mailto:` link, which silently did nothing on any device
 * without a configured Mail account — no record, no confirmation. It now writes
 * a durable row via a SECURITY DEFINER RPC that works for signed-out visitors
 * too, so the report always lands somewhere the operator can act on.
 */
export async function reportContent(
  target: ReportTarget,
  reason: ReportReason,
  details?: string
): Promise<{ error: string | null }> {
  try {
    // Not retried: a report whose response was lost has already landed, and a
    // second one would file it (and email the operator) twice.
    const report = { p_reason: reason, p_details: details?.trim() || null };
    const { error } =
      target.kind === 'entry'
        ? await supabase.rpc('report_public_post', { p_post_id: target.id, ...report })
        : await supabase.rpc('report_public_profile', { p_username: target.username, ...report });
    if (error) throw error;
    return { error: null };
  } catch (err) {
    return { error: toUserMessage(err) };
  }
}

/**
 * Blocks the owner of a public page by username.
 *
 * The public profile RPC deliberately withholds the owner's user id, so the
 * username is resolved server-side. Requires an account — callers should send
 * signed-out users to sign-up instead. Its dialog stays shut until this ends, and
 * trying again is safe: blocking someone twice changes nothing.
 */
export async function blockUserByUsername(username: string): Promise<{ error: string | null }> {
  try {
    const { error } = await withTimeLimit((signal) =>
      withRetry(async () =>
        supabase.rpc('block_user_by_username', { p_username: username }).abortSignal(signal)
      )
    );
    if (error) throw error;
    return { error: null };
  } catch (err) {
    return { error: toUserMessage(err) };
  }
}
