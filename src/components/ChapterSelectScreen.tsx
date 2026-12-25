import { motion } from 'motion/react';
import { ArrowLeft, CheckCircle2, Lock, Play } from 'lucide-react';
import { audioManager } from '../audio/audioManager';
import { useGameStore } from '../store/useGameStore';

export function ChapterSelectScreen() {
  const manifest = useGameStore((s) => s.manifest);
  const unlockedChapterIds = useGameStore((s) => s.unlockedChapterIds);
  const completedChapterIds = useGameStore((s) => s.completedChapterIds);
  const selectChapter = useGameStore((s) => s.selectChapter);
  const goToTitle = useGameStore((s) => s.goToTitle);

  const handleSelect = async (chapterId: string) => {
    audioManager.unlock();
    await selectChapter(chapterId);
  };

  return (
    <div className="screen-overlay chapter-screen">
      {manifest?.titleBackground && (
        <img src={manifest.titleBackground} alt="" className="screen-bg-img" draggable={false} />
      )}
      <div className="screen-scrim screen-scrim-strong" />

      <div className="chapter-container">
        <div className="chapter-header">
          <button type="button" className="btn-ghost" onClick={goToTitle}>
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <h2>Select Chapter</h2>
        </div>

        <div className="chapter-grid">
          {manifest?.chapters.map((chapter, idx) => {
            const isUnlocked = idx === 0 || unlockedChapterIds.includes(chapter.id);
            const isCompleted = completedChapterIds.includes(chapter.id);

            return (
              <motion.button
                key={chapter.id}
                type="button"
                disabled={!isUnlocked}
                className={`chapter-card ${!isUnlocked ? 'chapter-locked' : ''}`}
                whileHover={isUnlocked ? { y: -3 } : undefined}
                whileTap={isUnlocked ? { scale: 0.98 } : undefined}
                onClick={() => isUnlocked && handleSelect(chapter.id)}
              >
                <div className="chapter-thumb">
                  {chapter.thumbnail && <img src={chapter.thumbnail} alt="" draggable={false} />}
                  <span className="chapter-num">Ch. {chapter.number}</span>
                  {isCompleted && (
                    <span className="chapter-badge-done" title="Completed">
                      <CheckCircle2 size={15} />
                    </span>
                  )}
                </div>
                <div className="chapter-info">
                  <h3>{chapter.title}</h3>
                  {chapter.description && <p>{chapter.description}</p>}
                  <div className="chapter-cta">
                    {isUnlocked ? (
                      <>
                        <Play size={14} fill="currentColor" />
                        <span>Play Chapter</span>
                      </>
                    ) : (
                      <>
                        <Lock size={14} />
                        <span>Locked</span>
                      </>
                    )}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
