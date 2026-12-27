import { Howl, Howler } from 'howler';
import { DEFAULT_AUDIO_PREFERENCES } from '../config/constants';
import type { AudioPreferences } from '../types/game';

export type AudioCategory = 'music' | 'voice' | 'ambient' | 'sfx' | 'ui';

interface RetiringTrack {
  src: string;
  howl: Howl;
  soundId: number;
  timer: number;
}

const MAX_CACHED_TRACKS = 10;

class AudioEngine {
  private unlocked = false;
  private preferences: AudioPreferences = DEFAULT_AUDIO_PREFERENCES;

  // Pre-decoded Howl cache (keeps buffers warm in RAM for instant 0ms playback)
  private trackCache = new Map<string, Howl>();
  private cacheOrder: string[] = [];

  private musicHowl: Howl | null = null;
  private musicSoundId: number | null = null;
  private currentMusicSrc: string | null = null;
  private musicVolumeMultiplier = 1;
  private musicRequestNonce = 0;
  private retiringMusic = new Map<string, RetiringTrack>();

  private ambientHowl: Howl | null = null;
  private ambientSoundId: number | null = null;
  private currentAmbientSrc: string | null = null;
  private ambientVolumeMultiplier = 1;
  private ambientRequestNonce = 0;
  private retiringAmbient = new Map<string, RetiringTrack>();

  private voiceHowl: Howl | null = null;
  private lastVoiceSrc: string | null = null;
  private isDucked = false;

  unlock(): void {
    this.unlocked = true;
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getCurrentMusicSrc(): string | null {
    return this.currentMusicSrc;
  }

  getCurrentAmbientSrc(): string | null {
    return this.currentAmbientSrc;
  }

  /**
   * Fetches AND Web Audio decodes a looping track into RAM ahead of time so
   * playback starts instantaneously on scene/chapter entry.
   */
  preloadTrack(src: string | null | undefined): void {
    if (!src) return;
    if (this.trackCache.has(src)) {
      this.touchCache(src);
      return;
    }
    this.getOrCreateCachedHowl(src);
  }

  warmTracks(sources: Array<string | null | undefined>): void {
    for (const src of sources) {
      if (src) {
        this.preloadTrack(src);
      }
    }
  }

  applyPreferences(prefs: AudioPreferences): void {
    this.preferences = prefs;
    Howler.mute(prefs.muted);
    Howler.volume(prefs.muted ? 0 : prefs.masterVolume);

    if (this.musicHowl) {
      const target = this.computeTargetMusicVolume();
      if (this.musicSoundId !== null) {
        this.musicHowl.volume(target, this.musicSoundId);
      } else {
        this.musicHowl.volume(target);
      }
    }
    if (this.voiceHowl) {
      this.voiceHowl.volume(prefs.voiceVolume);
    }
    if (this.ambientHowl) {
      const target = this.computeTargetAmbientVolume();
      if (this.ambientSoundId !== null) {
        this.ambientHowl.volume(target, this.ambientSoundId);
      } else {
        this.ambientHowl.volume(target);
      }
    }
  }

  playMusic(src: string, crossfadeMs = 400, sceneVolumeMultiplier = 1): void {
    if (!this.unlocked || !src) return;

    const clampedMultiplier = Math.max(0, Math.min(1.25, sceneVolumeMultiplier));

    // Same track already active: smoothly adjust volume without restarting playback
    if (this.currentMusicSrc === src && this.musicHowl) {
      if (Math.abs(this.musicVolumeMultiplier - clampedMultiplier) > 0.01) {
        this.musicVolumeMultiplier = clampedMultiplier;
        const target = this.computeTargetMusicVolume();
        if (this.musicSoundId !== null) {
          this.musicHowl.fade(
            this.musicHowl.volume(this.musicSoundId) as number,
            target,
            Math.max(100, crossfadeMs),
            this.musicSoundId
          );
        } else {
          this.musicHowl.fade(this.musicHowl.volume(), target, Math.max(100, crossfadeMs));
        }
      }
      return;
    }

    const hadPrevious = Boolean(this.musicHowl && this.musicSoundId !== null);
    if (this.musicHowl && this.musicSoundId !== null && this.currentMusicSrc) {
      this.retireTrack(
        this.currentMusicSrc,
        this.musicHowl,
        this.musicSoundId,
        crossfadeMs,
        this.retiringMusic
      );
      this.musicHowl = null;
      this.musicSoundId = null;
    }

    // If this track was currently fading out, cancel its pending stop and revive it smoothly
    const retiring = this.retiringMusic.get(src);
    if (retiring) {
      window.clearTimeout(retiring.timer);
      this.retiringMusic.delete(src);
      this.currentMusicSrc = src;
      this.musicHowl = retiring.howl;
      this.musicSoundId = retiring.soundId;
      this.musicVolumeMultiplier = clampedMultiplier;
      this.touchCache(src);
      const target = this.computeTargetMusicVolume();
      const fromVol = retiring.howl.volume(retiring.soundId) as number;
      if (!retiring.howl.playing(retiring.soundId)) {
        retiring.howl.play(retiring.soundId);
      }
      retiring.howl.fade(fromVol, target, Math.max(80, crossfadeMs), retiring.soundId);
      return;
    }

    const requestNonce = ++this.musicRequestNonce;
    const next = this.getOrCreateCachedHowl(src);
    this.touchCache(src);
    this.currentMusicSrc = src;
    this.musicHowl = next;
    this.musicVolumeMultiplier = clampedMultiplier;
    const target = this.computeTargetMusicVolume();

    // When entering from silence, use an ultra-short anti-click ramp so music hits immediately.
    // When crossfading from another track, use the requested crossfade duration.
    const fadeDuration = hadPrevious
      ? Math.max(80, crossfadeMs)
      : Math.min(180, Math.max(60, crossfadeMs));

    const startPlayback = () => {
      if (
        this.musicRequestNonce !== requestNonce ||
        this.currentMusicSrc !== src ||
        this.musicHowl !== next
      ) {
        return;
      }
      next.stop();
      next.seek(0);
      const id = next.play();
      this.musicSoundId = id;
      next.volume(hadPrevious ? 0 : target * 0.35, id);
      next.fade(hadPrevious ? 0 : target * 0.35, target, fadeDuration, id);
    };

    if (next.state() === 'loaded') {
      startPlayback();
    } else {
      // Wait for decode so the fade doesn't silently expire before the first sample plays
      next.once('load', startPlayback);
    }
  }

  setMusicVolumeMultiplier(multiplier: number, fadeMs = 420): void {
    const clamped = Math.max(0, Math.min(1.25, multiplier));
    this.musicVolumeMultiplier = clamped;
    if (!this.musicHowl || this.musicSoundId === null) return;
    const currentVol = this.musicHowl.volume(this.musicSoundId) as number;
    this.musicHowl.fade(
      currentVol,
      this.computeTargetMusicVolume(),
      Math.max(80, fadeMs),
      this.musicSoundId
    );
  }

  stopMusic(fadeMs = 360): void {
    this.musicRequestNonce++;
    const active = this.musicHowl;
    const activeId = this.musicSoundId;
    const activeSrc = this.currentMusicSrc;
    this.musicHowl = null;
    this.musicSoundId = null;
    this.currentMusicSrc = null;
    this.musicVolumeMultiplier = 1;
    if (!active || activeId === null || !activeSrc) return;
    this.retireTrack(activeSrc, active, activeId, fadeMs, this.retiringMusic);
  }

  playAmbient(src: string, crossfadeMs = 700, sceneVolumeMultiplier = 1): void {
    if (!this.unlocked || !src) return;

    const clampedMultiplier = Math.max(0, Math.min(1.25, sceneVolumeMultiplier));

    if (this.currentAmbientSrc === src && this.ambientHowl) {
      if (Math.abs(this.ambientVolumeMultiplier - clampedMultiplier) > 0.01) {
        this.ambientVolumeMultiplier = clampedMultiplier;
        if (this.ambientSoundId !== null) {
          this.ambientHowl.fade(
            this.ambientHowl.volume(this.ambientSoundId) as number,
            this.computeTargetAmbientVolume(),
            Math.max(120, crossfadeMs),
            this.ambientSoundId
          );
        }
      }
      return;
    }

    const hadPrevious = Boolean(this.ambientHowl && this.ambientSoundId !== null);
    if (this.ambientHowl && this.ambientSoundId !== null && this.currentAmbientSrc) {
      this.retireTrack(
        this.currentAmbientSrc,
        this.ambientHowl,
        this.ambientSoundId,
        crossfadeMs,
        this.retiringAmbient
      );
      this.ambientHowl = null;
      this.ambientSoundId = null;
    }

    const retiring = this.retiringAmbient.get(src);
    if (retiring) {
      window.clearTimeout(retiring.timer);
      this.retiringAmbient.delete(src);
      this.currentAmbientSrc = src;
      this.ambientHowl = retiring.howl;
      this.ambientSoundId = retiring.soundId;
      this.ambientVolumeMultiplier = clampedMultiplier;
      this.touchCache(src);
      const fromVol = retiring.howl.volume(retiring.soundId) as number;
      if (!retiring.howl.playing(retiring.soundId)) {
        retiring.howl.play(retiring.soundId);
      }
      retiring.howl.fade(
        fromVol,
        this.computeTargetAmbientVolume(),
        Math.max(100, crossfadeMs),
        retiring.soundId
      );
      return;
    }

    const requestNonce = ++this.ambientRequestNonce;
    const next = this.getOrCreateCachedHowl(src);
    this.touchCache(src);
    this.currentAmbientSrc = src;
    this.ambientHowl = next;
    this.ambientVolumeMultiplier = clampedMultiplier;
    const target = this.computeTargetAmbientVolume();
    const fadeDuration = hadPrevious ? Math.max(120, crossfadeMs) : Math.min(350, crossfadeMs);

    const startPlayback = () => {
      if (
        this.ambientRequestNonce !== requestNonce ||
        this.currentAmbientSrc !== src ||
        this.ambientHowl !== next
      ) {
        return;
      }
      next.stop();
      next.seek(0);
      const id = next.play();
      this.ambientSoundId = id;
      next.volume(0, id);
      next.fade(0, target, fadeDuration, id);
    };

    if (next.state() === 'loaded') {
      startPlayback();
    } else {
      next.once('load', startPlayback);
    }
  }

  stopAmbient(fadeMs = 500): void {
    this.ambientRequestNonce++;
    const active = this.ambientHowl;
    const activeId = this.ambientSoundId;
    const activeSrc = this.currentAmbientSrc;
    this.ambientHowl = null;
    this.ambientSoundId = null;
    this.currentAmbientSrc = null;
    this.ambientVolumeMultiplier = 1;
    if (!active || activeId === null || !activeSrc) return;
    this.retireTrack(activeSrc, active, activeId, fadeMs, this.retiringAmbient);
  }

  pauseMusic(): void {
    if (this.musicHowl && this.musicSoundId !== null) {
      this.musicHowl.pause(this.musicSoundId);
    }
    if (this.ambientHowl && this.ambientSoundId !== null) {
      this.ambientHowl.pause(this.ambientSoundId);
    }
  }

  resumeMusic(): void {
    if (!this.unlocked) return;
    if (this.musicHowl && this.musicSoundId !== null) {
      this.musicHowl.play(this.musicSoundId);
    }
    if (this.ambientHowl && this.ambientSoundId !== null) {
      this.ambientHowl.play(this.ambientSoundId);
    }
  }

  playVoice(src: string): void {
    if (!this.unlocked || !src) return;
    this.stopVoice();
    this.lastVoiceSrc = src;
    this.setDucking(true);

    const voice = new Howl({
      src: [src],
      volume: this.preferences.voiceVolume,
      onend: () => {
        if (this.voiceHowl === voice) {
          this.voiceHowl = null;
          this.setDucking(false);
        }
        voice.unload();
      },
      onloaderror: () => {
        if (this.voiceHowl === voice) {
          this.voiceHowl = null;
          this.setDucking(false);
        }
        voice.unload();
      },
      onplayerror: () => {
        if (this.voiceHowl === voice) {
          this.voiceHowl = null;
          this.setDucking(false);
        }
        voice.unload();
      },
    });

    this.voiceHowl = voice;
    voice.play();
  }

  replayLastVoice(): void {
    if (this.lastVoiceSrc) {
      this.playVoice(this.lastVoiceSrc);
    }
  }

  stopVoice(): void {
    if (this.voiceHowl) {
      this.voiceHowl.stop();
      this.voiceHowl.unload();
      this.voiceHowl = null;
    }
    this.setDucking(false);
  }

  playOneShot(src: string, category: Extract<AudioCategory, 'sfx' | 'ui'>): void {
    if (!this.unlocked || !src) return;
    const volume =
      category === 'ui' ? this.preferences.sfxVolume * 0.8 : this.preferences.sfxVolume;
    const sound = new Howl({
      src: [src],
      volume,
      onend: () => sound.unload(),
      onloaderror: () => sound.unload(),
      onplayerror: () => sound.unload(),
    });
    sound.play();
  }

  cleanupSceneAudio(): void {
    this.stopVoice();
    this.lastVoiceSrc = null;
    this.clearRetiring(this.retiringMusic);
    this.clearRetiring(this.retiringAmbient);

    if (this.musicHowl) {
      this.musicHowl.stop();
      this.musicHowl = null;
    }
    this.musicSoundId = null;
    this.currentMusicSrc = null;
    this.musicVolumeMultiplier = 1;

    if (this.ambientHowl) {
      this.ambientHowl.stop();
      this.ambientHowl = null;
    }
    this.ambientSoundId = null;
    this.currentAmbientSrc = null;
    this.ambientVolumeMultiplier = 1;
  }

  private getOrCreateCachedHowl(src: string): Howl {
    const existing = this.trackCache.get(src);
    if (existing) {
      return existing;
    }

    const howl = new Howl({
      src: [src],
      loop: true,
      preload: true,
      volume: 0,
      onloaderror: () => {
        // Evict failed entries so a transient network hiccup can retry later
        if (this.trackCache.get(src) === howl) {
          this.trackCache.delete(src);
          this.cacheOrder = this.cacheOrder.filter((k) => k !== src);
        }
        if (this.musicHowl === howl) {
          this.musicHowl = null;
          this.musicSoundId = null;
          this.currentMusicSrc = null;
        }
        if (this.ambientHowl === howl) {
          this.ambientHowl = null;
          this.ambientSoundId = null;
          this.currentAmbientSrc = null;
        }
      },
    });

    this.trackCache.set(src, howl);
    this.cacheOrder.push(src);
    this.evictIfNeeded();
    return howl;
  }

  private touchCache(src: string): void {
    const idx = this.cacheOrder.indexOf(src);
    if (idx >= 0) {
      this.cacheOrder.splice(idx, 1);
      this.cacheOrder.push(src);
    }
  }

  private evictIfNeeded(): void {
    while (this.cacheOrder.length > MAX_CACHED_TRACKS) {
      const oldestIdx = this.cacheOrder.findIndex(
        (key) =>
          key !== this.currentMusicSrc &&
          key !== this.currentAmbientSrc &&
          !this.retiringMusic.has(key) &&
          !this.retiringAmbient.has(key)
      );
      if (oldestIdx < 0) break;
      const [evictKey] = this.cacheOrder.splice(oldestIdx, 1);
      const howl = this.trackCache.get(evictKey);
      this.trackCache.delete(evictKey);
      howl?.unload();
    }
  }

  private computeTargetMusicVolume(): number {
    const base = this.preferences.musicVolume * this.musicVolumeMultiplier;
    return this.isDucked ? base * 0.3 : base;
  }

  private computeTargetAmbientVolume(): number {
    return this.preferences.ambientVolume * this.ambientVolumeMultiplier;
  }

  private retireTrack(
    src: string,
    howl: Howl,
    soundId: number,
    fadeMs: number,
    bucket: Map<string, RetiringTrack>
  ): void {
    const existing = bucket.get(src);
    if (existing) {
      window.clearTimeout(existing.timer);
      bucket.delete(src);
    }

    const duration = Math.max(80, fadeMs);
    const currentVol = howl.volume(soundId) as number;
    howl.fade(currentVol, 0, duration, soundId);
    const entry: RetiringTrack = {
      src,
      howl,
      soundId,
      timer: window.setTimeout(() => {
        if (bucket.get(src) === entry) {
          bucket.delete(src);
        }
        // Stop playback while keeping the decoded Howl warm in trackCache!
        howl.stop(soundId);
      }, duration + 60),
    };
    bucket.set(src, entry);
  }

  private clearRetiring(bucket: Map<string, RetiringTrack>): void {
    for (const entry of bucket.values()) {
      window.clearTimeout(entry.timer);
      entry.howl.stop(entry.soundId);
    }
    bucket.clear();
  }

  private setDucking(duck: boolean): void {
    this.isDucked = duck;
    if (!this.musicHowl || this.musicSoundId === null) return;
    const currentVol = this.musicHowl.volume(this.musicSoundId) as number;
    this.musicHowl.fade(currentVol, this.computeTargetMusicVolume(), 250, this.musicSoundId);
  }
}

export const audioEngine = new AudioEngine();

export function playUiSfx(src: string | null | undefined, category: 'sfx' | 'ui' = 'ui'): void {
  if (src) {
    audioEngine.playOneShot(src, category);
  }
}
