import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const { reportContent } = vi.hoisted(() => ({
  reportContent: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock('../../lib/reporting', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/reporting')>();
  return { ...actual, reportContent };
});

import ReportDialog from '../ReportDialog';

const ENTRY = { kind: 'entry', id: 'post-123', title: 'A Title' } as const;

describe('ReportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reportContent.mockResolvedValue({ error: null });
  });

  it('files the report through the RPC that writes a row', async () => {
    render(<ReportDialog target={ENTRY} onClose={vi.fn()} />);

    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));

    // The whole point of this component: a durable row, never a mailto: anchor,
    // which is a silent no-op in a WKWebView with no Mail account configured.
    await vi.waitFor(() => expect(reportContent).toHaveBeenCalled());
    expect(reportContent.mock.calls[0]![0]).toEqual(ENTRY);
  });

  it('confirms to the reporter that it landed', async () => {
    render(<ReportDialog target={ENTRY} onClose={vi.fn()} />);

    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));

    // Silence after reporting is what the mailto path gave people.
    expect(await screen.findByText(/thanks, we got it/i)).toBeInTheDocument();
  });

  it('surfaces a failure instead of claiming success', async () => {
    reportContent.mockResolvedValueOnce({
      error: 'Network error. Please check your connection.',
    });
    render(<ReportDialog target={ENTRY} onClose={vi.fn()} />);

    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/network error/i);
    expect(screen.queryByText(/thanks, we got it/i)).not.toBeInTheDocument();
  });

  it('will not send without a reason', () => {
    render(<ReportDialog target={ENTRY} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: /send report/i })).toBeDisabled();
  });

  it('reports a page as a page', async () => {
    const page = { kind: 'page', username: 'glitterkid' } as const;
    render(<ReportDialog target={page} onClose={vi.fn()} />);

    expect(screen.getByText('@glitterkid')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));

    expect(await screen.findByText(/this page has been sent/i)).toBeInTheDocument();
    expect(reportContent.mock.calls[0]![0]).toEqual(page);
  });
});
