/**
 * Frontend Access-Token Memory Store & Cross-Site Refresh Coordinator
 *
 * - Keeps short-lived (15m) accessToken strictly in JS module memory (not localStorage).
 * - Relies on backend HttpOnly `hosteliq_rt` cookie via `withCredentials: true` for refresh/logout,
 *   with a controlled session fallback while frontend (hosteliq.in) and backend (onrender.com)
 *   operate across different sites (e.g., mobile Safari ITP before api.hosteliq.in cutover).
 * - Coordinates multi-tab logout via BroadcastChannel / storage events.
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
    const legacy = localStorage.getItem(LEGACY_ACCESS_KEY);
    if (legacy) {
      inMemoryAccessToken = legacy;
      localStorage.removeItem(LEGACY_ACCESS_KEY);
      return inMemoryAccessToken;
    }
  }
  return null;
}

export function getFallbackRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(FALLBACK_REFRESH_KEY) || null;
}

export function hasRecoverableSession(): boolean {
  if (inMemoryAccessToken) return true;
  if (typeof window === 'undefined') return false;
  return Boolean(
    localStorage.getItem(SESSION_MARKER_KEY) ||
    localStorage.getItem(FALLBACK_REFRESH_KEY) ||
    localStorage.getItem(LEGACY_ACCESS_KEY)
  );
}

export function setAuthTokens(accessToken: string, refreshToken?: string | null, broadcast = true): void {
  inMemoryAccessToken = accessToken || null;
  if (typeof window !== 'undefined') {
    // Ensure access token is not retained in localStorage
    localStorage.removeItem(LEGACY_ACCESS_KEY);
    if (accessToken) {
      localStorage.setItem(SESSION_MARKER_KEY, '1');
    }
    if (refreshToken) {
      localStorage.setItem(FALLBACK_REFRESH_KEY, refreshToken);
    }
  }
  if (broadcast) {
    getChannel()?.postMessage({ type: 'TOKEN_UPDATED' });
  }
}

export function clearAuthTokens(broadcast = true): void {
  inMemoryAccessToken = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(LEGACY_ACCESS_KEY);
    localStorage.removeItem(FALLBACK_REFRESH_KEY);
    localStorage.removeItem(SESSION_MARKER_KEY);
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
