import type { AudioPreferences } from '../types/game';

export const SAVE_SCHEMA_VERSION = 3;
export const STORY_ID = '9th-to-forever';
export const LEGACY_SAVE_ARCHIVE_PREFIX = 'archive-legacy-save';
export const DB_NAME = 'ownstory-vn-db';
export const DB_VERSION = 1;

export const RENDER_LAYERS = {
  BACKGROUND: 'background',
  ENVIRONMENT: 'environment',
  CHARACTERS: 'characters',
  HIGHLIGHT: 'highlight',
  CINEMATIC: 'cinematic',
} as const;

export const DEFAULT_AUDIO_PREFERENCES: AudioPreferences = {
  masterVolume: 0.8,
  musicVolume: 0.55,
  voiceVolume: 0.95,
  ambientVolume: 0.45,
  sfxVolume: 0.75,
  muted: false,
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
