import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FeedbackPage } from './FeedbackPage';
import { apiClient } from '../../services/apiClient';

const showToast = vi.fn();
vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

const feedbackRows = [
  {
    id: 'fb-1',
    type: 'bug',
    title: 'Export fails on Android',
    description: 'Tapping export closes the page.',
    status: 'open',
    adminNotes: null,
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
  },
  {
    id: 'fb-2',
    type: 'feature',
    title: 'Monthly charts',
    description: 'Show a chart of monthly spending.',
    status: 'in-progress',
    adminNotes: 'We are building this now.',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-29T09:30:00.000Z',
  },
  {
    id: 'fb-3',
    type: 'praise',
    title: 'Love the lime accent',
    description: 'The new look is clear and fast.',
    status: 'resolved',
    adminNotes: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:00.000Z',
  },
  {
    id: 'fb-4',
    type: 'general',
    title: 'Add more categories',
    description: 'Please add pets as a category.',
    status: 'declined',
    adminNotes: null,
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  },
];

describe('FeedbackPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    showToast.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows status labels, filters feedback and opens details with admin responses', async () => {
    vi.spyOn(apiClient, 'listMyFeedback').mockResolvedValue({ feedback: feedbackRows, total: 4 } as any);

    render(<FeedbackPage />);

    await waitFor(() => {
      expect(screen.getByText('Export fails on Android')).toBeInTheDocument();
      expect(screen.getByText('Monthly charts')).toBeInTheDocument();
    });

    expect(screen.getByText('Submitted')).toBeInTheDocument();
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('Declined')).toBeInTheDocument();

    // Filter to Bug reports.
    fireEvent.click(screen.getByRole('tab', { name: /Bug/ }));
    await waitFor(() => {
      expect(screen.getByText('Export fails on Android')).toBeInTheDocument();
      expect(screen.queryByText('Monthly charts')).not.toBeInTheDocument();
    });

    // Detail view for a submission without a team response.
    fireEvent.click(screen.getByRole('button', { name: /Bug: Export fails on Android/ }));
    const detail = screen.getByRole('dialog');
    expect(within(detail).getByText('Tapping export closes the page.')).toBeInTheDocument();
    expect(within(detail).getByText('No team response yet. Status updates will appear here.')).toBeInTheDocument();
    const closeButtons = within(detail).getAllByRole('button', { name: 'Close' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);

    // Feature details show the real admin response and its timestamp.
    fireEvent.click(screen.getByRole('tab', { name: /Feature/ }));
    await waitFor(() => {
      expect(screen.getByText('Monthly charts')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Feature: Monthly charts/ }));
    const featureDetail = screen.getByRole('dialog');
    expect(within(featureDetail).getByText('Response from the SubTrack team')).toBeInTheDocument();
    expect(within(featureDetail).getByText('We are building this now.')).toBeInTheDocument();
    expect(within(featureDetail).getByText(/Updated/)).toBeInTheDocument();
  });

  it('shows a category empty state when the filter has no submissions', async () => {
    vi.spyOn(apiClient, 'listMyFeedback').mockResolvedValue({ feedback: [feedbackRows[0]], total: 1 } as any);

    render(<FeedbackPage />);
    await waitFor(() => {
      expect(screen.getByText('Export fails on Android')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Praise/ }));
    await waitFor(() => {
      expect(screen.getByText('No praise feedback yet')).toBeInTheDocument();
    });
  });

  it('validates required fields inline and does not submit invalid feedback', async () => {
    vi.spyOn(apiClient, 'listMyFeedback').mockResolvedValue({ feedback: [], total: 0 } as any);
    const submitSpy = vi.spyOn(apiClient, 'submitFeedback');

    render(<FeedbackPage />);
    await waitFor(() => {
      expect(screen.getByText('No feedback yet')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Send Feedback/ }));

    expect(await screen.findByText('Add a short title for your feedback.')).toBeInTheDocument();
    expect(screen.getByText('Tell us a bit more in the description.')).toBeInTheDocument();
    expect(submitSpy).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', title: 'Add a short title for your feedback.' }),
    );

    // Character counters update with input.
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'New idea' } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: 'Add dark mode' } });
    expect(screen.getByText('8 / 200')).toBeInTheDocument();
    expect(screen.getByText('13 / 2000')).toBeInTheDocument();
  });

  it('submits trimmed feedback with the selected type and shows confirmation', async () => {
    const listSpy = vi
      .spyOn(apiClient, 'listMyFeedback')
      .mockResolvedValueOnce({ feedback: [], total: 0 } as any)
      .mockResolvedValueOnce({ feedback: [feedbackRows[1]], total: 1 } as any);
    const submitSpy = vi
      .spyOn(apiClient, 'submitFeedback')
      .mockResolvedValue({ feedback: { id: 'fb-new' } } as any);

    render(<FeedbackPage />);
    await waitFor(() => {
      expect(screen.getByText('No feedback yet')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('radio', { name: /Feature/ }));
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: '  New idea  ' } });
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: '  Add dark mode  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Feedback/ }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        type: 'feature',
        title: 'New idea',
        description: 'Add dark mode',
      });
    });

    expect(await screen.findByText('Thanks! We received your feedback.')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'success', title: 'Feedback sent! 🎉' }),
    );
    expect(listSpy).toHaveBeenCalledTimes(2);

    // The new submission appears in history after reload.
    expect(screen.getByText('Monthly charts')).toBeInTheDocument();
  });
});
