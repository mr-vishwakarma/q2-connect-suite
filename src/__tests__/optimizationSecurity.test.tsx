import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadConfigFromFile } from 'vite';

import {
  setAuthTokens,
  getAccessToken,
  clearAuthTokens,
} from '@/lib/authTokenStore';
import { AuthContext, AuthContextType } from '@/contexts/authContextInstance';
import { HostelContext, HostelContextType } from '@/contexts/hostelContextInstance';
import { ProtectedSuperAdminRoute } from '@/components/auth/ProtectedSuperAdminRoute';
import { ImpersonationBanner } from '@/components/admin/ImpersonationBanner';
import ImpersonationCenter from '@/pages/super-admin/ImpersonationCenter';
import AllStudents from '@/pages/admin/AllStudents';
import AttendanceManagement from '@/pages/admin/AttendanceManagement';
import StudentDashboard from '@/pages/student/StudentDashboard';
import RegisterStudent from '@/pages/admin/RegisterStudent';
import { api } from '@/lib/api';
import { superAdminService } from '@/services/api/superAdmin.service';
import { studentService } from '@/services/api/student.service';
import { dashboardService } from '@/services/api/dashboard.service';
import { registrationFormService } from '@/services/api/registrationForm.service';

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
      id: 'user-1',
      name: 'Test User',
      email: 'test@hosteliq.in',
      username: 'testuser',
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
      id: 'user-1',
      user_id: 'user-1',
      name: 'Test User',
      email: 'test@hosteliq.in',
      username: 'testuser',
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
    {
      _id: 'hostel-2',
      code: 'BETA',
      name: 'Beta Residency',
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

function createTestJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.test-sig`;
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

describe('Frontend Optimization & Security TDD Suite', () => {
  beforeAll(() => {
    if (!HTMLElement.prototype.hasPointerCapture) {
      HTMLElement.prototype.hasPointerCapture = () => false;
    }
    if (!HTMLElement.prototype.releasePointerCapture) {
      HTMLElement.prototype.releasePointerCapture = () => {};
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
  });

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAuthTokens(false);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAuthTokens(false);
    localStorage.clear();
    sessionStorage.clear();
  });

  it('1. vite.config.ts envPrefix strictly equals ["VITE_"]', async () => {
    const loaded = await loadConfigFromFile(
      { command: 'build', mode: 'production' },
      path.resolve(process.cwd(), 'vite.config.ts')
    );

    expect(loaded).not.toBeNull();
    expect(loaded?.config.envPrefix).toEqual(['VITE_']);
  });

  it('2. authTokenStore.setAuthTokens("acc", "ref") does NOT write "refreshToken" into localStorage', () => {
    setAuthTokens('acc', 'ref', false);

    expect(getAccessToken()).toBe('acc');
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('accessToken')).toBeNull();

    const localValues = Array.from({ length: localStorage.length }, (_, idx) => {
      const key = localStorage.key(idx);
      return key ? localStorage.getItem(key) : null;
    });
    expect(localValues).not.toContain('ref');
    expect(localValues).not.toContain('acc');

    clearAuthTokens(false);
    expect(getAccessToken()).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('4. ProtectedSuperAdminRoute rejects student with hardcoded superadmin@q2connect.com email and redirects to /unauthorized', () => {
    const attackerAuth = createAuthValue({
      user: {
        id: 'attacker-1',
        name: 'Student Impostor',
        role: 'student',
        email: 'superadmin@q2connect.com',
        isSuperAdmin: false,
      },
      isAdmin: false,
      isSuperAdmin: false,
    });

    render(
      <AuthContext.Provider value={attackerAuth}>
        <MemoryRouter initialEntries={['/super-admin/dashboard']}>
          <Routes>
            <Route
              path="/super-admin/dashboard"
              element={
                <ProtectedSuperAdminRoute>
                  <div>Secret Super Admin Control Center</div>
                </ProtectedSuperAdminRoute>
              }
            />
            <Route path="/unauthorized" element={<div>Unauthorized Access Denied</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(screen.queryByText('Secret Super Admin Control Center')).not.toBeInTheDocument();
    expect(screen.getByText('Unauthorized Access Denied')).toBeInTheDocument();
  });

  it('4b. ProtectedSuperAdminRoute allows legitimate super_admin user', () => {
    const superAdminAuth = createAuthValue({
      user: {
        id: 'sa-1',
        name: 'Platform Super Admin',
        role: 'super_admin',
        email: 'admin@hosteliq.in',
        isSuperAdmin: true,
      },
      isAdmin: true,
      isSuperAdmin: true,
    });

    render(
      <AuthContext.Provider value={superAdminAuth}>
        <MemoryRouter initialEntries={['/super-admin/dashboard']}>
          <Routes>
            <Route
              path="/super-admin/dashboard"
              element={
                <ProtectedSuperAdminRoute>
                  <div>Secret Super Admin Control Center</div>
                </ProtectedSuperAdminRoute>
              }
            />
            <Route path="/unauthorized" element={<div>Unauthorized Access Denied</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(screen.getByText('Secret Super Admin Control Center')).toBeInTheDocument();
  });

  it('6a. ImpersonationBanner detects impersonation solely from authTokenStore getAccessToken() without localStorage.getItem("token")', async () => {
    const impJwt = createTestJwt({
      id: 'target-user-1',
      isImpersonating: true,
      organizationName: 'Apex Hostels',
    });

    setAuthTokens(impJwt, null, false);
    expect(localStorage.getItem('token')).toBeNull();

    render(
      <MemoryRouter>
        <ImpersonationBanner />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Super Admin Impersonation Session active/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Apex Hostels')).toBeInTheDocument();
  });

  it('6b. ImpersonationCenter stores impersonation token via authTokenStore and ImpersonationBanner exit restores original super-admin token', async () => {
    const originalSuperJwt = createTestJwt({
      id: 'sa-1',
      role: 'super_admin',
      isSuperAdmin: true,
      isImpersonating: false,
    });
    const impJwt = createTestJwt({
      id: 'target-admin-1',
      isImpersonating: true,
      organizationName: 'Apex Hostels',
      impersonatorId: 'sa-1',
    });

    setAuthTokens(originalSuperJwt, 'super-ref', false);

    vi.spyOn(superAdminService, 'getOrganizations').mockResolvedValue({
      success: true,
      data: [{ _id: 'org-1', name: 'Apex Hostels', status: 'ACTIVE' } as never],
    });
    vi.spyOn(superAdminService, 'getUsers').mockResolvedValue({
      success: true,
      data: {
        users: [
          {
            _id: 'target-admin-1',
            name: 'Tenant Admin',
            email: 'admin@apex.in',
            role: 'ADMIN',
            organization: { _id: 'org-1', name: 'Apex Hostels' },
          } as never,
        ],
        pagination: { total: 1, page: 1, limit: 50, totalPages: 1 },
      },
    });
    vi.spyOn(superAdminService, 'startImpersonation').mockResolvedValue({
      success: true,
      data: {
        token: impJwt,
        organization: { _id: 'org-1', name: 'Apex Hostels' } as never,
        user: { _id: 'target-admin-1', name: 'Tenant Admin' },
      },
    });
    vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
      if (url.includes('/impersonation/exit')) {
        return { data: { success: true, accessToken: originalSuperJwt } } as never;
      }
      return { data: { success: true } } as never;
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/super-admin/impersonation']}>
        <Routes>
          <Route path="/super-admin/impersonation" element={<ImpersonationCenter />} />
          <Route path="/admin/dashboard" element={<div>Tenant Admin Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    const orgSelect = await screen.findByDisplayValue('-- Choose Tenant --');
    fireEvent.change(orgSelect, { target: { value: 'org-1' } });

    await waitFor(() => {
      expect(screen.getByDisplayValue(/Tenant Admin/)).toBeInTheDocument();
    });

    const reasonInput = screen.getByPlaceholderText(/Ticket #1042/i);
    fireEvent.change(reasonInput, { target: { value: 'Debugging tenant ledger issue' } });

    fireEvent.click(screen.getByRole('button', { name: /Enter Tenant Session/i }));

    expect(await screen.findByText('Tenant Admin Dashboard')).toBeInTheDocument();
    expect(getAccessToken()).toBe(impJwt);
    expect(localStorage.getItem('token')).toBeNull();

    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <ImpersonationBanner />
        <Routes>
          <Route path="/admin/dashboard" element={<div>Tenant Admin Dashboard</div>} />
          <Route path="/super-admin/dashboard" element={<div>Super Admin Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    const exitBtn = await screen.findByRole('button', { name: /Exit Impersonation/i });
    fireEvent.click(exitBtn);

    await waitFor(() => {
      expect(getAccessToken()).toBe(originalSuperJwt);
    });
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('7a. AllStudents pending quick filters have zero hardcoded "Q2" / "Q2.0" / "Q2.1" branch filter pills or source strings', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [], totalPages: 1 },
    } as never);

    const authValue = createAuthValue();
    const hostelValue = createHostelValue();
    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={authValue}>
          <HostelContext.Provider value={hostelValue}>
            <MemoryRouter>
              <AllStudents />
            </MemoryRouter>
          </HostelContext.Provider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    const pendingTab = await screen.findByRole('button', { name: /Pending Approvals/i });
    fireEvent.click(pendingTab);

    await screen.findByText(/All Branches/i);

    expect(screen.queryByRole('button', { name: 'Q2' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Q2.0' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Q2.1' })).not.toBeInTheDocument();

    const allStudentsSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/admin/AllStudents.tsx'),
      'utf8'
    );
    expect(allStudentsSource).not.toMatch(/['"]Q2(?:\.0|\.1)?['"]/);
  });

  it('7b. AttendanceManagement has zero hardcoded "Q2" fallback branch strings in rendered UI, payload, or source', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [], totalPages: 1 },
    } as never);
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: true, data: {} },
    } as never);
    vi.spyOn(studentService, 'getStudents').mockResolvedValue({
      success: true,
      data: [
        {
          _id: 'stu-1',
          userId: 'u-stu-1',
          name: 'Riya Patel',
          username: 'riya1',
          roomNo: '101',
          phone: '9876543210',
        },
      ],
    });

    const authValue = createAuthValue();
    const allHostelValue = createHostelValue({
      selectedHostel: 'All',
      selectedHostelId: null,
      currentBranch: null,
    });
    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={authValue}>
          <HostelContext.Provider value={allHostelValue}>
            <MemoryRouter>
              <AttendanceManagement />
            </MemoryRouter>
          </HostelContext.Provider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    await screen.findByText('Riya Patel');
    expect(screen.queryByText('Q2')).not.toBeInTheDocument();

    const presentBtn = screen.getByRole('button', { name: /^Present$/i });
    fireEvent.click(presentBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalled();
    });
    const attendancePayload = vi.mocked(api.post).mock.calls[0]?.[1] as { hostel?: string } | undefined;
    expect(attendancePayload?.hostel).not.toBe('Q2');

    const attendanceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/admin/AttendanceManagement.tsx'),
      'utf8'
    );
    expect(attendanceSource).not.toMatch(/['"]Q2(?:\.0|\.1)?['"]/);
  });

  it('8a. StudentDashboard does not pass unescaped studentData.name into document.write HTML template literals', async () => {
    const xssName = 'Alice</title><script>window.__xss=1</script><img src=x onerror="alert(1)">';
    const studentAuth = createAuthValue({
      user: {
        id: 'stu-user-1',
        name: xssName,
        email: 'alice@hosteliq.in',
        username: 'alice1',
        role: 'student',
        isAdmin: false,
        isSuperAdmin: false,
        organizationId: 'org-1',
      },
      isAdmin: false,
      profile: {
        id: 'stu-1',
        user_id: 'stu-user-1',
        name: xssName,
        email: 'alice@hosteliq.in',
        username: 'alice1',
        room_no: '101',
        fees: 5000,
        hostel: 'ALPHA',
        organizationId: 'org-1',
      },
    });

    vi.spyOn(dashboardService, 'getStudentDashboard').mockResolvedValue({
      success: true,
      data: {
        student: {
          name: xssName,
          username: 'alice1',
          email: 'alice@hosteliq.in',
          room_no: '101',
          fees: 5000,
          start_date: '2026-01-01',
          valid_date: '2027-01-01',
          hostel: 'ALPHA',
          student_code: 'ALPS2026001',
        },
        stats: {
          leaveRequests: 0,
          complaints: 0,
          suggestions: 0,
          approvedRequests: 0,
        },
      },
    });
    vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } } as never);

    const mockDoc = document.implementation.createHTMLDocument('');
    const writeSpy = vi.spyOn(mockDoc, 'write');
    vi.spyOn(window, 'open').mockReturnValue({
      document: mockDoc,
      focus: vi.fn(),
      print: vi.fn(),
      close: vi.fn(),
    } as unknown as Window);

    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={studentAuth}>
          <MemoryRouter>
            <StudentDashboard />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    const printBtn = await screen.findByRole('button', { name: /Print ID Card/i });
    fireEvent.click(printBtn);

    const writtenHtml = writeSpy.mock.calls.map((c) => String(c[0] ?? '')).join('\n');
    expect(writtenHtml).not.toContain('</title><script>window.__xss=1</script>');
    expect(writtenHtml).not.toContain('<img src=x onerror=');
    expect(mockDoc.querySelectorAll('img[onerror]')).toHaveLength(0);
    const hasInjectedScript = Array.from(mockDoc.querySelectorAll('script')).some((el) =>
      (el.textContent || '').includes('window.__xss')
    );
    expect(hasInjectedScript).toBe(false);
  });

  it('8b. RegisterStudent does not pass unescaped formData.name into document.write HTML template literals', async () => {
    const xssName = 'Bob</title><script>window.__xss=2</script><img src=x onerror="alert(2)">';
    const adminAuth = createAuthValue();
    const hostelValue = createHostelValue();

    vi.spyOn(registrationFormService, 'getEffectiveForm').mockResolvedValue({
      source: 'DEFAULT',
      form: null,
    } as never);
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/rooms') {
        return {
          data: {
            success: true,
            data: [
              {
                _id: 'room-101',
                roomNumber: '101',
                capacity: 2,
                occupiedCount: 0,
                status: 'available',
              },
            ],
          },
        } as never;
      }
      if (url.startsWith('/settings/')) {
        return { data: { success: true, data: { securityDeposit: 5000 } } } as never;
      }
      return { data: { success: true, data: [] } } as never;
    });

    const mockDoc = document.implementation.createHTMLDocument('');
    const writeSpy = vi.spyOn(mockDoc, 'write');
    vi.spyOn(window, 'open').mockReturnValue({
      document: mockDoc,
      focus: vi.fn(),
      print: vi.fn(),
      close: vi.fn(),
    } as unknown as Window);

    render(
      <AuthContext.Provider value={adminAuth}>
        <HostelContext.Provider value={hostelValue}>
          <MemoryRouter>
            <RegisterStudent />
          </MemoryRouter>
        </HostelContext.Provider>
      </AuthContext.Provider>
    );

    const nameInput = await screen.findByPlaceholderText('Enter full name');
    fireEvent.change(nameInput, { target: { value: xssName } });
    fireEvent.change(screen.getByPlaceholderText('student@example.com'), { target: { value: 'bob@hosteliq.in' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. karan123'), { target: { value: 'bob123' } });
    fireEvent.change(screen.getByPlaceholderText('Enter or generate'), { target: { value: 'Secret@123' } });
    fireEvent.change(screen.getByLabelText(/Student Phone Number/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/Primary Guardian Mobile/i), { target: { value: '9876543211' } });
    fireEvent.change(screen.getByLabelText(/Monthly Fees/i), { target: { value: '5000' } });

    const roomSelectTrigger = screen.getByText('Select a room');
    fireEvent.click(roomSelectTrigger);
    const roomOption = await screen.findByRole('option', { name: /Room 101/ });
    fireEvent.click(roomOption);

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    const printBtn = await screen.findByRole('button', { name: /Print ID Card/i });
    fireEvent.click(printBtn);

    const writtenHtml = writeSpy.mock.calls.map((c) => String(c[0] ?? '')).join('\n');
    expect(writtenHtml).not.toContain('</title><script>window.__xss=2</script>');
    expect(writtenHtml).not.toContain('<img src=x onerror=');
    expect(mockDoc.querySelectorAll('img[onerror]')).toHaveLength(0);
    const hasInjectedScript = Array.from(mockDoc.querySelectorAll('script')).some((el) =>
      (el.textContent || '').includes('window.__xss')
    );
    expect(hasInjectedScript).toBe(false);
  });
});
