import axios from 'axios';
import type { Socket } from 'socket.io-client';
import { notifyApiError } from '@/utils/errorHandling';
import {
  resolveApiBaseUrl,
  resolvePublicSiteUrl,
  resolveSocketBaseUrl,
} from '@/config/env';
import {
  getAccessToken,
  getFallbackRefreshToken,
  hasRecoverableSession,
  setAuthTokens,
  clearAuthTokens,
} from './authTokenStore';

export const API_URL = resolveApiBaseUrl();
export const SOCKET_URL = resolveSocketBaseUrl(API_URL);
export const SITE_URL = resolvePublicSiteUrl();

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
  timeout: 60000,
});

// Interceptor to add in-memory access token and tenant branch context
api.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (typeof window !== 'undefined') {
      const activeHostelId = localStorage.getItem('selectedHostelId') || sessionStorage.getItem('selectedHostelId');
      if (activeHostelId && config.headers) {
        config.headers['x-hostel-id'] = activeHostelId;
      }

      const activeOrgId = localStorage.getItem('selectedOrganizationId') || sessionStorage.getItem('selectedOrganizationId');
      if (activeOrgId && config.headers) {
        config.headers['x-organization-id'] = activeOrgId;
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Shared single-flight silent refresh mutex across initAuth() and 401 interceptors
let refreshPromise: Promise<string> | null = null;

export async function performSilentRefresh(): Promise<string> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const fallbackRefreshToken = getFallbackRefreshToken();
      const response = await axios.post(
        `${API_URL}/auth/refresh`,
        fallbackRefreshToken ? { refreshToken: fallbackRefreshToken } : {},
        {
          withCredentials: true,
          timeout: 20000,
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
          },
        }
      );
      const { accessToken, refreshToken: newRefreshToken } = response.data;
      setAuthTokens(accessToken, newRefreshToken);
      api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
      return accessToken;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Handle expired 15m access token (skip refresh loop on /auth/refresh and /auth/login)
    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !String(originalRequest.url || '').includes('/auth/refresh') &&
      !String(originalRequest.url || '').includes('/auth/login')
    ) {
      if (!hasRecoverableSession()) {
        window.dispatchEvent(new Event('auth:unauthorized'));
        return Promise.reject(error);
      }

      originalRequest._retry = true;

      try {
        const currentToken = getAccessToken();
        const sentAuth = String(
          originalRequest.headers?.Authorization || originalRequest.headers?.authorization || ''
        );
        const sentToken = sentAuth.startsWith('Bearer ') ? sentAuth.slice(7) : '';

        const accessToken =
          currentToken && currentToken !== sentToken && !refreshPromise
            ? currentToken
            : await performSilentRefresh();

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        }
        return api(originalRequest);
      } catch (refreshError) {
        clearAuthTokens();
        window.dispatchEvent(new Event('auth:unauthorized'));
        return Promise.reject(refreshError);
      }
    }

    // Intercept Policy Acceptance Gate enforcement via SPA event (never full page reload that wipes in-memory JWT)
    if (error.response?.status === 403 && error.response?.data?.code === 'POLICY_ACCEPTANCE_REQUIRED') {
      if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
        window.dispatchEvent(
          new CustomEvent('auth:policy_acceptance_required', { detail: error.response.data })
        );
        return Promise.reject(error);
      }
    }

    // Deduplicate and notify for systemic network or server-side failure modes (skip auth routes as login components handle their own toasts)
    const status = error.response?.status;
    const isSystemic = status === 429 || (status && status >= 500) || error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED';
    const isAuthRequest = originalRequest?.url?.includes('/auth/');
    if (isSystemic && !isAuthRequest) {
      notifyApiError(error);
    }

    return Promise.reject(error);
  }
);

// Socket.io helper loaded dynamically on demand so landing routes do not preload vendor-socket
let socket: Socket | null = null;
let socketInitPromise: Promise<Socket> | null = null;
let socketGeneration = 0;
let visibilityListenerAttached = false;

const handleVisibilityChange = () => {
  const currentToken = getAccessToken();
  if (typeof document !== 'undefined' && !document.hidden && socket && !socket.connected && currentToken) {
    socket.connect();
  }
};

export const getSocket = async (): Promise<Socket> => {
  if (socket) {
    return socket;
  }

  if (socketInitPromise) {
    return socketInitPromise;
  }

  const gen = socketGeneration;
  socketInitPromise = import('socket.io-client')
    .then(({ io }) => {
      const instance = io(SOCKET_URL, {
        auth: (cb) => cb({ token: getAccessToken() }),
        transports: ['websocket', 'polling'],
        autoConnect: false,
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 15000,
      });

      // Only cache the instance if disconnectSocket() wasn't called while loading
      if (gen === socketGeneration) {
        socket = instance;
        if (!visibilityListenerAttached && typeof document !== 'undefined') {
          visibilityListenerAttached = true;
          document.addEventListener('visibilitychange', handleVisibilityChange);
        }
      }
      return instance;
    })
    .finally(() => {
      if (gen === socketGeneration) {
        socketInitPromise = null;
      }
    });

  return socketInitPromise;
};

export const disconnectSocket = () => {
  socketGeneration += 1;
  socketInitPromise = null;
  if (visibilityListenerAttached && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    visibilityListenerAttached = false;
  }
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
};
