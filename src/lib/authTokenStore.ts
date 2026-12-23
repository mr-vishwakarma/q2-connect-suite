/**
 * Frontend Access-Token Memory Store & Cross-Site Refresh Coordinator
 *
 * - Keeps short-lived (15m) accessToken strictly in JS module memory (not localStorage).
 * - Keeps cross-origin refresh fallback strictly in sessionStorage (never localStorage).
 * - Relies on backend HttpOnly `hosteliq_rt` cookie via `withCredentials: true` for refresh/logout.
 * - Coordinates multi-tab logout/login sync via BroadcastChannel / storage events.
 */

const SESSION_MARKER_KEY = 'hosteliq_session_active';
const LEGACY_ACCESS_KEY = 'accessToken';
const FALLBACK_REFRESH_KEY = 'refreshToken';

let inMemoryAccessToken: string | null = null;
let broadcastChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    try {
      broadcastChannel = new BroadcastChannel('hosteliq_auth_sync');
    } catch {
      return null;
    }
  }
  return broadcastChannel;
}

export function getAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  // Clean transition: if a legacy localStorage accessToken exists before rotation, migrate to memory once
  if (typeof window !== 'undefined') {
    try {
      const legacy = localStorage.getItem(LEGACY_ACCESS_KEY);
      if (legacy) {
        inMemoryAccessToken = legacy;
        localStorage.removeItem(LEGACY_ACCESS_KEY);
        return inMemoryAccessToken;
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function getFallbackRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const sessionVal = sessionStorage.getItem(FALLBACK_REFRESH_KEY);
    if (sessionVal) return sessionVal;
    const legacyVal = localStorage.getItem(FALLBACK_REFRESH_KEY);
    if (legacyVal) {
      sessionStorage.setItem(FALLBACK_REFRESH_KEY, legacyVal);
      localStorage.removeItem(FALLBACK_REFRESH_KEY);
      return legacyVal;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function hasRecoverableSession(): boolean {
  if (inMemoryAccessToken) return true;
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      localStorage.getItem(SESSION_MARKER_KEY) ||
      sessionStorage.getItem(FALLBACK_REFRESH_KEY) ||
      localStorage.getItem(FALLBACK_REFRESH_KEY) ||
      localStorage.getItem(LEGACY_ACCESS_KEY)
    );
  } catch {
    return false;
  }
}

export function setAuthTokens(accessToken: string, refreshToken?: string | null, broadcast = true): void {
  inMemoryAccessToken = accessToken || null;
  if (typeof window !== 'undefined') {
    try {
      // Ensure access token and refresh token are never retained in localStorage
      localStorage.removeItem(LEGACY_ACCESS_KEY);
      localStorage.removeItem(FALLBACK_REFRESH_KEY);
      if (accessToken) {
        localStorage.setItem(SESSION_MARKER_KEY, '1');
      }
      if (refreshToken) {
        sessionStorage.setItem(FALLBACK_REFRESH_KEY, refreshToken);
      } else if (refreshToken === null) {
        sessionStorage.removeItem(FALLBACK_REFRESH_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  if (broadcast) {
    getChannel()?.postMessage({ type: 'TOKEN_UPDATED' });
  }
}

export function clearAuthTokens(broadcast = true): void {
  inMemoryAccessToken = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(LEGACY_ACCESS_KEY);
      localStorage.removeItem(FALLBACK_REFRESH_KEY);
      localStorage.removeItem(SESSION_MARKER_KEY);
      sessionStorage.removeItem(FALLBACK_REFRESH_KEY);
    } catch {
      // ignore storage errors
    }
  }
  if (broadcast) {
    getChannel()?.postMessage({ type: 'SIGNED_OUT' });
  }
}

export function subscribeAuthSync(onRemoteSignOut: () => void, onRemoteTokenUpdate?: () => void): () => void {
  const ch = getChannel();
  const handleChannelMsg = (evt: MessageEvent) => {
    if (evt.data?.type === 'SIGNED_OUT') {
      inMemoryAccessToken = null;
      onRemoteSignOut();
    } else if (evt.data?.type === 'TOKEN_UPDATED' && onRemoteTokenUpdate) {
      onRemoteTokenUpdate();
    }
  };
  ch?.addEventListener('message', handleChannelMsg);

  const handleStorage = (evt: StorageEvent) => {
    if (evt.key === SESSION_MARKER_KEY && evt.newValue === null) {
      inMemoryAccessToken = null;
      onRemoteSignOut();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    ch?.removeEventListener('message', handleChannelMsg);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}
