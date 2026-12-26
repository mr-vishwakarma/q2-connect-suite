import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '@/pages/Login';
import { AuthContext, type AuthContextType } from '@/contexts/authContextInstance';

vi.mock('@/lib/api', () => ({
  API_URL: 'https://q2-connect-api.onrender.com/api',
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('@/lib/authTokenStore', () => ({
  setAuthTokens: vi.fn(),
  getAccessToken: vi.fn(() => null),
  clearAuthTokens: vi.fn(),
}));

const mockAuth: Partial<AuthContextType> = {
  user: null,
  isAdmin: false,
  isWarden: false,
  isSuperAdmin: false,
  loading: false,
  policyStatus: null,
  signIn: vi.fn(),
  refreshProfile: vi.fn(),
};

function renderLogin(path = '/login') {
  return render(
    <AuthContext.Provider value={mockAuth as AuthContextType}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('Login Google OAuth Redirect Flow', () => {
  const assignMock = vi.fn();
  const originalLocation = window.location;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        assign: assignMock,
        href: 'https://www.hosteliq.in/login',
        pathname: '/login',
        search: '',
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('renders a direct clickable Continue with Google button without hidden iframe overlay', () => {
    renderLogin();
    const btn = screen.getByRole('button', { name: /Continue with Google/i });
    expect(btn).toBeEnabled();
    expect(btn.closest('.opacity-0')).toBeNull();
  });

  it('navigates directly to backend /api/auth/google with selected portal and safe returnTo', () => {
    renderLogin('/login?role=admin&returnTo=/admin/dashboard');
    const btn = screen.getByRole('button', { name: /Continue with Google/i });
    fireEvent.click(btn);

    expect(assignMock).toHaveBeenCalledTimes(1);
    expect(assignMock).toHaveBeenCalledWith(
      'https://q2-connect-api.onrender.com/api/auth/google?portal=admin&returnTo=%2Fadmin%2Fdashboard'
    );
    expect(screen.getByRole('button', { name: /Redirecting to Google/i })).toBeDisabled();
  });

  it('blocks unsafe external returnTo values on Google OAuth initiation', () => {
    renderLogin('/login?role=student&returnTo=https://evil.example.com');
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/i }));

    expect(assignMock).toHaveBeenCalledWith(
      'https://q2-connect-api.onrender.com/api/auth/google?portal=student'
    );
  });
});
