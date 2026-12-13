/**
 * Centralized Frontend Public Runtime Configuration
 * Contains ONLY public endpoints and public client identifiers.
 * Never store private secrets or API keys in VITE_ variables.
 */

export const CANONICAL_SITE_URL = 'https://www.hosteliq.in';
export const CANONICAL_BACKEND_URL = 'https://q2-connect-api.onrender.com';
export const OFFICIAL_SUPPORT_EMAIL = 'hosteliq6@gmail.com';

export function resolveApiBaseUrl(): string {
  const envUrl = (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.API_URL ||
    ''
  ).trim();

  if (envUrl) {
    const cleanUrl = envUrl.replace(/\/+$/, '');
    return cleanUrl.endsWith('/api') ? cleanUrl : `${cleanUrl}/api`;
  }

  if (import.meta.env.PROD) {
    return `${CANONICAL_BACKEND_URL}/api`;
  }

  return 'http://localhost:5000/api';
}

export function resolveSocketBaseUrl(resolvedApiUrl: string): string {
  const envSocketUrl = (
    import.meta.env.VITE_SOCKET_URL ||
    import.meta.env.SOCKET_URL ||
    ''
  ).trim();

  if (envSocketUrl) {
    return envSocketUrl.replace(/\/+$/, '');
  }

  if (resolvedApiUrl) {
    return resolvedApiUrl.replace(/\/api\/?$/, '');
  }

  if (import.meta.env.PROD) {
    return CANONICAL_BACKEND_URL;
  }

  return 'http://localhost:5000';
}

export function resolvePublicSiteUrl(): string {
  const envSite = (
    import.meta.env.VITE_SITE_URL ||
    import.meta.env.SITE_URL ||
    ''
  ).trim();

  if (envSite) {
    return envSite.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return CANONICAL_SITE_URL;
}

export const PUBLIC_GOOGLE_CLIENT_ID = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  import.meta.env.GOOGLE_CLIENT_ID ||
  ''
).trim();
