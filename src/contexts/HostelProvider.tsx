import { useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/utils/errorHandling';
import { HostelBranch, HostelContext } from './hostelContextInstance';

function getCurrentAuthScope(userId?: string, orgId?: string | null): string | null {
  if (!userId) return localStorage.getItem('current_auth_scope');
  return `${userId}:${orgId || 'none'}`;
}

function readScopedBranches(expectedScope: string | null): HostelBranch[] {
  try {
    const token = localStorage.getItem('accessToken');
    const cachedScope = localStorage.getItem('cached_hostel_scope');
    if (!token || !expectedScope || cachedScope !== expectedScope) return [];
    const cached = localStorage.getItem('cached_hostel_branches');
    return cached ? JSON.parse(cached) : [];
  } catch {
    return [];
  }
}

export function HostelProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const isStaffOrAdmin = Boolean(user && user.role !== 'student');
  const authScope = useMemo(
    () => (isStaffOrAdmin ? getCurrentAuthScope(user?.id, user?.organizationId) : null),
    [isStaffOrAdmin, user?.id, user?.organizationId]
  );

  const [branches, setBranches] = useState<HostelBranch[]>(() => {
    const initialScope = getCurrentAuthScope();
    return readScopedBranches(initialScope);
  });

  const [selectedHostelId, setSelectedHostelIdState] = useState<string | null>(() => {
    const initialScope = getCurrentAuthScope();
    const cachedScope = localStorage.getItem('cached_hostel_scope');
    if (!initialScope || cachedScope !== initialScope) return null;
    return sessionStorage.getItem('selectedHostelId') || localStorage.getItem('selectedHostelId') || null;
  });

  const [selectedHostelCode, setSelectedHostelCode] = useState<string>(() => {
    const initialScope = getCurrentAuthScope();
    const cachedScope = localStorage.getItem('cached_hostel_scope');
    if (!initialScope || cachedScope !== initialScope) return '';
    const saved = sessionStorage.getItem('selectedHostel');
    if (saved) return saved;
    const parsed = readScopedBranches(initialScope);
    const savedId = sessionStorage.getItem('selectedHostelId') || localStorage.getItem('selectedHostelId');
    const matched = parsed.find((b) => b._id === savedId) || parsed.find((b) => b.status === 'ACTIVE') || parsed[0];
    return matched?.code || '';
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return Boolean(localStorage.getItem('accessToken'));
  });
  const [error, setError] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Fetch branches dynamically from API (strictly scoped to staff/admin sessions)
  const fetchBranches = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setIsLoading(false);
      return;
    }

    // Wait for auth context if still resolving initial profile
    if (authLoading) return;

    // Students do not use branch switching or /hostels directory
    if (!user || user.role === 'student') {
      setBranches([]);
      setSelectedHostelIdState(null);
      setSelectedHostelCode('');
      setIsLoading(false);
      return;
    }

    const requestSeq = ++fetchSeqRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const currentScope = getCurrentAuthScope(user.id, user.organizationId) || '';

    try {
      setIsLoading(true);
      setError(null);
      const res = await api.get('/hostels', { signal: controller.signal });
      if (requestSeq !== fetchSeqRef.current) return;

      if (res.data?.success && Array.isArray(res.data.data)) {
        const fetchedBranches: HostelBranch[] = res.data.data;
        setBranches(fetchedBranches);

        if (currentScope) {
          localStorage.setItem('cached_hostel_scope', currentScope);
          localStorage.setItem('cached_hostel_branches', JSON.stringify(fetchedBranches));
        }

        // Reconcile selected hostel only against authorized fetched branches
        const storedId = sessionStorage.getItem('selectedHostelId') || localStorage.getItem('selectedHostelId');
        const storedCode = sessionStorage.getItem('selectedHostel');

        let matched = fetchedBranches.find((b) => b._id === storedId);
        if (!matched && user.activeHostelId) {
          matched = fetchedBranches.find((b) => b._id === user.activeHostelId);
        }
        if (!matched && storedCode) {
          matched = fetchedBranches.find(
            (b) => b.code.toUpperCase() === storedCode.toUpperCase() || b.name.toLowerCase() === storedCode.toLowerCase()
          );
        }
        if (!matched && fetchedBranches.length > 0) {
          matched = fetchedBranches.find((b) => b.status === 'ACTIVE') || fetchedBranches[0];
        }

        if (matched) {
          setSelectedHostelIdState(matched._id);
          setSelectedHostelCode(matched.code || matched.name);
          sessionStorage.setItem('selectedHostelId', matched._id);
          sessionStorage.setItem('selectedHostel', matched.code || matched.name);
          localStorage.setItem('selectedHostelId', matched._id);
        } else {
          setSelectedHostelIdState(null);
          setSelectedHostelCode('');
          sessionStorage.removeItem('selectedHostelId');
          sessionStorage.removeItem('selectedHostel');
          localStorage.removeItem('selectedHostelId');
        }
      }
    } catch (err: unknown) {
      if (controller.signal.aborted || requestSeq !== fetchSeqRef.current) return;
      const msg = getErrorMessage(err, 'Failed to fetch hostel branches');
      console.warn('Could not fetch hostel branches from backend:', msg);
      setError(msg);
    } finally {
      if (requestSeq === fetchSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [authLoading, user]);

  // Reset & re-fetch when authenticated user / org changes
  useEffect(() => {
    if (authLoading) return;

    if (!user || user.role === 'student') {
      setBranches([]);
      setSelectedHostelIdState(null);
      setSelectedHostelCode('');
      setIsLoading(false);
      return;
    }

    // Clear stale tenant state immediately if cached scope belongs to another account/org
    const cachedScope = localStorage.getItem('cached_hostel_scope');
    if (authScope && cachedScope && cachedScope !== authScope) {
      setBranches([]);
      setSelectedHostelIdState(null);
      setSelectedHostelCode('');
      sessionStorage.removeItem('selectedHostelId');
      sessionStorage.removeItem('selectedHostel');
      localStorage.removeItem('selectedHostelId');
      localStorage.removeItem('cached_hostel_branches');
      localStorage.removeItem('cached_hostel_scope');
    }

    fetchBranches();
  }, [authLoading, user, authScope, fetchBranches]);

  useEffect(() => {
    const handleAuthLogout = () => {
      abortControllerRef.current?.abort();
      fetchSeqRef.current++;
      setBranches([]);
      setSelectedHostelIdState(null);
      setSelectedHostelCode('');
      setError(null);
      setIsLoading(false);
    };

    window.addEventListener('auth:logout', handleAuthLogout);
    window.addEventListener('auth:unauthorized', handleAuthLogout);

    return () => {
      abortControllerRef.current?.abort();
      window.removeEventListener('auth:logout', handleAuthLogout);
      window.removeEventListener('auth:unauthorized', handleAuthLogout);
    };
  }, []);

  // Set by canonical branch ID
  const setSelectedHostelId = useCallback((id: string) => {
    setSelectedHostelIdState(id);
    sessionStorage.setItem('selectedHostelId', id);
    localStorage.setItem('selectedHostelId', id);

    const branch = branches.find((b) => b._id === id);
    if (branch) {
      const code = branch.code || branch.name;
      setSelectedHostelCode(code);
      sessionStorage.setItem('selectedHostel', code);
    }
    // Invalidate branch-scoped admin queries so stale previous-branch metrics never overwrite the new branch
    queryClient.invalidateQueries({ queryKey: ['adminDashboard'] });
  }, [branches]);

  // Set by code / name or ID (backward-compatible)
  const setSelectedHostel = useCallback((identifier: string) => {
    const clean = identifier.trim();
    let branch = branches.find((b) => b._id === clean);
    if (!branch) {
      branch = branches.find((b) => b.code.toUpperCase() === clean.toUpperCase());
    }
    if (!branch) {
      branch = branches.find((b) => b.name.toLowerCase() === clean.toLowerCase());
    }

    if (branch) {
      setSelectedHostelId(branch._id);
    } else {
      setSelectedHostelCode(clean);
      sessionStorage.setItem('selectedHostel', clean);
    }
  }, [branches, setSelectedHostelId]);

  const currentBranch = useMemo(() => {
    if (!selectedHostelId) {
      if (!selectedHostelCode) return null;
      return branches.find((b) => b.code.toUpperCase() === selectedHostelCode.toUpperCase()) || null;
    }
    return branches.find((b) => b._id === selectedHostelId) || null;
  }, [branches, selectedHostelId, selectedHostelCode]);

  const value = useMemo(
    () => ({
      selectedHostelId,
      selectedHostel: currentBranch?.code || selectedHostelCode || '',
      currentBranch,
      branches,
      isLoading: authLoading || isLoading,
      error,
      refetchBranches: fetchBranches,
      setSelectedHostelId,
      setSelectedHostel,
    }),
    [selectedHostelId, selectedHostelCode, currentBranch, branches, authLoading, isLoading, error, fetchBranches, setSelectedHostelId, setSelectedHostel]
  );

  return (
    <HostelContext.Provider value={value}>
      {children}
    </HostelContext.Provider>
  );
}
