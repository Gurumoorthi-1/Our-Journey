import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DB_NAME,
  DB_VERSION,
  DEFAULT_AUDIO_PREFERENCES,
  SAVE_SCHEMA_VERSION,
} from '../config/constants';
import type { AudioPreferences, Chapter, GameProgress } from '../types/game';

interface ProgressDB extends DBSchema {
  progress: {
    key: string;
    value: GameProgress;
  };
  preferences: {
    key: string;
    value: AudioPreferences;
  };
}

const PROGRESS_KEY = 'active-save';
const AUDIO_KEY = 'audio-preferences';

let dbPromise: Promise<IDBPDatabase<ProgressDB>> | null = null;

function getDB(): Promise<IDBPDatabase<ProgressDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ProgressDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress');
        }
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveProgress(progress: GameProgress): Promise<void> {
  try {
    const db = await getDB();
    await db.put(
      'progress',
      {
        ...progress,
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAt: Date.now(),
      },
      PROGRESS_KEY
    );
  } catch {
    // Gracefully ignore storage write errors (e.g., private mode quota)
  }
}

export async function loadProgress(): Promise<GameProgress | null> {
  try {
    const db = await getDB();
    const saved = await db.get('progress', PROGRESS_KEY);
    if (!saved || typeof saved !== 'object') return null;
    return saved;
  } catch {
    return null;
  }
}

export async function updateProgress(
  patch: Partial<Omit<GameProgress, 'schemaVersion' | 'updatedAt'>>
): Promise<GameProgress | null> {
  const existing = await loadProgress();
  if (!existing) return null;
  const updated: GameProgress = {
    ...existing,
    ...patch,
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: Date.now(),
  };
  await saveProgress(updated);
  return updated;
}

export async function resetProgress(): Promise<void> {
  try {
    const db = await getDB();
    await db.delete('progress', PROGRESS_KEY);
  } catch {
    // Ignore storage reset errors
  }
}

export async function saveAudioPreferences(prefs: AudioPreferences): Promise<void> {
  try {
    const db = await getDB();
    await db.put('preferences', prefs, AUDIO_KEY);
  } catch {
    // Ignore storage write errors
  }
}

export async function loadAudioPreferences(): Promise<AudioPreferences> {
  try {
    const db = await getDB();
    const prefs = await db.get('preferences', AUDIO_KEY);
    return prefs ?? DEFAULT_AUDIO_PREFERENCES;
  } catch {
    return DEFAULT_AUDIO_PREFERENCES;
  }
}

export function sanitizeProgress(
  raw: GameProgress | null,
  chapters: Chapter[],
  initialChapterId: string
): { progress: GameProgress; hadValidSave: boolean } {
  const validChapterIds = new Set(chapters.map((c) => c.id));
  const fallbackChapter = chapters.find((c) => c.id === initialChapterId) ?? chapters[0] ?? null;
  const fallbackChapterId = fallbackChapter?.id ?? initialChapterId;
  const fallbackSceneId = fallbackChapter?.scenes[0]?.id ?? '';

  if (
    !raw ||
    typeof raw !== 'object' ||
    typeof raw.schemaVersion !== 'number' ||
    typeof raw.currentChapterId !== 'string'
  ) {
    return {
      hadValidSave: false,
      progress: {
        schemaVersion: SAVE_SCHEMA_VERSION,
        currentChapterId: fallbackChapterId,
        currentSceneId: fallbackSceneId,
        currentDialogueIndex: 0,
        unlockedChapterIds: [fallbackChapterId],
        completedChapterIds: [],
        audioPreferences: DEFAULT_AUDIO_PREFERENCES,
        updatedAt: Date.now(),
      },
    };
  }

  const unlockedSet = new Set<string>([fallbackChapterId]);
  if (Array.isArray(raw.unlockedChapterIds)) {
    for (const id of raw.unlockedChapterIds) {
      if (typeof id === 'string' && validChapterIds.has(id)) {
        unlockedSet.add(id);
      }
    }
  }

  const completedSet = new Set<string>();
  if (Array.isArray(raw.completedChapterIds)) {
    for (const id of raw.completedChapterIds) {
      if (typeof id === 'string' && validChapterIds.has(id)) {
        completedSet.add(id);
        unlockedSet.add(id);
      }
    }
  }

  const targetChapter =
    chapters.find((c) => c.id === raw.currentChapterId && unlockedSet.has(c.id)) ?? fallbackChapter;

  const targetScene =
    targetChapter?.scenes.find((s) => s.id === raw.currentSceneId) ??
    targetChapter?.scenes[0] ??
    null;

  const maxDlg = Math.max(0, (targetScene?.dialogues.length ?? 1) - 1);
  const rawIdx = typeof raw.currentDialogueIndex === 'number' ? raw.currentDialogueIndex : 0;
  const safeDialogueIndex = Number.isFinite(rawIdx)
    ? Math.min(maxDlg, Math.max(0, Math.floor(rawIdx)))
    : 0;

  return {
    hadValidSave: true,
    progress: {
      schemaVersion: SAVE_SCHEMA_VERSION,
      currentChapterId: targetChapter?.id ?? fallbackChapterId,
      currentSceneId: targetScene?.id ?? fallbackSceneId,
      currentDialogueIndex: safeDialogueIndex,
      unlockedChapterIds: Array.from(unlockedSet),
      completedChapterIds: Array.from(completedSet),
      audioPreferences:
        raw.audioPreferences && typeof raw.audioPreferences === 'object'
          ? { ...DEFAULT_AUDIO_PREFERENCES, ...raw.audioPreferences }
          : DEFAULT_AUDIO_PREFERENCES,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    },
  };
}
