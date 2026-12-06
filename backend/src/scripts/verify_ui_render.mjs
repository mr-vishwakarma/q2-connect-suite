import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react-swc';

const rootDir = path.resolve(import.meta.dirname, '../../..');

// Provide minimal browser globals for modules that touch window/localStorage on import
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}
if (typeof globalThis.sessionStorage === 'undefined') {
  const sStore = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (sStore.has(k) ? sStore.get(k) : null),
    setItem: (k, v) => sStore.set(k, String(v)),
    removeItem: (k) => sStore.delete(k),
    clear: () => sStore.clear(),
  };
}

async function runUiVerification() {
  console.log('=== HOSTELIQ UI RENDER & BRANDING VERIFICATION ===');
  const vite = await createServer({
    root: rootDir,
    configFile: false,
    plugins: [react()],
    resolve: {
      alias: { '@': path.resolve(rootDir, 'src') },
    },
    ssr: {
      external: ['react', 'react-dom', 'react-dom/server', 'react-router-dom', '@tanstack/react-query', 'lucide-react'],
    },
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });

  try {
    const { AuthContext } = await vite.ssrLoadModule('/src/contexts/authContextInstance.ts');
    const { HostelContext } = await vite.ssrLoadModule('/src/contexts/hostelContextInstance.ts');
    const FeeHistory = (await vite.ssrLoadModule('/src/pages/student/FeeHistory.tsx')).default;
    const { HostelSelector } = await vite.ssrLoadModule('/src/components/admin/HostelSelector.tsx');
    const { AdminTopBar } = await vite.ssrLoadModule('/src/components/admin/AdminTopBar.tsx');
    const { PageErrorBoundary } = await vite.ssrLoadModule('/src/components/common/PageErrorBoundary.tsx');

    // 1. Render FeeHistory with seeded React Query cache (proves FileText, Clock, all icons & render path work with 0 ReferenceErrors)
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const studentUser = {
      id: 'stu-user-1',
      name: 'Riya Sharma',
      email: 'riya@sunriseresidency.in',
      username: 'riyasharma',
      role: 'student',
      organizationId: 'org-sunrise-1',
      organizationName: 'Sunrise Group',
    };

    qc.setQueryData(['student-fee-summary', studentUser.id, studentUser.organizationId], {
      student: {
        _id: 'stu-1',
        name: 'Riya Sharma',
        username: 'riyasharma',
        roomNo: 'B-204',
        hostel: 'Sunrise Wing',
        fees: 7500,
        securityDeposit: 5000,
        studentCode: 'SR2026004',
      },
      summary: {
        totalHostelFeesBilled: 15000,
        hostelFeesPaid: 7500,
        hostelFeesOutstanding: 7500,
        securityDepositRequired: 5000,
        securityDepositPaid: 5000,
        securityDepositBalance: 0,
        inlineDepositPaid: 5000,
        overallAmountCollected: 12500,
        totalPayments: 1,
      },
      deposits: [
        {
          _id: 'dep-1',
          receiptNo: 'RCPT-DEP-8821',
          amount: 5000,
          paidAmount: 5000,
          paymentMode: 'upi',
          status: 'collected',
          collectedDate: '2026-10-01T10:00:00.000Z',
          adminName: 'Warden Meera',
        },
      ],
      settings: { lateFeePerDay: 25, gracePeriodDays: 5 },
      hasLateFeeNotice: true,
    });

    qc.setQueryData(['student-fees', studentUser.id, studentUser.organizationId, 1, 'all', ''], {
      success: true,
      count: 2,
      total: 2,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [
        {
          _id: 'fee-1',
          month: 'October 2026',
          amount: 7500,
          paidDate: '2026-10-03T10:00:00.000Z',
          paymentMode: 'upi',
          status: 'paid',
          lateFee: 0,
          discount: 0,
          paidAmount: 7500,
          dueDate: '2026-10-05T00:00:00.000Z',
          receiptNo: 'RCPT-FEE-101',
        },
        {
          _id: 'fee-2',
          month: 'November 2026',
          amount: 7500,
          paidDate: null,
          paymentMode: 'cash',
          status: 'unpaid',
          lateFee: 0,
          discount: 0,
          paidAmount: 0,
          dueDate: '2026-11-05T00:00:00.000Z',
          receiptNo: null,
        },
      ],
    });

    qc.setQueryData(['student-payments', studentUser.id, studentUser.organizationId, 1, 'all', ''], {
      success: true,
      count: 1,
      total: 1,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [
        {
          _id: 'pay-1',
          receiptNo: 'RCPT-FEE-101',
          amount: 7500,
          lateFee: 0,
          discount: 0,
          securityDeposit: 0,
          paymentMode: 'upi',
          paymentDate: '2026-10-03T10:00:00.000Z',
          month: 'October 2026',
          adminName: 'Warden Meera',
          notes: 'Paid via UPI',
        },
      ],
    });

    const authValue = {
      user: studentUser,
      loading: false,
      isAdmin: false,
      isSuperAdmin: false,
      isPrimaryAdmin: false,
      profile: {
        id: 'stu-1',
        user_id: studentUser.id,
        name: 'Riya Sharma',
        email: studentUser.email,
        username: studentUser.username,
        hostel: 'Sunrise Wing',
      },
      policyStatus: { allAccepted: true },
      features: {},
      hasFeature: () => true,
      signIn: async () => ({ error: null }),
      signInWithGoogle: async () => ({ error: null }),
      requestGoogleRegistration: async () => ({ error: null }),
      completeGoogleSetup: async () => ({ error: null }),
      signUp: async () => ({ error: null }),
      signOut: async () => {},
      refreshProfile: async () => {},
    };

    const hostelValue = {
      selectedHostelId: null,
      selectedHostel: '',
      currentBranch: null,
      branches: [],
      isLoading: false,
      error: null,
      refetchBranches: async () => {},
      setSelectedHostelId: () => {},
      setSelectedHostel: () => {},
    };

    const feeHistoryHtml = renderToString(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/student/fees'] },
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(
            AuthContext.Provider,
            { value: authValue },
            React.createElement(
              HostelContext.Provider,
              { value: hostelValue },
              React.createElement(FeeHistory)
            )
          )
        )
      )
    );

    assert.ok(feeHistoryHtml.includes('Total Invoiced Fees'), 'FeeHistory renders billing summary card (with FileText icon)');
    assert.ok(feeHistoryHtml.includes('Deposit Remaining Balance'), 'FeeHistory renders deposit balance card (with Clock icon)');
    assert.ok(feeHistoryHtml.includes('RCPT-FEE-101'), 'FeeHistory renders receipt row');
    assert.ok(feeHistoryHtml.includes('RCPT-DEP-8821'), 'FeeHistory renders security deposit receipt');
    assert.ok(!feeHistoryHtml.includes('Invalid Date'), 'FeeHistory contains zero Invalid Date strings');
    console.log('  PASS: FeeHistory rendered cleanly in React SSR without ReferenceError or missing icons.');

    // 2. Render HostelSelector during initial loading (must NOT show Q2 / Q2.0 / Q2.1)
    const loadingHostelHtml = renderToString(
      React.createElement(
        HostelContext.Provider,
        { value: { ...hostelValue, branches: [], isLoading: true } },
        React.createElement(HostelSelector, { variant: 'pills' })
      )
    );
    assert.ok(!/\bQ2(\.0|\.1)?\b/.test(loadingHostelHtml), 'HostelSelector loading skeleton contains zero Q2/Q2.0/Q2.1 text');

    const emptyHostelHtml = renderToString(
      React.createElement(
        HostelContext.Provider,
        { value: { ...hostelValue, branches: [], isLoading: false } },
        React.createElement(HostelSelector, { variant: 'pills' })
      )
    );
    assert.ok(!/\bQ2(\.0|\.1)?\b/.test(emptyHostelHtml), 'HostelSelector empty state contains zero Q2/Q2.0/Q2.1 text');
    assert.ok(emptyHostelHtml.includes('No branch assigned'), 'HostelSelector shows neutral "No branch assigned" fallback');

    const realBranchHtml = renderToString(
      React.createElement(
        HostelContext.Provider,
        {
          value: {
            ...hostelValue,
            selectedHostelId: 'b-sunrise',
            selectedHostel: 'SUNRISE',
            currentBranch: { _id: 'b-sunrise', code: 'SUNRISE', name: 'Sunrise Residency', status: 'ACTIVE' },
            branches: [{ _id: 'b-sunrise', code: 'SUNRISE', name: 'Sunrise Residency', status: 'ACTIVE' }],
            isLoading: false,
          },
        },
        React.createElement(HostelSelector, { variant: 'pills' })
      )
    );
    assert.ok(realBranchHtml.includes('Sunrise Residency'), 'HostelSelector displays authenticated branch name');
    console.log('  PASS: HostelSelector renders neutral skeleton & real org branch with zero Q2 flash.');

    // 3. Render AdminTopBar during loading and after tenant resolution
    const loadingTopBarHtml = renderToString(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(
            AuthContext.Provider,
            { value: { ...authValue, user: { ...studentUser, role: 'admin', isAdmin: true }, isAdmin: true } },
            React.createElement(
              HostelContext.Provider,
              { value: { ...hostelValue, isLoading: true } },
              React.createElement(AdminTopBar, { title: '', isTitleLoading: true })
            )
          )
        )
      )
    );
    assert.ok(!/\bQ2(\.0|\.1)?\b/.test(loadingTopBarHtml), 'AdminTopBar loading state contains zero Q2 branding');
    console.log('  PASS: AdminTopBar loading skeleton suppresses premature tenant title.');

    // 4. Verify PageErrorBoundary fallback derivation & isolated recovery UI
    const derived = PageErrorBoundary.getDerivedStateFromError(new Error('Boom internal secret'));
    assert.equal(derived.hasError, true);
    assert.equal(derived.error.message, 'Boom internal secret');
    console.log('  PASS: PageErrorBoundary catches isolated route errors cleanly.');

    // 5. Static source hygiene checks
    const appSrc = fs.readFileSync(path.resolve(rootDir, 'src/App.tsx'), 'utf8');
    const authSrc = fs.readFileSync(path.resolve(rootDir, 'src/contexts/AuthProvider.tsx'), 'utf8');
    const feeSrc = fs.readFileSync(path.resolve(rootDir, 'src/pages/student/FeeHistory.tsx'), 'utf8');
    assert.ok(!appSrc.includes("'Q2' Hostel") && !appSrc.includes("|| 'Q2'"), 'App.tsx contains no Q2 Hostel fallback');
    assert.ok(authSrc.includes('queryClient.clear()'), 'AuthProvider clears React Query cache on signOut/tenant reset');
    assert.ok(feeSrc.includes("import('@/lib/receiptPdf')"), 'FeeHistory lazy-imports receiptPdf on demand');
    assert.ok(/\bFileText\b/.test(feeSrc) && /\bClock\b/.test(feeSrc), 'FeeHistory explicitly imports FileText and Clock');
    console.log('  PASS: Static security, cache isolation & bundle splitting invariants verified.');

    console.log('\n=== ALL UI VERIFICATION ASSERTIONS PASSED ===');
  } finally {
    await vite.close();
  }
  process.exit(0);
}

runUiVerification().catch((err) => {
  console.error('UI verification failed:', err);
  process.exit(1);
});
