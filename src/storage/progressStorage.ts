import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DB_NAME,
  DB_VERSION,
  DEFAULT_AUDIO_PREFERENCES,
  SAVE_SCHEMA_VERSION,
} from '../config/constants';
import type { AudioPreferences, GameProgress } from '../types/game';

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
}

export async function loadProgress(): Promise<GameProgress | null> {
  const db = await getDB();
  const saved = await db.get('progress', PROGRESS_KEY);
  return saved ?? null;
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
  const db = await getDB();
  await db.delete('progress', PROGRESS_KEY);
}

export async function saveAudioPreferences(prefs: AudioPreferences): Promise<void> {
  const db = await getDB();
  await db.put('preferences', prefs, AUDIO_KEY);
}

export async function loadAudioPreferences(): Promise<AudioPreferences> {
  const db = await getDB();
  const prefs = await db.get('preferences', AUDIO_KEY);
  return prefs ?? DEFAULT_AUDIO_PREFERENCES;
}
