import { motion } from 'motion/react';
import { BookOpen, Play, RotateCcw } from 'lucide-react';
import { audioManager } from '../audio/audioManager';
import { useGameStore } from '../store/useGameStore';

export function TitleScreen() {
  const manifest = useGameStore((s) => s.manifest);
  const savedProgress = useGameStore((s) => s.savedProgress);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const continueGame = useGameStore((s) => s.continueGame);
  const openChapterSelect = useGameStore((s) => s.openChapterSelect);

  const handleStart = async () => {
    audioManager.unlock();
    await startNewGame();
  };

  const handleContinue = async () => {
    audioManager.unlock();
    await continueGame();
  };

  const handleChapters = () => {
    audioManager.unlock();
    if (manifest?.titleMusic) {
      audioManager.playMusic(manifest.titleMusic, 0.35);
    }
    openChapterSelect();
  };

  const savedChapter = manifest?.chapters.find((c) => c.id === savedProgress?.chapterId);

  return (
    <div className="screen-overlay title-screen">
      {manifest?.titleBackground && (
        <img src={manifest.titleBackground} alt="" className="screen-bg-img" draggable={false} />
      )}
      <div className="screen-scrim" />

      <motion.div
        className="title-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="title-eyebrow">Interactive Story</span>
        <h1 className="title-heading">{manifest?.title ?? 'OwnStory'}</h1>
        {manifest?.subtitle && <p className="title-subtitle">{manifest.subtitle}</p>}

        <div className="title-actions">
          {savedProgress ? (
            <>
              <motion.button
                type="button"
                className="btn-primary"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleContinue}
              >
                <Play size={18} fill="currentColor" />
                <span>
                  Continue
                  {savedChapter ? ` · Ch. ${savedChapter.number}` : ''}
                </span>
              </motion.button>
              <button type="button" className="btn-secondary" onClick={handleStart}>
                <RotateCcw size={16} />
                <span>Start Over</span>
              </button>
            </>
          ) : (
            <motion.button
              type="button"
              className="btn-primary"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleStart}
            >
              <Play size={18} fill="currentColor" />
              <span>Start</span>
            </motion.button>
          )}

          <button type="button" className="btn-secondary" onClick={handleChapters}>
            <BookOpen size={16} />
            <span>Chapters</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
