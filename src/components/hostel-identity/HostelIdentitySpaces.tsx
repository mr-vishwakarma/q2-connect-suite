import { useMemo, useState } from 'react';
import { BedDouble, Building2, MapPin } from 'lucide-react';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';

export interface HostelIdentitySpacesProps {
  identity: PublicHostelIdentity;
  onOpenLightbox: (url: string, caption: string) => void;
}

export function HostelIdentitySpaces({ identity, onOpenLightbox }: HostelIdentitySpacesProps) {
  const cards = useMemo(() => identity.accommodationCards || [], [identity.accommodationCards]);
  const gallery = identity.galleryImages || [];
  const branches = identity.branches || [];
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(cards.map((c) => c.category.trim()).filter(Boolean)));
    return unique.length >= 2 ? ['All', ...unique] : [];
  }, [cards]);

  const filteredCards = useMemo(() => {
    if (selectedCategory === 'All' || categories.length === 0) return cards;
    return cards.filter((c) => c.category.trim() === selectedCategory);
  }, [cards, categories.length, selectedCategory]);

  if (cards.length === 0 && gallery.length === 0 && branches.length <= 1) {
    return null;
  }

  return (
    <section
      id="accommodation"
      aria-labelledby="hi-spaces-heading"
      className="py-14 sm:py-20 lg:py-24 border-t border-[var(--hi-border)]/70"
      style={{ backgroundColor: 'var(--hi-surface-alt)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
        {cards.length > 0 && (
          <div className="space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <p className="hi-eyebrow">Living &amp; Spaces</p>
              <h2
                id="hi-spaces-heading"
                className="hi-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[var(--hi-primary)]"
              >
                Accommodation &amp; Hostel Spaces
              </h2>
              <p className="text-sm sm:text-base text-[var(--hi-muted)]">
                Thoughtfully designed rooms, study zones, dining halls, and community spaces at {identity.name}.
              </p>
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat)}
                      className={`rounded-full px-5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                        active
                          ? 'text-white shadow-sm'
                          : 'bg-white text-[var(--hi-muted)] border border-[var(--hi-border)] hover:text-[var(--hi-primary)]'
                      }`}
                      style={active ? { backgroundColor: 'var(--hi-primary)' } : undefined}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredCards.map((card, idx) => (
                <article
                  key={`${card.title}-${idx}`}
                  className="hi-section-card hi-hover-lift rounded-2xl overflow-hidden flex flex-col"
                >
                  {card.imageUrl ? (
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(card.imageUrl as string, card.title)}
                      className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--hi-surface-alt)] text-left group"
                    >
                      <img
                        src={card.imageUrl}
                        alt={card.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <span
                        className="absolute right-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white shadow"
                        style={{ backgroundColor: 'var(--hi-primary)' }}
                      >
                        {card.category}
                      </span>
                    </button>
                  ) : (
                    <div
                      className="relative aspect-[4/3] w-full flex flex-col items-center justify-center gap-2 text-[var(--hi-primary)]/40"
                      style={{ backgroundColor: 'var(--hi-surface)' }}
                    >
                      <BedDouble className="w-10 h-10" aria-hidden="true" />
                      <span
                        className="absolute right-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white"
                        style={{ backgroundColor: 'var(--hi-primary)' }}
                      >
                        {card.category}
                      </span>
                    </div>
                  )}

                  <div className="p-5 sm:p-6 space-y-2.5 flex-1 flex flex-col">
                    <div className="space-y-1">
                      <h3 className="hi-serif text-2xl font-semibold text-[var(--hi-primary)] leading-snug">
                        {card.title}
                      </h3>
                      {card.sharingLabel && (
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--hi-accent)]">
                          <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{card.sharingLabel}</span>
                        </p>
                      )}
                    </div>
                    {card.description && (
                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--hi-muted)]">
                        {card.description}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Photo Gallery (shown only if photos uploaded) */}
        {gallery.length > 0 && (
          <div className="space-y-6">
            <div className="text-center space-y-1.5">
              <p className="hi-eyebrow">Campus Glimpses</p>
              <h2
                id={cards.length === 0 ? 'hi-spaces-heading' : undefined}
                className="hi-serif text-2xl sm:text-4xl font-semibold text-[var(--hi-primary)]"
              >
                Photo Gallery
              </h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {gallery.map((photo, idx) => (
                <button
                  key={`${photo.url}-${idx}`}
                  type="button"
                  onClick={() =>
                    onOpenLightbox(photo.url, photo.caption || `${identity.name} photograph ${idx + 1}`)
                  }
                  className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--hi-border)] bg-white"
                >
                  <img
                    src={photo.url}
                    alt={photo.caption || `${identity.name} photograph ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {photo.caption && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 text-[11px] font-medium text-white text-left truncate">
                      {photo.caption}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multiple Branches (if organization operates >1 active branch) */}
        {branches.length > 1 && (
          <div className="space-y-5">
            <div className="text-center space-y-1">
              <p className="hi-eyebrow">Locations</p>
              <h3 className="hi-serif text-2xl sm:text-3xl font-semibold text-[var(--hi-primary)]">
                Our Branches
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {branches.map((branch) => (
                <div key={branch.id} className="hi-section-card rounded-2xl p-5 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                    <h4 className="hi-serif text-xl font-semibold text-[var(--hi-primary)] truncate">
                      {branch.name}
                    </h4>
                  </div>
                  <p className="text-xs text-[var(--hi-muted)] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {[branch.city, branch.state].filter(Boolean).join(', ') || branch.address || 'Active branch'}
                    </span>
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--hi-accent)]">
                    {branch.genderType === 'BOYS'
                      ? 'Boys'
                      : branch.genderType === 'GIRLS'
                        ? 'Girls'
                        : 'Co-Ed'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
