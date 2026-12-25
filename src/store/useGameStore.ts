import { create } from 'zustand';
import type { ChapterData, StoryManifest } from '../types/story';

const STORAGE_KEY = 'ownstory_save_v1';

export type GameScreen = 'title' | 'chapterSelect' | 'playing' | 'ending';

export interface SavedProgress {
  chapterId: string;
  sceneIndex: number;
  dialogueIndex: number;
  updatedAt: number;
}

interface PersistedState {
  savedProgress: SavedProgress | null;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
  volume: number;
  isMuted: boolean;
}

function readPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        savedProgress: null,
        unlockedChapterIds: [],
        completedChapterIds: [],
        volume: 0.75,
        isMuted: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      savedProgress: parsed.savedProgress ?? null,
      unlockedChapterIds: Array.isArray(parsed.unlockedChapterIds) ? parsed.unlockedChapterIds : [],
      completedChapterIds: Array.isArray(parsed.completedChapterIds)
        ? parsed.completedChapterIds
        : [],
      volume: typeof parsed.volume === 'number' ? parsed.volume : 0.75,
      isMuted: Boolean(parsed.isMuted),
    };
  } catch {
    return {
      savedProgress: null,
      unlockedChapterIds: [],
      completedChapterIds: [],
      volume: 0.75,
      isMuted: false,
    };
  }
}

function writePersisted(state: PersistedState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

interface GameState extends PersistedState {
  screen: GameScreen;
  audioUnlocked: boolean;
  manifest: StoryManifest | null;
  chaptersCache: Record<string, ChapterData>;
  currentChapterId: string | null;
  sceneIndex: number;
  dialogueIndex: number;
  isLoading: boolean;
  error: string | null;

  loadManifest: () => Promise<void>;
  loadChapter: (chapterId: string) => Promise<ChapterData | null>;
  unlockAudio: () => void;
  startNewGame: () => Promise<void>;
  continueGame: () => Promise<void>;
  selectChapter: (chapterId: string) => Promise<void>;
  openChapterSelect: () => void;
  goToTitle: () => void;
  advanceDialogue: () => void;
  nextScene: () => Promise<void>;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
}

const initialPersisted = readPersisted();

export const useGameStore = create<GameState>((set, get) => ({
  ...initialPersisted,
  screen: 'title',
  audioUnlocked: false,
  manifest: null,
  chaptersCache: {},
  currentChapterId: null,
  sceneIndex: 0,
  dialogueIndex: 0,
  isLoading: true,
  error: null,

  loadManifest: async () => {
    set({ isLoading: true, error: null });
    try {
      const res = await fetch('./story/manifest.json');
      if (!res.ok) throw new Error(`Failed to load story manifest (${res.status})`);
      const manifest = (await res.json()) as StoryManifest;

      const firstChapterId = manifest.chapters[0]?.id;
      const existingUnlocked = get().unlockedChapterIds;
      const unlockedChapterIds =
        firstChapterId && !existingUnlocked.includes(firstChapterId)
          ? [firstChapterId, ...existingUnlocked]
          : existingUnlocked;

      set({ manifest, unlockedChapterIds, isLoading: false });
      const s = get();
      writePersisted({
        savedProgress: s.savedProgress,
        unlockedChapterIds: s.unlockedChapterIds,
        completedChapterIds: s.completedChapterIds,
        volume: s.volume,
        isMuted: s.isMuted,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Unable to load story manifest',
      });
    }
  },

  loadChapter: async (chapterId: string) => {
    const { manifest, chaptersCache } = get();
    if (chaptersCache[chapterId]) return chaptersCache[chapterId];
    const meta = manifest?.chapters.find((c) => c.id === chapterId);
    if (!meta) return null;

    const res = await fetch(meta.file);
    if (!res.ok) throw new Error(`Failed to load chapter ${chapterId}`);
    const data = (await res.json()) as ChapterData;
    set((state) => ({
      chaptersCache: { ...state.chaptersCache, [chapterId]: data },
    }));
    return data;
  },

  unlockAudio: () => set({ audioUnlocked: true }),

  startNewGame: async () => {
    const { manifest, loadChapter } = get();
    const firstId = manifest?.chapters[0]?.id;
    if (!firstId) return;
    set({ audioUnlocked: true, isLoading: true });
    await loadChapter(firstId);
    const savedProgress: SavedProgress = {
      chapterId: firstId,
      sceneIndex: 0,
      dialogueIndex: 0,
      updatedAt: Date.now(),
    };
    set((state) => {
      const unlocked = state.unlockedChapterIds.includes(firstId)
        ? state.unlockedChapterIds
        : [firstId, ...state.unlockedChapterIds];
      writePersisted({
        savedProgress,
        unlockedChapterIds: unlocked,
        completedChapterIds: state.completedChapterIds,
        volume: state.volume,
        isMuted: state.isMuted,
      });
      return {
        currentChapterId: firstId,
        sceneIndex: 0,
        dialogueIndex: 0,
        savedProgress,
        unlockedChapterIds: unlocked,
        screen: 'playing',
        isLoading: false,
      };
    });
  },

  continueGame: async () => {
    const { savedProgress, loadChapter, startNewGame } = get();
    if (!savedProgress) {
      await startNewGame();
      return;
    }
    set({ audioUnlocked: true, isLoading: true });
    const chapter = await loadChapter(savedProgress.chapterId);
    if (!chapter) {
      await startNewGame();
      return;
    }
    const safeScene = Math.min(savedProgress.sceneIndex, Math.max(0, chapter.scenes.length - 1));
    const maxDiag = Math.max(0, (chapter.scenes[safeScene]?.dialogues.length ?? 1) - 1);
    const safeDiag = Math.min(savedProgress.dialogueIndex, maxDiag);
    set({
      currentChapterId: savedProgress.chapterId,
      sceneIndex: safeScene,
      dialogueIndex: safeDiag,
      screen: 'playing',
      isLoading: false,
    });
  },

  selectChapter: async (chapterId: string) => {
    set({ audioUnlocked: true, isLoading: true });
    await get().loadChapter(chapterId);
    const savedProgress: SavedProgress = {
      chapterId,
      sceneIndex: 0,
      dialogueIndex: 0,
      updatedAt: Date.now(),
    };
    set((state) => {
      const unlocked = state.unlockedChapterIds.includes(chapterId)
        ? state.unlockedChapterIds
        : [...state.unlockedChapterIds, chapterId];
      writePersisted({
        savedProgress,
        unlockedChapterIds: unlocked,
        completedChapterIds: state.completedChapterIds,
        volume: state.volume,
        isMuted: state.isMuted,
      });
      return {
        currentChapterId: chapterId,
        sceneIndex: 0,
        dialogueIndex: 0,
        savedProgress,
        unlockedChapterIds: unlocked,
        screen: 'playing',
        isLoading: false,
      };
    });
  },

  openChapterSelect: () => set({ screen: 'chapterSelect' }),

  goToTitle: () => set({ screen: 'title' }),

  advanceDialogue: () => {
    const { currentChapterId, chaptersCache, sceneIndex, dialogueIndex } = get();
    if (!currentChapterId) return;
    const chapter = chaptersCache[currentChapterId];
    const scene = chapter?.scenes[sceneIndex];
    if (!scene) return;

    if (dialogueIndex < scene.dialogues.length - 1) {
      const nextDiag = dialogueIndex + 1;
      const savedProgress: SavedProgress = {
        chapterId: currentChapterId,
        sceneIndex,
        dialogueIndex: nextDiag,
        updatedAt: Date.now(),
      };
      set((state) => {
        writePersisted({
          savedProgress,
          unlockedChapterIds: state.unlockedChapterIds,
          completedChapterIds: state.completedChapterIds,
          volume: state.volume,
          isMuted: state.isMuted,
        });
        return { dialogueIndex: nextDiag, savedProgress };
      });
    }
  },

  nextScene: async () => {
    const { currentChapterId, chaptersCache, sceneIndex, manifest, loadChapter } = get();
    if (!currentChapterId || !manifest) return;
    const chapter = chaptersCache[currentChapterId];
    if (!chapter) return;

    if (sceneIndex < chapter.scenes.length - 1) {
      const nextIdx = sceneIndex + 1;
      const savedProgress: SavedProgress = {
        chapterId: currentChapterId,
        sceneIndex: nextIdx,
        dialogueIndex: 0,
        updatedAt: Date.now(),
      };
      set((state) => {
        writePersisted({
          savedProgress,
          unlockedChapterIds: state.unlockedChapterIds,
          completedChapterIds: state.completedChapterIds,
          volume: state.volume,
          isMuted: state.isMuted,
        });
        return { sceneIndex: nextIdx, dialogueIndex: 0, savedProgress };
      });
      return;
    }

    // Chapter finished: mark completed and unlock next chapter if any
    const currentMetaIndex = manifest.chapters.findIndex((c) => c.id === currentChapterId);
    const nextChapterMeta = manifest.chapters[currentMetaIndex + 1];

    set((state) => {
      const completed = state.completedChapterIds.includes(currentChapterId)
        ? state.completedChapterIds
        : [...state.completedChapterIds, currentChapterId];
      const unlocked =
        nextChapterMeta && !state.unlockedChapterIds.includes(nextChapterMeta.id)
          ? [...state.unlockedChapterIds, nextChapterMeta.id]
          : state.unlockedChapterIds;
      writePersisted({
        savedProgress: state.savedProgress,
        unlockedChapterIds: unlocked,
        completedChapterIds: completed,
        volume: state.volume,
        isMuted: state.isMuted,
      });
      return { completedChapterIds: completed, unlockedChapterIds: unlocked };
    });

    if (nextChapterMeta) {
      await loadChapter(nextChapterMeta.id);
      const savedProgress: SavedProgress = {
        chapterId: nextChapterMeta.id,
        sceneIndex: 0,
        dialogueIndex: 0,
        updatedAt: Date.now(),
      };
      set((state) => {
        writePersisted({
          savedProgress,
          unlockedChapterIds: state.unlockedChapterIds,
          completedChapterIds: state.completedChapterIds,
          volume: state.volume,
          isMuted: state.isMuted,
        });
        return {
          currentChapterId: nextChapterMeta.id,
          sceneIndex: 0,
          dialogueIndex: 0,
          savedProgress,
        };
      });
    } else {
      set({ screen: 'ending' });
    }
  },

  setVolume: (volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    set((state) => {
      writePersisted({
        savedProgress: state.savedProgress,
        unlockedChapterIds: state.unlockedChapterIds,
        completedChapterIds: state.completedChapterIds,
        volume: clamped,
        isMuted: state.isMuted,
      });
      return { volume: clamped };
    });
  },

  toggleMute: () => {
    set((state) => {
      const nextMuted = !state.isMuted;
      writePersisted({
        savedProgress: state.savedProgress,
        unlockedChapterIds: state.unlockedChapterIds,
        completedChapterIds: state.completedChapterIds,
        volume: state.volume,
        isMuted: nextMuted,
      });
      return { isMuted: nextMuted };
    });
  },
}));
