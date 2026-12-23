import React from 'react';
import axios, { AxiosAdapter } from 'axios';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import { AuthContext, AuthContextType } from '@/contexts/authContextInstance';
import { HostelContext, HostelContextType } from '@/contexts/hostelContextInstance';
import VerifyReceiptPage from '@/pages/verify/VerifyReceiptPage';
import FeeManagement from '@/pages/admin/FeeManagement';
import { feeService } from '@/services/api/fee.service';
import { settingsService } from '@/services/api/settings.service';
import { api as sharedApi } from '@/lib/api';

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
    connected: false,
    auth: {},
  })),
}));

function createAuthValue(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    user: {
      id: 'admin-1',
      name: 'Branch Admin',
      email: 'admin@hosteliq.in',
      username: 'branchadmin',
      role: 'admin',
      isAdmin: true,
      isSuperAdmin: false,
      isWarden: false,
      organizationId: 'org-1',
      organizationName: 'Apex Hostels',
      activeHostelId: 'hostel-1',
    },
    loading: false,
    isAdmin: true,
    isWarden: false,
    isSuperAdmin: false,
    isPrimaryAdmin: true,
    profile: {
      id: 'admin-1',
      user_id: 'admin-1',
      name: 'Branch Admin',
      email: 'admin@hosteliq.in',
      username: 'branchadmin',
      organizationId: 'org-1',
    },
    policyStatus: null,
    features: {},
    hasFeature: () => false,
    signIn: vi.fn(),
    signInWithGoogle: vi.fn(),
    requestGoogleRegistration: vi.fn(),
    completeGoogleSetup: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshProfile: vi.fn(),
    updatePolicyStatus: vi.fn(),
    ...overrides,
  };
}

function createHostelValue(overrides: Partial<HostelContextType> = {}): HostelContextType {
  const branches = [
    {
      _id: 'hostel-1',
      code: 'ALPHA',
      name: 'Alpha Residency',
      status: 'ACTIVE' as const,
    },
  ];
  return {
    selectedHostelId: 'hostel-1',
    selectedHostel: 'ALPHA',
    currentBranch: branches[0],
    branches,
    isLoading: false,
    error: null,
    refetchBranches: vi.fn().mockResolvedValue(undefined),
    setSelectedHostelId: vi.fn(),
    setSelectedHostel: vi.fn(),
    ...overrides,
  };
}

describe('Frontend Optimization & Performance TDD Suite', () => {
  const originalAdapter = axios.defaults.adapter;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    axios.defaults.adapter = originalAdapter;
    localStorage.clear();
    sessionStorage.clear();
  });

  it('3a. performSilentRefresh coalesces concurrent direct calls onto a single POST /auth/refresh request', async () => {
    let refreshCallCount = 0;

    const mockAdapter: AxiosAdapter = async (config) => {
      const url = String(config.url || '');
      if (url.includes('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return {
          data: { accessToken: 'fresh-access-1', refreshToken: 'fresh-refresh-1' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      return {
        data: { success: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    vi.resetModules();
    axios.defaults.adapter = mockAdapter;
    const { performSilentRefresh } = await import('@/lib/api');

    const [tokenA, tokenB] = await Promise.all([
      performSilentRefresh(),
      performSilentRefresh(),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(tokenA).toBe('fresh-access-1');
    expect(tokenB).toBe('fresh-access-1');
  });

  it('3b. concurrent performSilentRefresh() and 401 axios interceptor refresh coalesce onto ONE POST /auth/refresh call', async () => {
    let refreshCallCount = 0;
    let protectedAttempt = 0;

    const mockAdapter: AxiosAdapter = async (config) => {
      const url = String(config.url || '');
      if (url.includes('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 35));
        return {
          data: { accessToken: 'fresh-access-2', refreshToken: 'fresh-refresh-2' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }

      if (url.includes('/protected-coalesce-check')) {
        protectedAttempt += 1;
        const authHeader = String(
          (config.headers as Record<string, unknown> | undefined)?.Authorization || ''
        );
        if (protectedAttempt === 1 || authHeader !== 'Bearer fresh-access-2') {
          const response401 = {
            data: { message: 'Token expired' },
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config,
          };
          throw new axios.AxiosError(
            'Request failed with status code 401',
            'ERR_BAD_REQUEST',
            config,
            undefined,
            response401
          );
        }
        return {
          data: { success: true, ok: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }

      return {
        data: { success: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    vi.resetModules();
    axios.defaults.adapter = mockAdapter;
    const { setAuthTokens } = await import('@/lib/authTokenStore');
    const { api, performSilentRefresh } = await import('@/lib/api');

    // Simulate recoverable session with stale access token
    setAuthTokens('stale-access', 'ref-token', false);

    const [refreshedToken, apiResponse] = await Promise.all([
      performSilentRefresh(),
      api.get('/protected-coalesce-check'),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(refreshedToken).toBe('fresh-access-2');
    expect(apiResponse.data).toEqual({ success: true, ok: true });
  });

  it('3c. AuthProvider startup silent refresh and concurrent 401 request share the single-flight /auth/refresh lock', async () => {
    let refreshCallCount = 0;
    let resourceAttempt = 0;

    const mockAdapter: AxiosAdapter = async (config) => {
      const url = String(config.url || '');
      if (url.includes('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 35));
        return {
          data: { accessToken: 'fresh-access-3', refreshToken: 'fresh-refresh-3' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url.includes('/auth/me')) {
        return {
          data: {
            success: true,
            user: {
              _id: 'u-1',
              name: 'Resident One',
              email: 'res1@hosteliq.in',
              role: 'student',
            },
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url.includes('/concurrent-widget')) {
        resourceAttempt += 1;
        const authHeader = String(
          (config.headers as Record<string, unknown> | undefined)?.Authorization || ''
        );
        if (resourceAttempt === 1 || authHeader !== 'Bearer fresh-access-3') {
          const response401 = {
            data: { message: 'Unauthorized' },
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config,
          };
          throw new axios.AxiosError(
            'Request failed with status code 401',
            'ERR_BAD_REQUEST',
            config,
            undefined,
            response401
          );
        }
        return {
          data: { success: true, items: ['ok'] },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }

      return {
        data: { success: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    vi.resetModules();
    axios.defaults.adapter = mockAdapter;
    localStorage.setItem('hosteliq_session_active', '1');

    const { AuthProvider } = await import('@/contexts/AuthProvider');
    const { api } = await import('@/lib/api');

    render(
      <AuthProvider>
        <div>App Ready</div>
      </AuthProvider>
    );

    const widgetRes = await api.get('/concurrent-widget');
    await waitFor(() => {
      expect(refreshCallCount).toBeGreaterThanOrEqual(1);
    });

    expect(refreshCallCount).toBe(1);
    expect(widgetRes.data).toEqual({ success: true, items: ['ok'] });
  });

  it('5. VerifyReceiptPage extracts :receiptNo path param and calls api.get("/receipts/verify/RCPT-2026-009")', async () => {
    const getSpy = vi.spyOn(sharedApi, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          valid: true,
          receiptNo: 'RCPT-2026-009',
          status: 'paid',
          hostelBranch: 'Alpha Residency',
          organizationName: 'Apex Hostels',
          maskedStudentName: 'A*** S***',
          billingMonth: 'December 2026',
          paidAmount: 5000,
          paymentDate: '2026-12-01',
          paymentMethod: 'upi',
          verifiedAt: '2026-12-22T12:00:00Z',
        },
      },
    } as never);

    render(
      <MemoryRouter initialEntries={['/receipts/verify/RCPT-2026-009']}>
        <Routes>
          <Route path="/receipts/verify/:receiptNo" element={<VerifyReceiptPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/receipts/verify/RCPT-2026-009');
    });

    expect(await screen.findByText(/Official Receipt Verified/i)).toBeInTheDocument();
    expect(screen.queryByText(/No receipt number provided/i)).not.toBeInTheDocument();
  });

  it('9. FeeManagement displays authoritative server summary KPI totals rather than recomputing from paginated row slice', async () => {
    vi.spyOn(settingsService, 'getHostelSettings').mockResolvedValue({
      success: true,
      data: {
        lateFeePerDay: 20,
        gracePeriodDays: 5,
      },
    });

    vi.spyOn(feeService, 'getFeeDashboard').mockResolvedValue({
      success: true,
      data: {
        students: [
          {
            id: 'stu-page-1',
            user_id: 'user-page-1',
            name: 'Aarav Mehta',
            username: 'aarav1',
            room_no: '101',
            fees: 5000,
            security_deposit: 0,
            start_date: '2026-01-01',
            valid_date: '2026-12-31',
          },
        ],
        fees: [],
        payments: [],
        deposits: [],
        total: 100,
        totalPages: 2,
        page: 1,
        summary: {
          totalStudents: 100,
          totalPending: 125000,
          totalCollected: 375000,
          totalExpected: 500000,
          collectionRate: 75,
        },
      } as never,
    });

    render(
      <AuthContext.Provider value={createAuthValue()}>
        <HostelContext.Provider value={createHostelValue()}>
          <MemoryRouter>
            <FeeManagement />
          </MemoryRouter>
        </HostelContext.Provider>
      </AuthContext.Provider>
    );

    const feesCollectedLabel = await screen.findByText('Fees Collected');
    const feesCollectedCard = feesCollectedLabel.closest('div')?.parentElement;
    expect(feesCollectedCard?.textContent).toContain('3,75,000');

    const pendingAmountLabel = screen.getByText('Pending Amount');
    const pendingAmountCard = pendingAmountLabel.closest('div')?.parentElement;
    expect(pendingAmountCard?.textContent).toContain('1,25,000');
    expect(pendingAmountCard?.textContent).not.toContain('₹5,000');

    const collectionRateLabel = screen.getByText('Collection Rate');
    const collectionRateCard = collectionRateLabel.closest('div')?.parentElement;
    expect(collectionRateCard?.textContent).toContain('75%');
  });
});
