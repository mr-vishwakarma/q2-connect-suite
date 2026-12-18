import { useEffect } from 'react';
import { CANONICAL_SITE_URL } from '@/config/env';

export interface SeoHeadProps {
  title: string;
  description: string;
  keywords?: string;
  canonicalPath?: string;
  ogImage?: string;
  ogType?: 'website' | 'article';
  noIndex?: boolean;
  structuredData?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function upsertMetaTag(attribute: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attribute}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attribute, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function SeoHead({
  title,
  description,
  keywords,
  canonicalPath,
  ogImage = `${CANONICAL_SITE_URL}/hosteliq-logo.png`,
  ogType = 'website',
  noIndex = false,
  structuredData,
}: SeoHeadProps) {
  const cleanPath = canonicalPath
    ? canonicalPath.startsWith('/')
      ? canonicalPath
      : `/${canonicalPath}`
    : typeof window !== 'undefined'
      ? window.location.pathname
      : '/';
  const canonicalUrl = `${CANONICAL_SITE_URL}${cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, '')}`;

  const jsonLdString = structuredData ? JSON.stringify(structuredData) : '';

  useEffect(() => {
    document.title = title;

    upsertMetaTag('name', 'description', description);
    if (keywords) {
      upsertMetaTag('name', 'keywords', keywords);
    }
    upsertMetaTag(
      'name',
      'robots',
      noIndex
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    );

    upsertCanonicalLink(canonicalUrl);

    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:image', ogImage);

    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:url', canonicalUrl);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', ogImage);

    const existingScript = document.head.querySelector(
      'script[data-seo-jsonld="route"]'
    ) as HTMLScriptElement | null;

    if (jsonLdString) {
      const script = existingScript || document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-seo-jsonld', 'route');
      script.textContent = jsonLdString;
      if (!existingScript) {
        document.head.appendChild(script);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, keywords, canonicalUrl, ogImage, ogType, noIndex, jsonLdString]);

  return null;
}
