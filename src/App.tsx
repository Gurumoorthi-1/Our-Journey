import { useEffect } from 'react';
import { VisualNovelStage } from './components/VisualNovelStage';
import { useGameStore } from './state/gameStore';
import { loadChapterByPath, loadGameConfig } from './utils/storyLoader';

export function App() {
  const loadStatus = useGameStore((s) => s.loadStatus);
  const setLoadStatus = useGameStore((s) => s.setLoadStatus);
  const setStoryData = useGameStore((s) => s.setStoryData);

  useEffect(() => {
    let active = true;

    async function bootstrapStory() {
      setLoadStatus('loading');
      try {
        const loadedConfig = await loadGameConfig();
        const firstChapterPath = loadedConfig.chapterFiles[0]?.path;
        const loadedChapter = firstChapterPath ? await loadChapterByPath(firstChapterPath) : null;

        if (!active) return;
        if (!loadedChapter) {
          setLoadStatus('error');
          return;
        }

        setStoryData(loadedConfig, loadedChapter);
        setLoadStatus('ready');
      } catch {
        if (active) setLoadStatus('error');
      }
    }

    void bootstrapStory();
    return () => {
      active = false;
    };
  }, [setLoadStatus, setStoryData]);

  if (loadStatus === 'error') {
    return (
      <main className="flex h-[100dvh] w-screen items-center justify-center bg-[#0b0b12] p-6 text-center text-[#f4f1ee]">
        <div className="max-w-md rounded-2xl border border-rose-300/20 bg-[#171320] p-6">
          <p className="text-sm font-medium text-rose-200">Unable to load story configuration.</p>
        </div>
      </main>
    );
  }

  if (loadStatus !== 'ready') {
    return (
      <main className="flex h-[100dvh] w-screen items-center justify-center bg-[#0b0b12] text-[#f4f1ee]">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-rose-200/80">
          Preparing Stage…
        </p>
      </main>
    );
  }

  return <VisualNovelStage />;
}

export default App;
