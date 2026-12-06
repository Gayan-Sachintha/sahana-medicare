import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TimeGrid } from './DoctorBits';
import { ErrorBox, statusTone } from './ui';
import { ErrorBoundary } from './ErrorBoundary';
import type { SessionAvailability } from '../lib/types';
import '../i18n';

const session = {
  sessionId: 1, date: '2026-12-10', startTime: '16:00', endTime: '19:00', roomNo: '7', maxPatients: 20, bookedCount: 18,
  freeSlots: 2, nextNo: 19, nextEstimatedTime: '18:30', status: 'SCHEDULED', label: 'few_left',
  freeNumbers: [{ no: 19, time: '18:30' }, { no: 20, time: '18:40' }],
} as unknown as SessionAvailability;

describe('TimeGrid', () => {
  it('lists free numbers with 12h times and returns the one picked', async () => {
    const onPick = vi.fn();
    render(<TimeGrid s={session} onPick={onPick} />);
    expect(screen.getByText('6:30 PM')).toBeInTheDocument();
    await userEvent.click(screen.getByText('6:40 PM'));
    expect(onPick).toHaveBeenCalledWith(20, '18:40');
  });

  it('says when nothing is free', () => {
    render(<TimeGrid s={{ ...session, freeNumbers: [] }} onPick={() => {}} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ErrorBox', () => {
  it('shows the message and a retry button', async () => {
    const retry = vi.fn();
    render(<ErrorBox error={{ message: 'Server busy' }} onRetry={retry} />);
    expect(screen.getByText('Server busy')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button'));
    expect(retry).toHaveBeenCalled();
  });
});

describe('statusTone', () => {
  it('colours statuses', () => {
    expect(statusTone('PAID')).toBe('green');
    expect(statusTone('CANCELLED')).toBe('red');
    expect(statusTone('SOMETHING_NEW')).toBe('gray');
  });
});

describe('ErrorBoundary', () => {
  it('shows a reload message instead of a blank page when a page crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = () => {
      throw new Error('boom');
    };
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on this page.');
  });
});
