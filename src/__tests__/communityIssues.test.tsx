import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { HostelIssuesCard } from '@/components/student/HostelIssuesCard';
import { CommunityIssuesModal } from '@/components/student/CommunityIssuesModal';
import { communityIssuesService, type CommunityIssue } from '@/services/api/communityIssues.service';

vi.mock('@/hooks/useCommunityIssuesSocket', () => ({
  useCommunityIssuesSocket: () => {},
}));

vi.mock('@/services/api/communityIssues.service', async () => {
  const actual = await vi.importActual<typeof import('@/services/api/communityIssues.service')>('@/services/api/communityIssues.service');
  return {
    ...actual,
    communityIssuesService: {
      ...actual.communityIssuesService,
      getSummary: vi.fn(),
      list: vi.fn(),
      getDetail: vi.fn(),
      confirm: vi.fn(),
      withdraw: vi.fn(),
    },
  };
});

const SAMPLE_ISSUE: CommunityIssue = {
  _id: 'issue_1',
  title: 'Water supply interruption',
  description: 'No water supply on Floor 2 washrooms since 7 AM.',
  category: 'water',
  status: 'in_progress',
  statusLabel: 'In Progress',
  affectedScope: 'floor',
  affectedLocation: 'Floor 2 Washrooms',
  affectedFloor: 'Floor 2',
  affectedFacility: 'water',
  reporterDisplayName: 'Resident',
  createdAt: '2026-12-29T06:00:00.000Z',
  updatedAt: '2026-12-29T08:00:00.000Z',
  latestAdminUpdate: 'Maintenance team is inspecting the supply.',
  affectedResidentCount: 7,
  hasConfirmed: false,
  isReporter: false,
  canWithdraw: false,
  timeline: [
    { key: 'reported', title: 'Issue reported', status: 'completed', description: 'A resident reported a water supply interruption.', timestamp: '2026-12-29T06:00:00.000Z' },
    { key: 'acknowledged', title: 'Administration acknowledged', status: 'completed', description: 'Hostel administration acknowledges the issue.', timestamp: '2026-12-29T06:30:00.000Z' },
    { key: 'in_progress', title: 'Maintenance in progress', status: 'active', description: 'Maintenance team is inspecting the supply.', timestamp: '2026-12-29T07:15:00.000Z' },
    { key: 'resolved', title: 'Issue resolved', status: 'pending', description: 'Awaiting confirmation of resolution.', timestamp: null },
  ],
  adminUpdates: [
    { message: 'Maintenance team is inspecting the supply.', authorLabel: 'Administration', createdAt: '2026-12-29T07:15:00.000Z' },
  ],
  statusHistory: [
    { previousStatus: null, newStatus: 'pending', newStatusLabel: 'Open', note: 'Issue reported', updatedByLabel: 'Resident', updatedAt: '2026-12-29T06:00:00.000Z' },
    { previousStatus: 'pending', newStatus: 'acknowledged', newStatusLabel: 'Acknowledged', note: 'Acknowledged', updatedByLabel: 'Administration', updatedAt: '2026-12-29T06:30:00.000Z' },
  ],
};

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Student Hostel Issues Card & Expandable Community Issues Modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Hostel Issues summary counts, preview item, and opens board on View All click', async () => {
    vi.mocked(communityIssuesService.getSummary).mockResolvedValue({
      activeCount: 3,
      openCount: 2,
      inProgressCount: 1,
      resolvedRecentCount: 4,
      hostel: 'MAIN',
      preview: [SAMPLE_ISSUE],
    });
    const onOpenBoard = vi.fn();

    wrap(<HostelIssuesCard hostelKey="MAIN" onOpenBoard={onOpenBoard} />);
    await waitFor(() => expect(screen.getByText('Hostel Issues')).toBeInTheDocument());
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('Water supply interruption')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /View All/i }));
    expect(onOpenBoard).toHaveBeenCalledTimes(1);
  });

  it('displays error state with Retry button when summary fetch fails', async () => {
    vi.mocked(communityIssuesService.getSummary).mockRejectedValue(new Error('Network down'));
    wrap(<HostelIssuesCard hostelKey="MAIN" onOpenBoard={vi.fn()} />);
    await waitFor(() => expect(screen.getByText(/Could not load Hostel Issues/i)).toBeInTheDocument(), { timeout: 3500 });
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });

  it('renders community issue list with privacy-safe fields, filters, and confirmation action', async () => {
    vi.mocked(communityIssuesService.list).mockResolvedValue({
      success: true,
      data: [SAMPLE_ISSUE],
      total: 1,
      page: 1,
      totalPages: 1,
      limit: 10,
      hasNextPage: false,
      hasPrevPage: false,
    });
    vi.mocked(communityIssuesService.confirm).mockResolvedValue({
      data: { ...SAMPLE_ISSUE, hasConfirmed: true, canWithdraw: true, affectedResidentCount: 8 },
      alreadyConfirmed: false,
      message: 'Confirmed',
    });

    wrap(<CommunityIssuesModal open onOpenChange={vi.fn()} hostelKey="MAIN" />);
    await waitFor(() => expect(screen.getByText('Water supply interruption')).toBeInTheDocument());

    expect(screen.getByRole('tab', { name: 'All' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Open' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'In Progress' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Resolved' })).toBeInTheDocument();
    expect(screen.getByText('Resident')).toBeInTheDocument();
    expect(screen.getByText('Floor 2 Washrooms')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText(/Maintenance team is inspecting the supply/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /I am facing the same issue/i }));
    await waitFor(() => expect(communityIssuesService.confirm).toHaveBeenCalledWith('issue_1', 'MAIN'));
  });

  it('renders expanded detail view with full transparent communication timeline', async () => {
    vi.mocked(communityIssuesService.getDetail).mockResolvedValue(SAMPLE_ISSUE);

    wrap(<CommunityIssuesModal open onOpenChange={vi.fn()} hostelKey="MAIN" initialIssueId="issue_1" />);
    await waitFor(() => expect(screen.getByText('Issue Details & Timeline')).toBeInTheDocument());

    expect(screen.getAllByText('Issue reported').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Administration acknowledged')).toBeInTheDocument();
    expect(screen.getByText('Maintenance in progress')).toBeInTheDocument();
    expect(screen.getByText('Issue resolved')).toBeInTheDocument();
    expect(screen.getByText('7 residents affected')).toBeInTheDocument();
  });
});
