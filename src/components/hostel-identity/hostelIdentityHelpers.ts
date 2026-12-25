import {
  ArrowUpFromLine,
  Award,
  BedDouble,
  BookOpen,
  Building2,
  Bus,
  Car,
  Clock,
  Droplets,
  Dumbbell,
  Fingerprint,
  Flame,
  GraduationCap,
  Heart,
  Home,
  Hospital,
  Leaf,
  MapPin,
  Pill,
  ShieldCheck,
  ShoppingBag,
  Sofa,
  Sparkles,
  Store,
  Train,
  Trees,
  Users,
  Utensils,
  Video,
  Waves,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { HostelBrandTheme } from '@/services/api/publicIdentity.service';

export const DEFAULT_BRAND_THEME: HostelBrandTheme = {
  primaryColor: '#143d2b',
  accentColor: '#b89b5e',
  surfaceColor: '#faf8f3',
};

export function formatAmenityLabel(raw: string): string {
  const key = String(raw || '').toUpperCase().trim();
  const pretty: Record<string, string> = {
    WIFI: 'High-Speed Wi-Fi',
    MESS_FOOD: 'Mess & Dining',
    AC_ROOMS: 'Air Conditioning',
    LAUNDRY: 'Laundry Service',
    CCTV_SECURITY: 'CCTV Surveillance',
    SECURITY: '24×7 Security',
    BIOMETRIC_ENTRY: 'Biometric Entry',
    POWER_BACKUP: 'Power Backup',
    DRINKING_WATER: 'RO Drinking Water',
    RO_WATER: 'RO Drinking Water',
    HOT_WATER: 'Hot Water Supply',
    GYM: 'Fitness Gym',
    STUDY_ROOM: 'Study Room',
    COMMON_ROOM: 'Common Lounge',
    PARKING: 'Dedicated Parking',
    HOUSEKEEPING: 'Housekeeping',
    LIFT: 'Elevator Access',
  };
  if (pretty[key]) return pretty[key];
  return String(raw || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getAmenityIcon(name: string): LucideIcon {
  const key = String(name || '').toUpperCase();
  if (key.includes('WIFI') || key.includes('INTERNET')) return Wifi;
  if (key.includes('MESS') || key.includes('FOOD') || key.includes('DINING')) return Utensils;
  if (key.includes('CCTV') || key.includes('CAMERA')) return Video;
  if (key.includes('BIOMETRIC')) return Fingerprint;
  if (key.includes('SECURITY') || key.includes('GUARD')) return ShieldCheck;
  if (key.includes('POWER') || key.includes('BACKUP') || key.includes('GEN')) return Zap;
  if (key.includes('HOT_WATER') || key.includes('GEYSER')) return Flame;
  if (key.includes('WATER') || key.includes('RO_')) return Droplets;
  if (key.includes('LAUNDRY') || key.includes('WASH')) return Waves;
  if (key.includes('PARKING') || key.includes('CAR') || key.includes('BIKE')) return Car;
  if (key.includes('STUDY') || key.includes('LIBR')) return BookOpen;
  if (key.includes('COMMON') || key.includes('LOUNGE')) return Sofa;
  if (key.includes('GYM') || key.includes('FIT')) return Dumbbell;
  if (key.includes('LIFT') || key.includes('ELEV')) return ArrowUpFromLine;
  if (key.includes('AC_') || key.includes('AIR')) return Sparkles;
  if (key.includes('HOUSEKEEP') || key.includes('CLEAN')) return Home;
  if (key.includes('BED') || key.includes('ROOM')) return BedDouble;
  return Sparkles;
}

export function getHighlightIcon(icon: string): LucideIcon {
  const map: Record<string, LucideIcon> = {
    shield: ShieldCheck,
    sparkles: Sparkles,
    users: Users,
    book: BookOpen,
    utensils: Utensils,
    home: Home,
    leaf: Leaf,
    award: Award,
    clock: Clock,
    heart: Heart,
  };
  return map[String(icon || '').toLowerCase()] || ShieldCheck;
}

export function getNearbyIcon(category: string): LucideIcon {
  const map: Record<string, LucideIcon> = {
    college: GraduationCap,
    hospital: Hospital,
    bus: Bus,
    railway: Train,
    market: Store,
    pharmacy: Pill,
    shopping: ShoppingBag,
    landmark: Building2,
    park: Trees,
  };
  return map[String(category || '').toLowerCase()] || MapPin;
}

export function sanitizeThemeHex(hex: string | undefined, fallback: string): string {
  const trimmed = String(hex || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

export function darkenHex(hex: string, factor = 0.72): string {
  const safe = sanitizeThemeHex(hex, DEFAULT_BRAND_THEME.primaryColor).slice(1);
  const r = Math.max(0, Math.round(parseInt(safe.slice(0, 2), 16) * factor));
  const g = Math.max(0, Math.round(parseInt(safe.slice(2, 4), 16) * factor));
  const b = Math.max(0, Math.round(parseInt(safe.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

export interface ParsedVideo {
  kind: 'iframe' | 'video';
  src: string;
}

export function parseEmbeddableVideo(rawUrl?: string | null): ParsedVideo | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id ? { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` } : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (u.pathname.startsWith('/embed/')) {
        return { kind: 'iframe', src: u.toString() };
      }
      const id = u.searchParams.get('v');
      return id ? { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` } : null;
    }
    if (host.endsWith('vimeo.com')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^\d+$/.test(id) ? { kind: 'iframe', src: `https://player.vimeo.com/video/${id}` } : null;
    }
    if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) {
      return { kind: 'video', src: u.toString() };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildGoogleMapsSearchUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function buildGoogleMapsEmbedUrl(address: string): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
}

export function splitEditorialHeadline(text: string): { lead: string; accent: string } {
  const clean = text.trim();
  if (!clean) return { lead: '', accent: '' };
  const periodIdx = clean.indexOf('.');
  if (periodIdx > 0 && periodIdx < clean.length - 2) {
    return {
      lead: clean.slice(0, periodIdx + 1).trim(),
      accent: clean.slice(periodIdx + 1).trim(),
    };
  }
  const words = clean.split(/\s+/);
  if (words.length >= 4) {
    const mid = Math.ceil(words.length / 2);
    return {
      lead: words.slice(0, mid).join(' '),
      accent: words.slice(mid).join(' '),
    };
  }
  return { lead: clean, accent: '' };
}
