import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  MASKED_FINANCIAL_VALUE,
  isWardenOnlyRole,
  formatINRWithMask,
  formatPercentWithMask,
  maskFinancialDisplay,
} from '@/utils/financialMask';

let mockAuthState = {
  user: { id: 'w1', role: 'warden', email: 'warden@hostel.test', organizationId: 'org1' },
  profile: { name: 'Riya Warden' },
  isAdmin: false,
  isWarden: true,
  isSuperAdmin: false,
  loading: false,
  hasFeature: (key: string) => ['student_management', 'attendance', 'complaints', 'laundry', 'mess_management', 'notifications', 'fee_management'].includes(key),
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/HostelContext', () => ({
  useHostel: () => ({
    selectedHostel: 'MAIN',
    currentBranch: { _id: 'h1', code: 'MAIN', name: 'Sunrise Main Branch', status: 'ACTIVE' },
    branches: [{ _id: 'h1', code: 'MAIN', name: 'Sunrise Main Branch', status: 'ACTIVE' }],
    isLoading: false,
  }),
}));

vi.mock('@/services/api', () => ({
  dashboardService: {
    getAdminDashboard: vi.fn().mockResolvedValue({
      data: {
        stats: { totalStudents: 42, totalComplaints: 5, totalSuggestions: 3, studentsTrend: '+4%', complaintsTrend: '-10%', suggestionsTrend: '+2%' },
        complaintsSummary: { today: 1, thisWeek: 3, thisMonth: 5 },
        recentComplaints: [],
        recentSuggestions: [],
        complaintsData: [{ name: 'Mon', value: 1 }, { name: 'Tue', value: 2 }],
        allocationDistribution: { total: 42, allocated: 40, pending: 2, vacant: 8 },
        ratingSummary: { averageRating: 4.5, totalRatings: 12 },
      },
    }),
  },
}));

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn((url: string) => {
      if (url === '/students/alerts/count') return Promise.resolve({ data: { success: true, data: { count: 2 } } });
      if (url === '/notifications') return Promise.resolve({ data: { data: [], unreadCount: 0 } });
      if (url === '/students/alerts') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 's1',
                name: 'Ananya Sharma',
                phone: '9876543210',
                roomNo: '101',
                fees: 8500,
                outstandingBalance: 8500,
                validDate: '2026-12-01T00:00:00.000Z',
                feeStatus: 'unpaid',
              },
            ],
          },
        });
      }
      if (url === '/students') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 's1',
                name: 'Ananya Sharma',
                username: 'ananya',
                phone: '9876543210',
                roomNo: '101',
                fees: 8500,
                startDate: '2026-06-01T00:00:00.000Z',
                validDate: '2027-01-15T00:00:00.000Z',
                status: 'ACTIVE',
              },
            ],
            pagination: { total: 1, totalPages: 1 },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    }),
    put: vi.fn(),
  },
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 400, height: 200 }}>{children}</div>
    ),
  };
});

import AdminDashboard from '@/pages/admin/AdminDashboard';
import AdminAlerts from '@/pages/admin/AdminAlerts';
import AllStudents from '@/pages/admin/AllStudents';
import { AdminTopBar } from '@/components/admin/AdminTopBar';

function wrap(ui: React.ReactElement, initialEntries = ['/admin/dashboard']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('financialMask utility', () => {
  it('detects Warden-only role strictly without masking Admin or Super Admin', () => {
    expect(isWardenOnlyRole({ role: 'warden' }, false, true)).toBe(true);
    expect(isWardenOnlyRole({ role: 'warden' }, false, false)).toBe(true);
    expect(isWardenOnlyRole({ role: 'admin' }, true, false)).toBe(false);
    expect(isWardenOnlyRole({ role: 'super_admin', isSuperAdmin: true }, true, false)).toBe(false);
    expect(isWardenOnlyRole({ role: 'warden', isSuperAdmin: true }, false, true)).toBe(false);
  });

  it('masks monetary and percentage values with exact "****" and never returns zero', () => {
    expect(formatINRWithMask(8500, true)).toBe(MASKED_FINANCIAL_VALUE);
    expect(formatINRWithMask(0, true)).toBe(MASKED_FINANCIAL_VALUE);
    expect(formatINRWithMask(null, true)).toBe(MASKED_FINANCIAL_VALUE);
    expect(formatPercentWithMask(94, true)).toBe(MASKED_FINANCIAL_VALUE);
    expect(maskFinancialDisplay(true, '₹12,500')).toBe('****');

    expect(formatINRWithMask(8500, false)).toBe('₹8,500');
    expect(formatPercentWithMask(94, false)).toBe('94%');
    expect(maskFinancialDisplay(false, '₹12,500')).toBe('₹12,500');
  });
});

describe('Warden Dashboard Parity & Financial Masking', () => {
  beforeEach(() => {
    mockAuthState = {
      user: { id: 'w1', role: 'warden', email: 'warden@hostel.test', organizationId: 'org1' },
      profile: { name: 'Riya Warden' },
      isAdmin: false,
      isWarden: true,
      isSuperAdmin: false,
      loading: false,
      hasFeature: (key: string) => ['student_management', 'attendance', 'complaints', 'laundry', 'mess_management', 'notifications', 'fee_management'].includes(key),
    };
  });

  it('renders Warden dashboard with operational modules, masked financial cards/chart, and no dead analytics link', async () => {
    const { container } = wrap(<AdminDashboard />);
    await waitFor(() => expect(screen.getByText('Available Hostel Modules')).toBeInTheDocument());

    expect(screen.getByText(/Warden, Sunrise Main Branch/)).toBeInTheDocument();
    expect(screen.getByText('All Students')).toBeInTheDocument();
    expect(screen.getByText('Attendance & Passes')).toBeInTheDocument();
    expect(screen.getByText('Laundry Management')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View Details/i })).not.toBeInTheDocument();

    // Financial cards retained with labels and exact "****" values
    const finSection = screen.getByTestId('warden-financial-overview');
    for (const label of [
      "This Month's Collection",
      'Total Collection',
      'Pending Fees',
      'Outstanding Amount',
      'Security Deposit Total',
      'Monthly Revenue',
      'Collection Percentage',
      'Fee Analytics & Collection Trend',
    ]) {
      expect(finSection.textContent).toContain(label);
    }
    expect(finSection.textContent).toContain('****');
    expect(finSection.textContent).not.toContain('₹');
    expect(container.querySelector('[aria-label="Fee analytics chart with masked financial values"]')).toBeTruthy();
  });

  it('keeps Hostel Admin dashboard unchanged (no Warden masked section, shows Manager subtitle and View Details link)', async () => {
    mockAuthState = {
      ...mockAuthState,
      user: { id: 'a1', role: 'admin', email: 'admin@hostel.test', organizationId: 'org1' },
      profile: { name: 'Hostel Admin' },
      isAdmin: true,
      isWarden: false,
    };

    wrap(<AdminDashboard />);
    await waitFor(() => expect(screen.getByText(/Manager, Sunrise Main Branch/)).toBeInTheDocument());
    expect(screen.queryByTestId('warden-financial-overview')).not.toBeInTheDocument();
    expect(screen.queryByText('Available Hostel Modules')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Details/i })).toHaveAttribute('href', '/admin/analytics');
  });

  it('hides dead Settings icon button from Warden in AdminTopBar while keeping it for Admin', () => {
    const { rerender } = wrap(<AdminTopBar title="Sunrise" subtitle="Warden Dashboard" />);
    expect(screen.queryByLabelText('Settings')).not.toBeInTheDocument();

    mockAuthState = {
      ...mockAuthState,
      user: { id: 'a1', role: 'admin', email: 'admin@hostel.test', organizationId: 'org1' },
      isAdmin: true,
      isWarden: false,
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AdminTopBar title="Sunrise" subtitle="Manager Dashboard" />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByLabelText('Settings')).toBeInTheDocument();
  });

  it('masks student fees as "****" in AdminAlerts and hides dead Collect Fee buttons for Wardens', async () => {
    wrap(
      <Routes>
        <Route path="/admin/alerts" element={<AdminAlerts />} />
      </Routes>,
      ['/admin/alerts']
    );

    await waitFor(() => expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThan(0));
    expect(screen.queryByText(/₹\s*8,500/)).not.toBeInTheDocument();
    expect(screen.getAllByText('****').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Collect Fee/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Collect$/i })).not.toBeInTheDocument();
  });

  it('masks student fees as "****" in AllStudents for Wardens while showing real ₹ amounts for Admins', async () => {
    const { rerender } = wrap(<AllStudents />, ['/admin/students']);
    await waitFor(() => expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThan(0));
    expect(screen.queryByText(/8,500/)).not.toBeInTheDocument();
    expect(screen.getAllByText('****').length).toBeGreaterThan(0);

    mockAuthState = {
      ...mockAuthState,
      user: { id: 'a1', role: 'admin', email: 'admin@hostel.test', organizationId: 'org1' },
      isAdmin: true,
      isWarden: false,
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/students']}>
          <AllStudents />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getAllByText(/₹8,500/).length).toBeGreaterThan(0));
  });
});
