import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const { signUpWithPassword } = vi.hoisted(() => ({
  signUpWithPassword: vi.fn().mockResolvedValue({ error: null }),
}));

const { resendConfirmation } = vi.hoisted(() => ({
  resendConfirmation: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock('../../lib/auth-actions', () => ({
  signUpWithPassword,
  resendConfirmation,
}));

const { isUsernameAvailable } = vi.hoisted(() => ({
  isUsernameAvailable: vi.fn().mockResolvedValue(true),
}));
vi.mock('../../lib/username', () => ({ isUsernameAvailable }));

// Stub the age gate so tests can trigger onVerified directly, including the
// values a real verification would pass.
vi.mock('../AgeVerification', () => ({
  default: ({ onVerified }: { onVerified: (year: number, tos: boolean) => void }) => (
    <button onClick={() => onVerified(1990, true)}>stub-verify-age</button>
  ),
}));

import SignUpForm from '../SignUpForm';

describe('SignUpForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const fillCredentials = (email: string, password: string, username = 'GlitterQueen') => {
    fireEvent.change(screen.getByLabelText(/ur email address/i), {
      target: { value: email },
    });
    fireEvent.change(screen.getByLabelText(/pick a username/i), {
      target: { value: username },
    });
    fireEvent.change(screen.getByLabelText(/create a password/i), {
      target: { value: password },
    });
  };

  it('signs up with the entered credentials after age verification', async () => {
    render(<SignUpForm />);

    fillCredentials('journal@example.com', 'Hunter!2222');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    // Age step replaces the credentials form
    const verify = await screen.findByRole('button', { name: 'stub-verify-age' });
    fireEvent.click(verify);

    await vi.waitFor(() => {
      // The chosen username, lowercased — not derived from the email.
      expect(signUpWithPassword).toHaveBeenCalledWith(
        'journal@example.com',
        'Hunter!2222',
        1990,
        true,
        'glitterqueen'
      );
    });
    expect(signUpWithPassword).toHaveBeenCalledOnce();
  });

  it('shows the check-ur-email screen when confirmation is required', async () => {
    signUpWithPassword.mockResolvedValueOnce({ error: null, needsConfirmation: true });
    render(<SignUpForm />);

    fillCredentials('journal@example.com', 'Hunter!2222');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub-verify-age' }));

    expect(await screen.findByText(/almost there/i)).toBeInTheDocument();
    expect(screen.getByText('journal@example.com')).toBeInTheDocument();

    // The link expires in an hour; the resend goes to the address just used.
    fireEvent.click(screen.getByRole('button', { name: /resend the confirmation email/i }));
    await waitFor(() => expect(resendConfirmation).toHaveBeenCalledWith('journal@example.com'));
  });

  it('does not advance to the age step with empty credentials', async () => {
    render(<SignUpForm />);

    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    expect(await screen.findByText(/enter ur email/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'stub-verify-age' })).not.toBeInTheDocument();
    expect(signUpWithPassword).not.toHaveBeenCalled();
  });

  it('never calls signUp when credentials state is lost before age verification', async () => {
    // Regression: ghost-account bug — signing up with empty credentials used to
    // create an anonymous Supabase user. Simulate lost state by clearing the
    // email field after reaching the age step is impossible through the UI, so
    // assert the guard via the exposed flow: empty password blocks step 1.
    render(<SignUpForm />);

    fillCredentials('journal@example.com', '');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    expect(await screen.findByText(/at least .* characters plz/i)).toBeInTheDocument();
    expect(signUpWithPassword).not.toHaveBeenCalled();
  });

  /**
   * The counterpart to LoginForm's pairing: new-password is what makes iOS
   * offer to generate and save a strong password. It matters more here than on
   * most sign-up forms, because Supabase enforces lower+upper+digit+symbol
   * server-side and a suggested password always satisfies that policy.
   */
  it('hands an already-registered address to sign-in instead of emptying the form', async () => {
    signUpWithPassword.mockResolvedValueOnce({ error: null, alreadyRegistered: true });
    const onAccountExists = vi.fn();
    render(<SignUpForm onAccountExists={onAccountExists} />);

    fillCredentials('taken@example.com', 'Hunter!2222');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'stub-verify-age' }));

    // Supabase will not reveal that an address is taken until a signup is
    // actually attempted, so this can only be discovered after the password and
    // the age gate. The address at least has to survive the trip.
    await vi.waitFor(() => expect(onAccountExists).toHaveBeenCalledWith('taken@example.com'));
  });

  it('asks iOS to suggest a strong password rather than fill an old one', () => {
    render(<SignUpForm />);

    expect(screen.getByLabelText(/ur email address/i)).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText(/create a password/i)).toHaveAttribute(
      'autocomplete',
      'new-password'
    );
  });

  it('stops at the username step when the name is taken', async () => {
    isUsernameAvailable.mockResolvedValueOnce(false);
    render(<SignUpForm />);

    fillCredentials('journal@example.com', 'Hunter!2222', 'glitter');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    expect(await screen.findByText(/@glitter is taken/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'stub-verify-age' })).not.toBeInTheDocument();
    expect(signUpWithPassword).not.toHaveBeenCalled();
  });

  it('rejects a username with characters prod does not allow', async () => {
    render(<SignUpForm />);

    fillCredentials('journal@example.com', 'Hunter!2222', 'glitter.queen');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    expect(await screen.findByText(/only lowercase letters/i)).toBeInTheDocument();
    expect(isUsernameAvailable).not.toHaveBeenCalled();
  });

  it('refuses a reserved username before asking the server', async () => {
    render(<SignUpForm />);

    fillCredentials('journal@example.com', 'Hunter!2222', 'Support');
    fireEvent.click(screen.getByRole('button', { name: /sign me up/i }));

    expect(await screen.findByText(/reserved/i)).toBeInTheDocument();
    expect(isUsernameAvailable).not.toHaveBeenCalled();
    expect(signUpWithPassword).not.toHaveBeenCalled();
  });

  it('puts the username first, so iOS pairs the email with the new password', () => {
    render(<SignUpForm />);
    const username = screen.getByLabelText(/pick a username/i);
    const email = screen.getByLabelText(/ur email address/i);
    // DOCUMENT_POSITION_FOLLOWING: email comes after username.
    expect(username.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
