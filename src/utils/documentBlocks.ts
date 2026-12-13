import type {
  PolicyContentBlock,
  PolicyStructuredContent,
  PolicyStructuredSection,
} from '@/services/api/policy.service';

export function normalizePointForDedup(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^(\d+(?:\.\d+)*[.)]\s+|\([a-z0-9ivx]+\)\s+|[a-z]\)\s+|[•\-*\u2022\u25E6]+\s+)/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function stripNumberPrefix(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^\d+(\.\d+)?[.)]\s*/, '');
}

export function stripBulletPrefix(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^[•\-*\u2022\u25E6]\s*/, '');
}

function dedupeItems(items: string[] | undefined, seen: Set<string>): string[] {
  const out: string[] = [];
  for (const raw of items || []) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const key = normalizePointForDedup(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * Produces strictly deduplicated canonical content blocks for a section so identical
 * rules never render twice (e.g. both as a numbered point and again as a bullet point).
 */
export function buildCanonicalSectionBlocks(section: PolicyStructuredSection): PolicyContentBlock[] {
  const seen = new Set<string>();

  if (Array.isArray(section.blocks) && section.blocks.length > 0) {
    const sanitizedBlocks: PolicyContentBlock[] = [];
    for (const block of section.blocks) {
      if (block.type === 'heading' || block.type === 'subheading' || block.type === 'paragraph') {
        const text = String(block.text || '').trim();
        if (!text) continue;
        if (block.type === 'paragraph') {
          const key = normalizePointForDedup(text);
          if (seen.has(key)) continue;
          seen.add(key);
        }
        sanitizedBlocks.push({ ...block, text });
      } else if (block.type === 'numbered_list' || block.type === 'bullet_list') {
        const uniqueItems = dedupeItems(block.items, seen);
        if (uniqueItems.length > 0) {
          sanitizedBlocks.push({ type: block.type, items: uniqueItems });
        }
      }
    }
    if (sanitizedBlocks.length > 0) return sanitizedBlocks;
  }

  const numbered = dedupeItems(section.numberedPoints, seen);
  const bullets = dedupeItems(section.bulletPoints, seen);
  const paragraphs = dedupeItems(section.paragraphs, seen);
  const fallbackClauses =
    numbered.length === 0 && bullets.length === 0 ? dedupeItems(section.clauses, seen) : [];

  const blocks: PolicyContentBlock[] = [];
  if (section.heading) {
    blocks.push({ type: 'heading', level: 2, text: section.heading });
  }
  if (section.subheading) {
    blocks.push({ type: 'subheading', level: 3, text: section.subheading });
  }
  paragraphs.forEach((p) => blocks.push({ type: 'paragraph', text: p }));
  if (numbered.length > 0) {
    blocks.push({ type: 'numbered_list', items: numbered });
  }
  if (bullets.length > 0) {
    blocks.push({ type: 'bullet_list', items: bullets });
  }
  if (fallbackClauses.length > 0) {
    blocks.push({ type: 'bullet_list', items: fallbackClauses });
  }
  return blocks;
}

export function buildFormattedDownloadLines(
  structuredContent?: PolicyStructuredContent | null,
  rawText?: string
): string[] {
  const lines: string[] = [];
  const intro = structuredContent?.introduction || structuredContent?.summary || '';
  const notices = structuredContent?.importantNotices || [];
  const sections = structuredContent?.sections || [];

  if (intro) {
    lines.push(intro, '');
  }
  if (notices.length > 0) {
    lines.push('IMPORTANT NOTICES');
    notices.forEach((n) => lines.push(`• ${n}`));
    lines.push('');
  }
  if (sections.length > 0) {
    sections.forEach((sec, idx) => {
      const blocks = buildCanonicalSectionBlocks(sec);
      blocks.forEach((b) => {
        if (b.type === 'heading') lines.push(`${idx + 1}. ${b.text}`);
        else if (b.type === 'subheading') lines.push(`   ${b.text}`);
        else if (b.type === 'paragraph') lines.push(b.text);
        else if (b.type === 'numbered_list') {
          b.items.forEach((it, itemIdx) => lines.push(`  ${idx + 1}.${itemIdx + 1} ${stripNumberPrefix(it)}`));
        } else if (b.type === 'bullet_list') {
          b.items.forEach((it) => lines.push(`  • ${stripBulletPrefix(it)}`));
        }
      });
      lines.push('');
    });
  } else if (rawText) {
    lines.push(rawText);
  }
  return lines;
}
