import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

type Args = { p_status?: string; p_report_id?: string; p_action?: string };
const { rpc } = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: Args) => Promise<{ data: unknown }>>(),
}));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

import ModerationView from '../ModerationView';

const report = (id: string, over = {}) => ({
  report_id: id,
  reason: 'harassment',
  details: null,
  status: 'open',
  created_at: '2026-12-24T00:00:00Z',
  post_id: 'post-1',
  post_title: 'mean entry',
  post_excerpt: 'mean words',
  post_is_private: false,
  author_username: 'meanie',
  reporter_username: null,
  report_count: 1,
  ...over,
});
let queues: Record<string, ReturnType<typeof report>[]>;

beforeEach(() => {
  queues = { open: [], actioned: [] };
  rpc
    .mockReset()
    .mockImplementation((name, args) =>
      Promise.resolve({ data: name === 'admin_list_reports' ? queues[args.p_status!] : 'ok' })
    );
});
const actions = () =>
  rpc.mock.calls.filter(([n]) => n === 'admin_resolve_report').map(([, a]) => a);

describe('ModerationView', () => {
  it('hides a reported page as a page, then offers to lift it', async () => {
    queues.open = [
      report('r1', { post_id: null, post_title: 'Meanie', post_excerpt: 'cruel bio' }),
    ];
    render(<ModerationView onGoHome={vi.fn()} />);

    expect(await screen.findByText('cruel bio')).toBeInTheDocument();
    expect(screen.getByText(/page of/)).toHaveTextContent('page of @meanie');
    fireEvent.click(screen.getByRole('button', { name: /hide page/ }));

    expect(await screen.findByText('~ page hidden ~')).toBeInTheDocument();
    expect(actions()).toEqual([{ p_report_id: 'r1', p_action: 'remove' }]);
    expect(screen.getByRole('button', { name: /lift the hide/ })).toBeInTheDocument();
  });

  it('calls something hidden only when a hide holds it', async () => {
    // Its author made r1's entry private and can undo that. r2's is held.
    queues.open = [
      report('r1', { post_is_private: true }),
      report('r2', { post_id: 'post-2', post_is_private: true }),
    ];
    queues.actioned = [report('r3', { post_id: 'post-2' })];
    render(<ModerationView onGoHome={vi.fn()} />);

    expect(await screen.findAllByText(/already hidden/)).toHaveLength(1);
    expect(screen.getAllByText(/the author can make it public again/)).toHaveLength(1);
    fireEvent.click(screen.getAllByRole('button', { name: /hide entry/ })[0]!);

    expect(await screen.findByText('~ entry hidden ~')).toBeInTheDocument();
    expect(screen.queryByText(/not held/)).not.toBeInTheDocument();
  });

  it('lists a hidden entry once however many reports hold it, and lifts it', async () => {
    queues.actioned = [report('r1'), report('r2'), report('r3', { post_id: 'post-2' })];
    render(<ModerationView onGoHome={vi.fn()} />);

    const section = (await screen.findByText(/hidden right now/)).closest('section')!;
    const lifts = within(section).getAllByRole('button', { name: /lift the hide/ });
    expect(lifts).toHaveLength(2);
    fireEvent.click(lifts[0]!);

    expect(await screen.findByText(/hide lifted/)).toBeInTheDocument();
    expect(actions()).toEqual([{ p_report_id: 'r1', p_action: 'restore' }]);
    expect(screen.getAllByRole('button', { name: /lift the hide/ })).toHaveLength(1);
  });
});
