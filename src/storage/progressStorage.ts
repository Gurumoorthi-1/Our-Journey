import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DB_NAME,
  DB_VERSION,
  DEFAULT_AUDIO_PREFERENCES,
  LEGACY_SAVE_ARCHIVE_PREFIX,
  SAVE_SCHEMA_VERSION,
  STORY_ID,
} from '../config/constants';
import type { AudioPreferences, Chapter, GameProgress, MemoryEntry } from '../types/game';
import {
  cloneEmptyRelationshipStats,
  collectValidEndingIds,
  collectValidMemoryIds,
  computeRelationshipStats,
  findDialogueIndexById,
  sanitizeSelectedChoices,
} from '../utils/storyEngine';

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

export function isCurrentStorySave(raw: GameProgress | null): boolean {
  return Boolean(
    raw &&
    typeof raw === 'object' &&
    raw.storyId === STORY_ID &&
    typeof raw.schemaVersion === 'number' &&
    raw.schemaVersion >= 2 &&
    raw.schemaVersion <= SAVE_SCHEMA_VERSION &&
    typeof raw.currentChapterId === 'string'
  );
}

export async function archiveLegacyProgress(raw: GameProgress): Promise<void> {
  try {
    const db = await getDB();
    const safeVersion =
      typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion)
        ? Math.floor(raw.schemaVersion)
        : 0;
    const rawStory =
      typeof raw.storyId === 'string' && raw.storyId.trim().length > 0
        ? raw.storyId.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
        : 'legacy';
    const archiveKey = `${LEGACY_SAVE_ARCHIVE_PREFIX}-v${safeVersion}-${rawStory}`;
    const existing = await db.get('progress', archiveKey);
    if (!existing) {
      await db.put('progress', { ...raw }, archiveKey);
    }
  } catch {
    // Gracefully ignore storage write errors (e.g., private mode quota)
  }
}

export async function saveProgress(progress: GameProgress): Promise<void> {
  try {
    const db = await getDB();
    await db.put(
      'progress',
      {
        ...progress,
        schemaVersion: SAVE_SCHEMA_VERSION,
        storyId: STORY_ID,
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
    storyId: STORY_ID,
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
  initialChapterId: string,
  memories: MemoryEntry[] = []
): { progress: GameProgress; hadValidSave: boolean; isLegacySave: boolean } {
  const validChapterIds = new Set(chapters.map((c) => c.id));
  const validMemoryIds = collectValidMemoryIds(memories);
  const validEndingIds = collectValidEndingIds(chapters);
  const fallbackChapter = chapters.find((c) => c.id === initialChapterId) ?? chapters[0] ?? null;
  const fallbackChapterId = fallbackChapter?.id ?? initialChapterId;
  const fallbackScene = fallbackChapter?.scenes[0] ?? null;
  const fallbackSceneId = fallbackScene?.id ?? '';
  const fallbackDialogueId = fallbackScene?.dialogues[0]?.id;

  const buildFreshProgress = (audioPrefs: AudioPreferences = DEFAULT_AUDIO_PREFERENCES) => ({
    schemaVersion: SAVE_SCHEMA_VERSION,
    storyId: STORY_ID,
    currentChapterId: fallbackChapterId,
    currentSceneId: fallbackSceneId,
    currentDialogueId: fallbackDialogueId,
    currentDialogueIndex: 0,
    unlockedChapterIds: [fallbackChapterId],
    completedChapterIds: [],
    selectedChoices: {},
    relationshipStats: cloneEmptyRelationshipStats(),
    unlockedMemoryIds: [],
    unlockedEndingIds: [],
    activeEndingId: null,
    audioPreferences: audioPrefs,
    updatedAt: Date.now(),
  });

  if (
    !raw ||
    typeof raw !== 'object' ||
    typeof raw.schemaVersion !== 'number' ||
    typeof raw.currentChapterId !== 'string'
  ) {
    return {
      hadValidSave: false,
      isLegacySave: false,
      progress: buildFreshProgress(),
    };
  }

  // Old-story save: preserve audio prefs, start new story fresh at Chapter 1
  if (!isCurrentStorySave(raw)) {
    const preservedAudio =
      raw.audioPreferences && typeof raw.audioPreferences === 'object'
        ? { ...DEFAULT_AUDIO_PREFERENCES, ...raw.audioPreferences }
        : DEFAULT_AUDIO_PREFERENCES;
    return {
      hadValidSave: false,
      isLegacySave: true,
      progress: buildFreshProgress(preservedAudio),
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
  const clampedIdx = Number.isFinite(rawIdx)
    ? Math.min(maxDlg, Math.max(0, Math.floor(rawIdx)))
    : 0;

  // Prefer stable currentDialogueId when restoring branches/endings after refresh
  const matchedDlgIdx =
    typeof raw.currentDialogueId === 'string'
      ? findDialogueIndexById(targetScene, raw.currentDialogueId)
      : -1;
  const safeDialogueIndex = matchedDlgIdx >= 0 ? matchedDlgIdx : clampedIdx;
  const safeDialogueId = targetScene?.dialogues[safeDialogueIndex]?.id ?? fallbackDialogueId;

  const cleanChoices = sanitizeSelectedChoices(raw.selectedChoices, chapters);
  const computedStats = computeRelationshipStats(chapters, cleanChoices);

  const memorySet = new Set<string>();
  if (Array.isArray(raw.unlockedMemoryIds)) {
    for (const id of raw.unlockedMemoryIds) {
      if (typeof id === 'string' && validMemoryIds.has(id)) {
        memorySet.add(id);
      }
    }
  }

  const endingSet = new Set<string>();
  if (Array.isArray(raw.unlockedEndingIds)) {
    for (const id of raw.unlockedEndingIds) {
      if (typeof id === 'string' && validEndingIds.has(id)) {
        endingSet.add(id);
      }
    }
  }

  const rawActiveEnding = typeof raw.activeEndingId === 'string' ? raw.activeEndingId : null;
  const safeActiveEndingId =
    rawActiveEnding && validEndingIds.has(rawActiveEnding) ? rawActiveEnding : null;

  return {
    hadValidSave: true,
    isLegacySave: false,
    progress: {
      schemaVersion: SAVE_SCHEMA_VERSION,
      storyId: STORY_ID,
      currentChapterId: targetChapter?.id ?? fallbackChapterId,
      currentSceneId: targetScene?.id ?? fallbackSceneId,
      currentDialogueId: safeDialogueId,
      currentDialogueIndex: safeDialogueIndex,
      unlockedChapterIds: Array.from(unlockedSet),
      completedChapterIds: Array.from(completedSet),
      selectedChoices: cleanChoices,
      relationshipStats: computedStats,
      unlockedMemoryIds: Array.from(memorySet),
      unlockedEndingIds: Array.from(endingSet),
      activeEndingId: safeActiveEndingId,
      audioPreferences:
        raw.audioPreferences && typeof raw.audioPreferences === 'object'
          ? { ...DEFAULT_AUDIO_PREFERENCES, ...raw.audioPreferences }
          : DEFAULT_AUDIO_PREFERENCES,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    },
  };
}
