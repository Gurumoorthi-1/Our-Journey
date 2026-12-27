import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, HeartHandshake, Lock, Smile, Sparkles, Star, X } from 'lucide-react';
import { playUiSfx } from '../audio/audioEngine';
import { useGameStore } from '../state/gameStore';
import type { MemoryEntry, MemoryMood } from '../types/game';
import { resolveMemoryImagePath, resolveSfxPath } from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';
import { MenuAmbientParticles } from './MenuAmbientParticles';

type GalleryFilter = 'all' | 'unlocked' | 'endings';

const MOOD_STYLES: Record<
  MemoryMood,
  { label: string; overlay: string; badge: string; icon: typeof Sparkles }
> = {
  playful: {
    label: 'Playful',
    overlay: 'from-amber-900/20 via-transparent to-[#140e19]/85',
    badge: 'border-amber-200/35 bg-amber-300/15 text-amber-200',
    icon: Smile,
  },
  caring: {
    label: 'Caring',
    overlay: 'from-sky-900/20 via-transparent to-[#140e19]/85',
    badge: 'border-sky-200/35 bg-sky-300/15 text-sky-200',
    icon: HeartHandshake,
  },
  romantic: {
    label: 'Romantic',
    overlay: 'from-rose-900/25 via-transparent to-[#140e19]/85',
    badge: 'border-rose-200/40 bg-rose-300/20 text-rose-200',
    icon: Sparkles,
  },
  milestone: {
    label: 'Milestone',
    overlay: 'from-violet-900/25 via-transparent to-[#140e19]/85',
    badge: 'border-violet-200/35 bg-violet-300/15 text-violet-200',
    icon: Star,
  },
};

export function MemoryGalleryScreen() {
  const memories = useGameStore((s) => s.memories);
  const chapters = useGameStore((s) => s.chapters);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const unlockedMemoryIds = useGameStore((s) => s.unlockedMemoryIds);
  const unlockedEndingIds = useGameStore((s) => s.unlockedEndingIds);
  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const setScreen = useGameStore((s) => s.setScreen);

  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [selectedMemory, setSelectedMemory] = useState<MemoryEntry | null>(null);

  const menuBgPath =
    assetRegistry?.backgrounds.menu?.path || assetRegistry?.fallbacks?.background || null;

  const chapterLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of chapters) {
      map.set(ch.id, `Chapter ${ch.order}`);
    }
    return map;
  }, [chapters]);

  const totalEndings = useMemo(
    () =>
      chapters.reduce(
        (acc, ch) => acc + ch.scenes.reduce((s, sc) => s + (sc.endingRoutes?.length ?? 0), 0),
        0
      ),
    [chapters]
  );

  const filteredMemories = useMemo(() => {
    if (filter === 'unlocked') {
      return memories.filter((m) => unlockedMemoryIds.includes(m.id));
    }
    if (filter === 'endings') {
      return memories.filter((m) => Boolean(m.endingId));
    }
    return memories;
  }, [memories, unlockedMemoryIds, filter]);

  useEffect(() => {
    if (!selectedMemory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedMemory(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMemory]);

  const triggerButtonSfx = () => {
    unlockAudio();
    playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
  };

  return (
    <main className="chapter-scroll relative h-[100dvh] w-screen touch-pan-y overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#211620] text-[#f4f1ee]">
      {menuBgPath && (
        <img
          src={menuBgPath}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-right opacity-45 select-none md:opacity-35 md:blur-[4px]"
        />
      )}
      <div className="pointer-events-none fixed inset-0 bg-[#1a121c]/80" aria-hidden="true" />

      <MenuAmbientParticles />

      <div className="relative z-10 flex min-h-full w-full flex-col items-center px-4 py-8 sm:px-6 sm:py-10 mobile-landscape:px-[max(1.25rem,env(safe-area-inset-left))] mobile-landscape:py-4">
        <section className="w-full max-w-5xl pb-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                triggerButtonSfx();
                setScreen('title');
              }}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-rose-100 transition-colors hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back</span>
            </button>

            <div className="text-center">
              <h1
                className="text-xl font-normal tracking-tight text-[#faf4f0] sm:text-2xl"
                style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
              >
                Memory Gallery
              </h1>
              <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-rose-200/80">
                {unlockedMemoryIds.length} / {memories.length} Memories
                {totalEndings > 0 && ` · ${unlockedEndingIds.length} / ${totalEndings} Endings`}
              </p>
            </div>

            <AudioSettingsControl />
          </div>

          {/* Filter pills */}
          <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
            {(
              [
                { id: 'all', label: 'All Memories' },
                { id: 'unlocked', label: `Unlocked (${unlockedMemoryIds.length})` },
                { id: 'endings', label: 'Endings' },
              ] as Array<{ id: GalleryFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerButtonSfx();
                  setFilter(tab.id);
                }}
                className={`min-h-[36px] cursor-pointer rounded-full border px-4 py-1.5 text-xs font-medium tracking-wide transition-all ${
                  filter === tab.id
                    ? 'border-rose-200/50 bg-rose-200/20 text-[#fff4ee]'
                    : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredMemories.length === 0 ? (
            <div className="mx-auto max-w-md rounded-3xl border border-rose-200/15 bg-[#171322]/85 p-8 text-center backdrop-blur-md">
              <p className="text-sm text-rose-100/85">
                No memories unlocked yet. Play through the story to capture special moments!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMemories.map((memory) => {
                const isUnlocked = unlockedMemoryIds.includes(memory.id);
                const moodStyle = MOOD_STYLES[memory.mood] ?? MOOD_STYLES.milestone;
                const MoodIcon = moodStyle.icon;
                const resolvedPath = resolveMemoryImagePath(memory, assetRegistry);
                const imagePath =
                  resolvedPath ||
                  assetRegistry?.fallbacks?.background ||
                  '/assets/backgrounds/sunset.svg';
                const chapterLabel = chapterLabelById.get(memory.chapterId) ?? 'Story';

                if (!isUnlocked) {
                  return (
                    <article
                      key={memory.id}
                      className="flex h-full flex-col justify-between rounded-2xl border border-white/10 bg-[#14101d]/75 p-5 opacity-75 backdrop-blur-md"
                    >
                      <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-black/25 px-4 text-center">
                        <Lock size={22} className="text-zinc-400" aria-hidden="true" />
                        <span className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
                          Locked Memory
                        </span>
                      </div>
                      <div className="mt-4 space-y-1">
                        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-rose-200/70">
                          {chapterLabel}
                          {memory.endingId ? ' · Ending' : ''}
                        </p>
                        <p className="text-xs leading-relaxed text-zinc-300/80">
                          {memory.unlockHint}
                        </p>
                      </div>
                    </article>
                  );
                }

                return (
                  <button
                    key={memory.id}
                    type="button"
                    onClick={() => {
                      triggerButtonSfx();
                      setSelectedMemory(memory);
                    }}
                    className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-rose-200/20 bg-[#171322]/90 text-left shadow-xl backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-rose-200/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                  >
                    <div className="relative h-40 w-full overflow-hidden bg-[#120d17]">
                      {imagePath.trim().length > 0 && (
                        <img
                          src={imagePath}
                          alt={memory.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                      <div
                        className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${moodStyle.overlay}`}
                        aria-hidden="true"
                      />
                      <span
                        className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] backdrop-blur-sm ${moodStyle.badge}`}
                      >
                        <MoodIcon size={11} aria-hidden="true" />
                        <span>{memory.endingId ? 'Ending' : moodStyle.label}</span>
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-300/85">
                        {chapterLabel}
                      </span>
                      <h2
                        className="mt-1 text-base font-medium text-[#faf4f0]"
                        style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
                      >
                        {memory.title}
                      </h2>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-300/85">
                        {memory.caption}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Memory Detail Lightbox */}
      {selectedMemory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6 mobile-landscape:p-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="memory-modal-title"
          onClick={() => setSelectedMemory(null)}
        >
          <div
            className="animate-bubble-enter chapter-scroll relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-rose-200/30 bg-[#171322] shadow-2xl mobile-landscape:grid mobile-landscape:max-h-[88dvh] mobile-landscape:max-w-3xl mobile-landscape:grid-cols-[1.15fr_1fr] mobile-landscape:overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedMemory(null)}
              aria-label="Close memory"
              title="Close"
              className="absolute right-3 top-3 z-20 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/30 bg-black/70 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              <X size={18} aria-hidden="true" />
            </button>

            <div className="relative h-48 w-full overflow-hidden bg-[#120d17] sm:h-72 mobile-landscape:h-full mobile-landscape:min-h-[220px]">
              {(() => {
                const modalImg =
                  resolveMemoryImagePath(selectedMemory, assetRegistry) ||
                  assetRegistry?.fallbacks?.background ||
                  '/assets/backgrounds/sunset.svg';
                return modalImg.trim().length > 0 ? (
                  <img
                    src={modalImg}
                    alt={selectedMemory.title}
                    className="h-full w-full object-cover"
                  />
                ) : null;
              })()}
              <div
                className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${
                  (MOOD_STYLES[selectedMemory.mood] ?? MOOD_STYLES.milestone).overlay
                }`}
                aria-hidden="true"
              />
            </div>

            <div className="p-5 sm:p-6 mobile-landscape:flex mobile-landscape:flex-col mobile-landscape:justify-center mobile-landscape:overflow-y-auto mobile-landscape:p-5 mobile-landscape:pr-12">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-300/90">
                {chapterLabelById.get(selectedMemory.chapterId) ?? 'Story'}
                {selectedMemory.endingId ? ' · Unlocked Ending' : ''}
              </p>
              <h2
                id="memory-modal-title"
                className="mt-1 text-xl font-medium text-[#faf4f0] sm:text-2xl mobile-landscape:text-lg"
                style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
              >
                {selectedMemory.title}
              </h2>
              <p
                className="mt-2.5 text-sm leading-relaxed text-zinc-200/90 sm:mt-3 sm:text-base mobile-landscape:mt-2 mobile-landscape:text-xs"
                style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
              >
                {selectedMemory.caption}
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
