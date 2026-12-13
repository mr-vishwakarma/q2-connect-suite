import { AlertCircle, AlertTriangle } from 'lucide-react';
import type { PolicyStructuredContent } from '@/services/api/policy.service';
import {
  buildCanonicalSectionBlocks,
  stripNumberPrefix,
  stripBulletPrefix,
} from '@/utils/documentBlocks';

interface DocumentBlocksRendererProps {
  structuredContent?: PolicyStructuredContent | null;
  rawText?: string;
  theme?: 'paper' | 'dark';
}

export function DocumentBlocksRenderer({
  structuredContent,
  rawText,
  theme = 'paper',
}: DocumentBlocksRendererProps) {
  const sections = structuredContent?.sections || [];
  const intro = structuredContent?.introduction || structuredContent?.summary || '';
  const notices = structuredContent?.importantNotices || [];
  const isPaper = theme === 'paper';

  const headingCls = isPaper ? 'text-[#171717]' : 'text-foreground';
  const subheadingCls = isPaper ? 'text-[#52525B]' : 'text-amber-400/90';
  const bodyCls = isPaper ? 'text-[#171717]/90' : 'text-foreground/90';
  const markerOlCls = isPaper ? 'marker:text-[#171717] marker:font-semibold' : 'marker:text-amber-400 marker:font-semibold';
  const markerUlCls = isPaper ? 'marker:text-[#52525B]' : 'marker:text-amber-400';

  return (
    <div className="space-y-6">
      {intro && (
        <div
          className={
            isPaper
              ? 'p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-sm text-[#52525B] leading-relaxed'
              : 'p-4 rounded-xl bg-secondary/30 border border-border/70 text-xs sm:text-sm text-muted-foreground leading-relaxed'
          }
        >
          <p className={`font-semibold mb-1 flex items-center gap-1.5 text-xs ${headingCls}`}>
            <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0" />
            Overview
          </p>
          <p className={bodyCls}>{intro}</p>
        </div>
      )}

      {notices.length > 0 && (
        <div
          className={
            isPaper
              ? 'p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2'
              : 'p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2'
          }
        >
          <p className={`font-semibold text-xs flex items-center gap-1.5 ${isPaper ? 'text-amber-900' : 'text-amber-300'}`}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Important Notices
          </p>
          <ul className={`space-y-1.5 text-sm list-disc pl-5 ${isPaper ? 'text-amber-950' : 'text-foreground/90'}`}>
            {notices.map((notice, nIdx) => (
              <li key={nIdx} className="leading-relaxed">
                {notice}
              </li>
            ))}
          </ul>
        </div>
      )}

      {sections.length > 0 ? (
        <div className="space-y-6">
          {sections.map((section, idx) => {
            const blocks = buildCanonicalSectionBlocks(section);
            return (
              <section
                key={idx}
                className={`space-y-3 pb-5 border-b last:border-b-0 last:pb-0 ${
                  isPaper ? 'border-zinc-200/80' : 'border-border/40'
                }`}
              >
                {blocks.map((block, bIdx) => {
                  if (block.type === 'heading') {
                    return (
                      <h3
                        key={bIdx}
                        className={`text-[15px] sm:text-base font-semibold tracking-tight flex items-center gap-2 ${headingCls}`}
                      >
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-bold shrink-0 ${
                            isPaper ? 'bg-zinc-100 text-[#171717] border border-zinc-200' : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{block.text}</span>
                      </h3>
                    );
                  }

                  if (block.type === 'subheading') {
                    return (
                      <h4 key={bIdx} className={`text-xs font-semibold uppercase tracking-wide pl-8 ${subheadingCls}`}>
                        {block.text}
                      </h4>
                    );
                  }

                  if (block.type === 'paragraph') {
                    return (
                      <p key={bIdx} className={`text-sm leading-relaxed pl-8 whitespace-pre-line ${bodyCls}`}>
                        {block.text}
                      </p>
                    );
                  }

                  if (block.type === 'numbered_list') {
                    return (
                      <ol
                        key={bIdx}
                        className={`space-y-2 pl-12 list-decimal ${markerOlCls}`}
                      >
                        {block.items.map((pt, pIdx) => (
                          <li key={pIdx} className={`text-sm leading-relaxed pl-1 ${bodyCls}`}>
                            {stripNumberPrefix(pt)}
                          </li>
                        ))}
                      </ol>
                    );
                  }

                  if (block.type === 'bullet_list') {
                    return (
                      <ul
                        key={bIdx}
                        className={`space-y-2 pl-12 list-disc ${markerUlCls}`}
                      >
                        {block.items.map((item, cIdx) => (
                          <li key={cIdx} className={`text-sm leading-relaxed pl-1 ${bodyCls}`}>
                            {stripBulletPrefix(item)}
                          </li>
                        ))}
                      </ul>
                    );
                  }

                  return null;
                })}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={`whitespace-pre-wrap text-sm leading-relaxed font-sans ${bodyCls}`}>
          {rawText || 'No published document content available.'}
        </div>
      )}
    </div>
  );
}
