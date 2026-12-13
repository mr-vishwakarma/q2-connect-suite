import axios from 'axios';
import { io, Socket } from 'socket.io-client';
import { notifyApiError } from '@/utils/errorHandling';
import {
  resolveApiBaseUrl,
  resolvePublicSiteUrl,
  resolveSocketBaseUrl,
} from '@/config/env';

export const API_URL = resolveApiBaseUrl();
export const SOCKET_URL = resolveSocketBaseUrl(API_URL);
export const SITE_URL = resolvePublicSiteUrl();

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000,
});

// Interceptor to add auth token and tenant branch context
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const activeHostelId = sessionStorage.getItem('selectedHostelId') || localStorage.getItem('selectedHostelId');
    if (activeHostelId && config.headers) {
      config.headers['x-hostel-id'] = activeHostelId;
    }

    const activeOrgId = sessionStorage.getItem('selectedOrganizationId') || localStorage.getItem('selectedOrganizationId');
    if (activeOrgId && config.headers) {
      config.headers['x-organization-id'] = activeOrgId;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor to handle expired tokens and refresh
interface QueuedRequest {
  resolve: (token: string | null) => void;
  reject: (error: unknown) => void;
}

let isRefreshing = false;
let failedRequestsQueue: QueuedRequest[] = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedRequestsQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedRequestsQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Check if error is 401 (Unauthorized) and not already retried
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedRequestsQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) {
        isRefreshing = false;
        // Redirect to login or dispatch signout event
        window.dispatchEvent(new Event('auth:unauthorized'));
        return Promise.reject(error);
      }

      try {
        const response = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
        const { accessToken, refreshToken: newRefreshToken } = response.data;

        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', newRefreshToken);

        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;

        processQueue(null, accessToken);
        isRefreshing = false;

        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        isRefreshing = false;
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        window.dispatchEvent(new Event('auth:unauthorized'));
        return Promise.reject(refreshError);
      }
    }

    // Intercept Policy Acceptance Gate enforcement
    if (error.response?.status === 403 && error.response?.data?.code === 'POLICY_ACCEPTANCE_REQUIRED') {
      if (typeof window !== 'undefined' && !window.location.pathname.includes('/accept-policies') && !window.location.pathname.includes('/login')) {
        window.location.href = '/student/accept-policies';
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

// Socket.io helper with reconnection, tab visibility, and memory cleanup
let socket: Socket | null = null;
let visibilityListenerAttached = false;

export const getSocket = (): Socket => {
  const token = localStorage.getItem('accessToken');

  if (socket) {
    const authPayload = socket.auth as { token?: string } | undefined;
    if (token && authPayload?.token !== token) {
      socket.auth = { token };
    }
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 15000,
  });

  // Single tab visibility listener to manage socket reconnection without duplicate listeners
  if (!visibilityListenerAttached && typeof document !== 'undefined') {
    visibilityListenerAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && socket && !socket.connected && localStorage.getItem('accessToken')) {
        socket.auth = { token: localStorage.getItem('accessToken') };
        socket.connect();
      }
    });
  }

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
};
