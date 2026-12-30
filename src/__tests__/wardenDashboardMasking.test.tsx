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
  feeService: {
    getFeeDashboard: vi.fn().mockResolvedValue({
      success: true,
      data: {
        students: [
          {
            id: 's1',
            user_id: 'u1',
            name: 'Ananya Sharma',
            username: 'ananya',
            phone: '9876543210',
            parent_phone: '9999999999',
            room_no: '101',
            fees: 8500,
            security_deposit: 5000,
            start_date: '2026-06-01T00:00:00.000Z',
            valid_date: '2027-01-15T00:00:00.000Z',
          },
        ],
        fees: [
          {
            id: 'f1',
            student_id: 's1',
            month: 'December 2026',
            amount: 8500,
            paid_amount: 0,
            late_fee: 0,
            discount: 0,
            status: 'unpaid',
            due_date: '2026-12-05T00:00:00.000Z',
          },
        ],
        payments: [
          {
            id: 'p1',
            student_id: 's1',
            month: 'December 2026',
            amount: 5000,
            security_deposit: 0,
            late_fee: 0,
            discount: 0,
            payment_mode: 'upi',
            payment_date: new Date().toISOString(),
            receipt_no: 'RCPT-001',
          },
        ],
        deposits: [],
        summary: {
          totalStudents: 1,
          totalExpected: null,
          totalCollected: null,
          totalPending: null,
          overdueAmount: null,
          upcomingAmount: null,
          collectionRate: null,
        },
        total: 1,
        totalPages: 1,
      },
    }),
    sendFeeReminder: vi.fn(),
  },
  settingsService: {
    getHostelSettings: vi.fn().mockResolvedValue({
      success: true,
      data: {
        lateFeePerDay: null,
        gracePeriodDays: 5,
        securityDeposit: null,
        curfewTime: '21:30',
        monthlyRentDueDay: 5,
      },
    }),
    clearCache: vi.fn(),
  },
}));

const mockApiGet = vi.fn((url: string) => {
  if (url === '/students/alerts/count') return Promise.resolve({ data: { success: true, data: { count: 2 } } });
  if (url === '/notifications') return Promise.resolve({ data: { data: [], unreadCount: 0 } });
  if (url.startsWith('/settings/')) {
    return Promise.resolve({
      data: {
        success: true,
        data: {
          lateFeePerDay: null,
          gracePeriodDays: 5,
          securityDeposit: null,
          curfewTime: '21:30',
          weeklyLaundrySlots: 2,
          monthlyRentDueDay: 5,
        },
      },
    });
  }
  if (url === '/billing/subscription') {
    return Promise.resolve({
      data: { success: true, data: { planName: 'Pro', billingCycle: 'MONTHLY', status: 'ACTIVE' } },
    });
  }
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
});

vi.mock('@/lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...(args as [string])),
    put: vi.fn(),
  },
  getSocket: vi.fn(() => Promise.resolve({
    connected: true,
    connect: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
  })),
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
import { dashboardService } from '@/services/api';
import AdminAlerts from '@/pages/admin/AdminAlerts';
import AllStudents from '@/pages/admin/AllStudents';
import FeeManagement from '@/pages/admin/FeeManagement';
import AdminSettings from '@/pages/admin/Settings';
import Notifications from '@/pages/admin/Notifications';
import { AdminTopBar } from '@/components/admin/AdminTopBar';
import { SidebarNavigation } from '@/components/admin/sidebar/SidebarNavigation';
import { SidebarHeader } from '@/components/admin/sidebar/SidebarHeader';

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

describe('Warden Navigation Parity, Fee Masking, Settings & Dashboard', () => {
  beforeEach(() => {
    mockApiGet.mockClear();
    mockAuthState = {
      user: { id: 'w1', role: 'warden', email: 'warden@hostel.test', organizationId: 'org1' },
      profile: { name: 'Riya Warden' },
      isAdmin: false,
      isWarden: true,
      isSuperAdmin: false,
      loading: false,
      hasFeature: (key: string) => ['student_management', 'room_management', 'attendance', 'complaints', 'laundry', 'mess_management', 'notifications', 'fee_management'].includes(key),
    };
  });

  it('shows exact operational Warden sidebar links, preserves Warden-only links, excludes SaaS Billing & Admin Management, and respects feature flags', async () => {
    const { rerender } = wrap(
      <>
        <SidebarHeader />
        <SidebarNavigation />
      </>
    );

    expect(screen.getByText('Warden Portal')).toBeInTheDocument();
    for (const label of [
      'Dashboard',
      'Register Student',
      'All Students',
      'Fee Management',
      'Room Management',
      'Leave Requests',
      'Laundry Management',
      'Complaints',
      'Suggestions',
      'Alert',
      'Settings',
      'Complete Hostel Profile',
      'Attendance & Passes',
      'Notifications',
      'Support',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText('SaaS Billing')).not.toBeInTheDocument();
    expect(screen.queryByText('Admin Management')).not.toBeInTheDocument();
    expect(screen.queryByText('Analytics')).not.toBeInTheDocument();
    expect(screen.queryByText('Expense Tracker')).not.toBeInTheDocument();
    expect(screen.queryByText('Cashflow & P&L')).not.toBeInTheDocument();

    // Disabled module disappears when hasFeature returns false
    mockAuthState = {
      ...mockAuthState,
      hasFeature: (key: string) => key !== 'laundry' && key !== 'room_management',
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <SidebarHeader />
          <SidebarNavigation />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.queryByText('Laundry Management')).not.toBeInTheDocument();
    expect(screen.queryByText('Room Management')).not.toBeInTheDocument();
  });

  it('keeps Warden dashboard free of navigation module cards while preserving Menu Ratings Overview and masked Financial Overview', async () => {
    const { container } = wrap(<AdminDashboard />);
    await waitFor(() => expect(screen.getByText('Menu Ratings Overview')).toBeInTheDocument());

    expect(screen.getByText(/Warden, Sunrise Main Branch/)).toBeInTheDocument();
    expect(screen.getByText('Riya Warden!')).toBeInTheDocument();
    expect(screen.queryByText(/Deepak Giri/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/View Leave Records/i)).not.toBeInTheDocument();
    expect(screen.getByText('Total Students')).toBeInTheDocument();
    expect(screen.getByText('Total Complaints')).toBeInTheDocument();
    expect(screen.getByText('Total Suggestions')).toBeInTheDocument();
    expect(screen.getAllByText('42').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('New Complaints')).toBeInTheDocument();
    expect(screen.getByText('Daily Complaints')).toBeInTheDocument();
    expect(screen.getByText('Distribution')).toBeInTheDocument();
    expect(screen.getByText('New Suggestions')).toBeInTheDocument();
    expect(screen.getByText('Manage Complaints')).toBeInTheDocument();
    expect(screen.getByText('Community Issues Board')).toBeInTheDocument();
    expect(screen.getByText('Manage Suggestions')).toBeInTheDocument();
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByText(/12 ratings/)).toBeInTheDocument();
    expect(screen.queryByText('Available Hostel Modules')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /View Details/i })).not.toBeInTheDocument();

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
    expect(screen.getByText('Hostel Admin!')).toBeInTheDocument();
    expect(screen.queryByText(/View Leave Records/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('warden-financial-overview')).not.toBeInTheDocument();
    expect(screen.queryByText('Available Hostel Modules')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Details/i })).toHaveAttribute('href', '/admin/analytics');
  });

  it('keeps Settings icon button accessible and scopes black header strictly to dashboard variant in AdminTopBar', () => {
    const { container, rerender } = wrap(<AdminTopBar title="Sunrise" subtitle="Warden Dashboard" variant="dashboard" />);
    expect(screen.getByLabelText('Settings')).toBeInTheDocument();
    expect(container.querySelector('header')?.className).toContain('bg-black');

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
          <AdminTopBar title="Fee Management" />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByLabelText('Settings')).toBeInTheDocument();
    expect(container.querySelector('header')?.className).toContain('bg-card');
    expect(container.querySelector('header')?.className).not.toContain('bg-black');
  });

  it('masks aggregate KPI cards and hides Export XLS in FeeManagement for Warden while keeping individual student fees visible', async () => {
    const { rerender } = wrap(<FeeManagement />, ['/admin/fees']);
    await waitFor(() => expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThan(0));

    // All 5 aggregate financial/percent KPI cards masked as ****; Total Students remains visible
    expect(screen.getAllByText('****').length).toBe(5);
    expect(screen.getByText('Fees Collected')).toBeInTheDocument();
    expect(screen.getByText('Pending Amount')).toBeInTheDocument();
    expect(screen.getByText('Overdue Amount')).toBeInTheDocument();
    expect(screen.getByText('Upcoming Amount')).toBeInTheDocument();
    expect(screen.getByText('Collection Rate')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export XLS/i })).not.toBeInTheDocument();

    // Individual student fee stays visible for operational payment workflows
    expect(screen.getAllByText(/8,500/).length).toBeGreaterThan(0);

    // Hostel Admin continues to see real aggregate numbers & Export XLS
    mockAuthState = {
      ...mockAuthState,
      user: { id: 'a1', role: 'admin', email: 'admin@hostel.test', organizationId: 'org1' },
      isAdmin: true,
      isWarden: false,
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/fees']}>
          <FeeManagement />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /Export XLS/i })).toBeInTheDocument());
    expect(screen.queryByText('****')).not.toBeInTheDocument();
  });

  it('opens hostel-level Settings to Warden without calling /billing/subscription or exposing Plan & Capacity / Admin links', async () => {
    wrap(<AdminSettings />, ['/admin/settings']);
    await waitFor(() => expect(screen.getByText('Branch Profile')).toBeInTheDocument());

    expect(screen.getByText('Operations & Fees')).toBeInTheDocument();
    expect(screen.getByText('Laundry Setup')).toBeInTheDocument();
    expect(screen.getByText('Registration')).toBeInTheDocument();
    expect(screen.getByText('Security & Roles')).toBeInTheDocument();
    expect(screen.queryByText('Plan & Capacity')).not.toBeInTheDocument();
    expect(screen.queryByText('Documents & Policies')).not.toBeInTheDocument();
    expect(screen.queryByText(/Upgrade Plan/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Complete Hostel Profile/i)).not.toBeInTheDocument();
    expect(mockApiGet).not.toHaveBeenCalledWith('/billing/subscription', expect.anything());
  });

  it('shows individual student fees and Collect Fee action in AdminAlerts for Warden', async () => {
    wrap(
      <Routes>
        <Route path="/admin/alerts" element={<AdminAlerts />} />
      </Routes>,
      ['/admin/alerts']
    );

    await waitFor(() => expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/₹8,500/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Collect Fee/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Collect$/i })).toBeInTheDocument();
  });

  it('shows individual student fees in AllStudents for both Warden and Hostel Admin', async () => {
    const { rerender } = wrap(<AllStudents />, ['/admin/students']);
    await waitFor(() => expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/₹8,500/).length).toBeGreaterThan(0);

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

  it('hides admin-only Send Notification button in Notifications for Warden', async () => {
    wrap(<Notifications />, ['/admin/notifications']);
    await waitFor(() => expect(screen.getByText('Sent Notifications')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Send Notification/i })).not.toBeInTheDocument();
  });

  it('renders live complaints, suggestions, and accurate distribution percentages without showing empty states', async () => {
    vi.mocked(dashboardService.getAdminDashboard).mockResolvedValueOnce({
      data: {
        stats: { totalStudents: 5, totalComplaints: 2, totalSuggestions: 1, studentsTrend: '+25%', complaintsTrend: '-10%', suggestionsTrend: '+100%' },
        complaintsSummary: { today: 1, thisWeek: 2, thisMonth: 2 },
        recentComplaints: [
          { _id: 'c1', title: 'WiFi down on 2nd floor', description: 'No signal', createdAt: '2026-12-29T10:00:00.000Z', category: 'WiFi', tag: 'WiFi' },
        ],
        recentSuggestions: [
          { _id: 'sg1', title: 'Add water cooler', description: 'Near study hall', createdAt: '2026-12-29T09:00:00.000Z' },
        ],
        complaintsData: [{ name: 'Dec 28', value: 1 }, { name: 'Dec 29', value: 1 }],
        allocationDistribution: { total: 5, allocated: 0, pending: 5, vacant: 0 },
        ratingSummary: { averageRating: 4.2, totalRatings: 9 },
      },
    } as never);

    wrap(<AdminDashboard />);
    await waitFor(() => expect(screen.getByText('WiFi down on 2nd floor')).toBeInTheDocument());
    expect(screen.getByText('Add water cooler')).toBeInTheDocument();
    expect(screen.queryByText('No recent complaints logged.')).not.toBeInTheDocument();
    expect(screen.queryByText('No recent suggestions')).not.toBeInTheDocument();
    expect(screen.getAllByText('0 (0%)').length).toBe(2);
    expect(screen.getByText('5 (100%)')).toBeInTheDocument();
    expect(screen.getByText('4.2')).toBeInTheDocument();
    expect(screen.getByText(/9 ratings/)).toBeInTheDocument();
  });
});
