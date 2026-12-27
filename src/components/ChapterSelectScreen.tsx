import { useEffect } from 'react';
import { ArrowLeft, CheckCircle2, Images, Lock, Play, RotateCcw } from 'lucide-react';
import { audioEngine, playUiSfx } from '../audio/audioEngine';
import { useGameStore } from '../state/gameStore';
import {
  resolveSceneAmbientPath,
  resolveSceneMusicPath,
  resolveSfxPath,
} from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';
import { MenuAmbientParticles } from './MenuAmbientParticles';

export function ChapterSelectScreen() {
  const chapters = useGameStore((s) => s.chapters);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const unlockedChapterIds = useGameStore((s) => s.unlockedChapterIds);
  const completedChapterIds = useGameStore((s) => s.completedChapterIds);
  const unlockedEndingIds = useGameStore((s) => s.unlockedEndingIds);
  const memories = useGameStore((s) => s.memories);
  const unlockedMemoryIds = useGameStore((s) => s.unlockedMemoryIds);
  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);

  const menuBgPath = assetRegistry?.backgrounds.menu?.path ?? null;

  // Pre-decode opening BGM for unlocked chapters so clicking Play starts music immediately
  useEffect(() => {
    if (!assetRegistry) return;
    const urls: Array<string | null> = [];
    for (const ch of chapters) {
      if (!unlockedChapterIds.includes(ch.id)) continue;
      const firstScene = ch.scenes[0];
      if (!firstScene) continue;
      urls.push(resolveSceneMusicPath(firstScene, assetRegistry));
      urls.push(resolveSceneAmbientPath(firstScene, assetRegistry));
    }
    audioEngine.warmTracks(urls);
  }, [assetRegistry, chapters, unlockedChapterIds]);

  const warmChapterAudio = (chapterId: string) => {
    if (!assetRegistry) return;
    const ch = chapters.find((c) => c.id === chapterId);
    const firstScene = ch?.scenes[0];
    if (!firstScene) return;
    audioEngine.warmTracks([
      resolveSceneMusicPath(firstScene, assetRegistry),
      resolveSceneAmbientPath(firstScene, assetRegistry),
    ]);
  };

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
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-right opacity-55 select-none md:opacity-45 md:blur-[3px]"
        />
      )}
      <div className="pointer-events-none fixed inset-0 bg-[#1c131d]/75" aria-hidden="true" />

      <MenuAmbientParticles />

      <div className="relative z-10 flex min-h-full w-full flex-col items-center px-4 py-8 sm:px-6 sm:py-10 mobile-landscape:px-[max(1.25rem,env(safe-area-inset-left))] mobile-landscape:py-4">
        <section className="my-auto w-full max-w-2xl pb-6">
          <div className="mb-6 flex items-center justify-between gap-4">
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

            <h1
              className="text-xl font-normal tracking-tight text-[#faf4f0] sm:text-2xl"
              style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
            >
              Chapter Selection
            </h1>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={
                  memories.length > 0
                    ? `Memories (${unlockedMemoryIds.length} of ${memories.length} unlocked)`
                    : 'Memories'
                }
                onClick={() => {
                  triggerButtonSfx();
                  setScreen('memories');
                }}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] font-medium tracking-wider text-rose-100 uppercase backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
              >
                <Images size={13} aria-hidden="true" />
                <span className="hidden sm:inline">
                  {memories.length > 0
                    ? `${unlockedMemoryIds.length}/${memories.length}`
                    : 'Memories'}
                </span>
              </button>
              <AudioSettingsControl />
            </div>
          </div>

          <div className="grid gap-4">
            {chapters.map((chapter) => {
              const isUnlocked = unlockedChapterIds.includes(chapter.id);
              const isCompleted = completedChapterIds.includes(chapter.id);
              const chapterEndingRoutes = chapter.scenes.flatMap((sc) => sc.endingRoutes ?? []);
              const unlockedChapterEndings = chapterEndingRoutes.filter((r) =>
                unlockedEndingIds.includes(r.endingId)
              ).length;

              return (
                <article
                  key={chapter.id}
                  className={`rounded-2xl border p-5 transition-all backdrop-blur-md sm:p-6 ${
                    isUnlocked
                      ? 'border-rose-200/20 bg-[#171322]/90 shadow-xl'
                      : 'border-white/8 bg-[#12101a]/60 opacity-65'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-300/90">
                          Chapter {chapter.order}
                        </span>

                        {isCompleted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                            <CheckCircle2 size={12} aria-hidden="true" />
                            <span>Completed</span>
                          </span>
                        )}

                        {chapterEndingRoutes.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/25 bg-rose-300/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-200">
                            Endings {unlockedChapterEndings}/{chapterEndingRoutes.length}
                          </span>
                        )}

                        {!isUnlocked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                            <Lock size={12} aria-hidden="true" />
                            <span>Locked</span>
                          </span>
                        )}
                      </div>

                      <h2
                        className="text-lg font-medium text-[#faf4f0] sm:text-xl"
                        style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
                      >
                        {chapter.title}
                      </h2>
                      <p className="text-xs leading-relaxed text-zinc-300/80 sm:text-sm">
                        {chapter.description}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {isUnlocked ? (
                        <button
                          type="button"
                          onMouseEnter={() => warmChapterAudio(chapter.id)}
                          onFocus={() => warmChapterAudio(chapter.id)}
                          onClick={() => {
                            triggerButtonSfx();
                            startChapter(chapter.id, { resetBranchState: isCompleted });
                          }}
                          className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border border-rose-200/40 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f5d5c8] px-5 py-2 text-xs font-semibold tracking-wide text-[#3d2530] shadow-md transition-all duration-200 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                        >
                          {isCompleted ? (
                            <>
                              <RotateCcw size={14} aria-hidden="true" />
                              <span>Replay</span>
                            </>
                          ) : (
                            <>
                              <Play size={14} aria-hidden="true" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          aria-label={`Chapter ${chapter.order} locked`}
                          className="inline-flex min-h-[42px] cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-5 py-2 text-xs font-medium text-zinc-400"
                        >
                          <Lock size={14} aria-hidden="true" />
                          <span>Locked</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
