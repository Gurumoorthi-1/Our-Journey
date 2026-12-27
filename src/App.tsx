import { useEffect } from 'react';
import { audioEngine } from './audio/audioEngine';
import { ChapterSelectScreen } from './components/ChapterSelectScreen';
import { MemoryGalleryScreen } from './components/MemoryGalleryScreen';
import { RotateDeviceOverlay } from './components/RotateDeviceOverlay';
import { TitleScreen } from './components/TitleScreen';
import { VisualNovelStage } from './components/VisualNovelStage';
import { useGameStore } from './state/gameStore';
import {
  archiveLegacyProgress,
  loadAudioPreferences,
  loadProgress,
  sanitizeProgress,
} from './storage/progressStorage';
import {
  loadAllChapters,
  loadAssetRegistry,
  loadGameConfig,
  loadMemories,
  resolveDialogueAmbientPath,
  resolveDialogueMusicPath,
  resolveSceneAmbientPath,
  resolveSceneMusicPath,
} from './utils/storyLoader';

export function App() {
  const currentScreen = useGameStore((s) => s.currentScreen);
  const loadStatus = useGameStore((s) => s.loadStatus);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const chapters = useGameStore((s) => s.chapters);
  const currentChapterId = useGameStore((s) => s.currentChapterId);
  const currentSceneId = useGameStore((s) => s.currentSceneId);
  const currentDialogueId = useGameStore((s) => s.currentDialogueId);
  const setLoadStatus = useGameStore((s) => s.setLoadStatus);
  const initializeStory = useGameStore((s) => s.initializeStory);
  const unlockAudio = useGameStore((s) => s.unlockAudio);

  useEffect(() => {
    let active = true;

    async function bootstrapStory() {
      setLoadStatus('loading');
      try {
        const loadedConfig = await loadGameConfig();
        const [loadedRegistry, loadedChapters, loadedMemories, rawProgress, savedAudioPrefs] =
          await Promise.all([
            loadAssetRegistry(),
            loadAllChapters(loadedConfig),
            loadMemories(),
            loadProgress(),
            loadAudioPreferences(),
          ]);

        if (!active) return;
        if (loadedChapters.length === 0) {
          setLoadStatus('error');
          return;
        }

        const { progress, hadValidSave, isLegacySave } = sanitizeProgress(
          rawProgress,
          loadedChapters,
          loadedConfig.initialChapterId,
          loadedMemories
        );
        if (isLegacySave && rawProgress) {
          await archiveLegacyProgress(rawProgress);
          if (!active) return;
        }
        progress.audioPreferences = savedAudioPrefs;

        initializeStory(
          loadedConfig,
          loadedRegistry,
          loadedChapters,
          loadedMemories,
          progress,
          hadValidSave
        );
        setLoadStatus('ready');
      } catch {
        if (active) setLoadStatus('error');
      }
    }

    void bootstrapStory();
    return () => {
      active = false;
    };
  }, [setLoadStatus, initializeStory]);

  // Unlock Web Audio on first user interaction anywhere in the app
  useEffect(() => {
    if (audioUnlocked) return;
    const handleFirstInteraction = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [audioUnlocked, unlockAudio]);

  // Pre-decode menu + current/initial chapter's opening audio so Start/Continue plays instantly
  useEffect(() => {
    if (loadStatus !== 'ready' || !assetRegistry) return;
    const savedChapter = chapters.find((c) => c.id === currentChapterId) ?? chapters[0];
    const savedScene =
      savedChapter?.scenes.find((s) => s.id === currentSceneId) ?? savedChapter?.scenes[0];
    const savedDlg =
      savedScene?.dialogues.find((d) => d.id === currentDialogueId) ?? savedScene?.dialogues[0];
    const firstChapterScene = chapters[0]?.scenes[0];

    audioEngine.warmTracks([
      assetRegistry.audio?.music.menu,
      savedScene ? resolveSceneMusicPath(savedScene, assetRegistry) : null,
      savedScene ? resolveSceneAmbientPath(savedScene, assetRegistry) : null,
      savedDlg ? resolveDialogueMusicPath(savedDlg, null, assetRegistry) : null,
      savedDlg ? resolveDialogueAmbientPath(savedDlg, assetRegistry) : null,
      firstChapterScene ? resolveSceneMusicPath(firstChapterScene, assetRegistry) : null,
      firstChapterScene ? resolveSceneAmbientPath(firstChapterScene, assetRegistry) : null,
    ]);
  }, [loadStatus, assetRegistry, chapters, currentChapterId, currentSceneId, currentDialogueId]);

  // Play menu-theme only on menu screens (Title & Chapter Selection); crossfades to scene BGM in-game
  useEffect(() => {
    if (loadStatus !== 'ready' || !audioUnlocked) return;
    if (
      currentScreen === 'title' ||
      currentScreen === 'chapter-selection' ||
      currentScreen === 'memories'
    ) {
      const menuMusic = assetRegistry?.audio?.music.menu;
      if (menuMusic) {
        audioEngine.stopAmbient(350);
        audioEngine.playMusic(menuMusic, 450);
      }
    }
  }, [loadStatus, audioUnlocked, currentScreen, assetRegistry]);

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
          Preparing Story…
        </p>
      </main>
    );
  }

  return (
    <>
      {currentScreen === 'title' ? (
        <TitleScreen />
      ) : currentScreen === 'chapter-selection' ? (
        <ChapterSelectScreen />
      ) : currentScreen === 'memories' ? (
        <MemoryGalleryScreen />
      ) : (
        <VisualNovelStage />
      )}
      <RotateDeviceOverlay />
    </>
  );
}

export default App;
