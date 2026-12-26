import { Howl, Howler } from 'howler';
import { DEFAULT_AUDIO_PREFERENCES } from '../config/constants';
import type { AudioPreferences } from '../types/game';

export type AudioCategory = 'music' | 'voice' | 'ambient' | 'sfx' | 'ui';

interface RetiringTrack {
  howl: Howl;
  timer: number;
}

class AudioEngine {
  private unlocked = false;
  private preferences: AudioPreferences = DEFAULT_AUDIO_PREFERENCES;
  private musicHowl: Howl | null = null;
  private currentMusicSrc: string | null = null;
  private musicVolumeMultiplier = 1;
  private retiringMusic = new Set<RetiringTrack>();

  private ambientHowl: Howl | null = null;
  private currentAmbientSrc: string | null = null;
  private ambientVolumeMultiplier = 1;
  private retiringAmbient = new Set<RetiringTrack>();

  private voiceHowl: Howl | null = null;
  private lastVoiceSrc: string | null = null;
  private isDucked = false;
  private warmedUrls = new Set<string>();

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

  preloadTrack(src: string | null | undefined): void {
    if (!src || this.warmedUrls.has(src)) return;
    this.warmedUrls.add(src);
    if (typeof fetch === 'function') {
      fetch(src).catch(() => {
        this.warmedUrls.delete(src);
      });
    }
  }

  applyPreferences(prefs: AudioPreferences): void {
    this.preferences = prefs;
    Howler.mute(prefs.muted);
    Howler.volume(prefs.muted ? 0 : prefs.masterVolume);

    if (this.musicHowl) {
      this.musicHowl.volume(this.computeTargetMusicVolume());
    }
    if (this.voiceHowl) {
      this.voiceHowl.volume(prefs.voiceVolume);
    }
    if (this.ambientHowl) {
      this.ambientHowl.volume(this.computeTargetAmbientVolume());
    }
  }

  playMusic(src: string, crossfadeMs = 650, sceneVolumeMultiplier = 1): void {
    if (!this.unlocked || !src) return;

    const clampedMultiplier = Math.max(0, Math.min(1.25, sceneVolumeMultiplier));

    // Same track already active: smoothly adjust volume without restarting playback
    if (this.currentMusicSrc === src && this.musicHowl) {
      if (Math.abs(this.musicVolumeMultiplier - clampedMultiplier) > 0.01) {
        this.musicVolumeMultiplier = clampedMultiplier;
        const target = this.computeTargetMusicVolume();
        this.musicHowl.fade(this.musicHowl.volume(), target, Math.max(120, crossfadeMs));
      }
      return;
    }

    if (this.musicHowl) {
      this.retireHowl(this.musicHowl, crossfadeMs, this.retiringMusic);
      this.musicHowl = null;
    }

    this.currentMusicSrc = src;
    this.musicVolumeMultiplier = clampedMultiplier;
    const target = this.computeTargetMusicVolume();

    const next = new Howl({
      src: [src],
      loop: true,
      volume: 0,
      onloaderror: () => {
        if (this.musicHowl === next) {
          this.musicHowl = null;
          this.currentMusicSrc = null;
        }
      },
    });

    this.musicHowl = next;
    next.play();
    next.fade(0, target, Math.max(80, crossfadeMs));
  }

  setMusicVolumeMultiplier(multiplier: number, fadeMs = 450): void {
    const clamped = Math.max(0, Math.min(1.25, multiplier));
    this.musicVolumeMultiplier = clamped;
    if (!this.musicHowl) return;
    this.musicHowl.fade(
      this.musicHowl.volume(),
      this.computeTargetMusicVolume(),
      Math.max(80, fadeMs)
    );
  }

  stopMusic(fadeMs = 400): void {
    const active = this.musicHowl;
    this.musicHowl = null;
    this.currentMusicSrc = null;
    this.musicVolumeMultiplier = 1;
    if (!active) return;
    this.retireHowl(active, fadeMs, this.retiringMusic);
  }

  playAmbient(src: string, crossfadeMs = 950, sceneVolumeMultiplier = 1): void {
    if (!this.unlocked || !src) return;

    const clampedMultiplier = Math.max(0, Math.min(1.25, sceneVolumeMultiplier));

    if (this.currentAmbientSrc === src && this.ambientHowl) {
      if (Math.abs(this.ambientVolumeMultiplier - clampedMultiplier) > 0.01) {
        this.ambientVolumeMultiplier = clampedMultiplier;
        this.ambientHowl.fade(
          this.ambientHowl.volume(),
          this.computeTargetAmbientVolume(),
          Math.max(150, crossfadeMs)
        );
      }
      return;
    }

    if (this.ambientHowl) {
      this.retireHowl(this.ambientHowl, crossfadeMs, this.retiringAmbient);
      this.ambientHowl = null;
    }

    this.currentAmbientSrc = src;
    this.ambientVolumeMultiplier = clampedMultiplier;
    const target = this.computeTargetAmbientVolume();

    const next = new Howl({
      src: [src],
      loop: true,
      volume: 0,
      onloaderror: () => {
        if (this.ambientHowl === next) {
          this.ambientHowl = null;
          this.currentAmbientSrc = null;
        }
      },
    });

    this.ambientHowl = next;
    next.play();
    next.fade(0, target, Math.max(120, crossfadeMs));
  }

  stopAmbient(fadeMs = 600): void {
    const active = this.ambientHowl;
    this.ambientHowl = null;
    this.currentAmbientSrc = null;
    this.ambientVolumeMultiplier = 1;
    if (!active) return;
    this.retireHowl(active, fadeMs, this.retiringAmbient);
  }

  pauseMusic(): void {
    this.musicHowl?.pause();
    this.ambientHowl?.pause();
  }

  resumeMusic(): void {
    if (!this.unlocked) return;
    this.musicHowl?.play();
    this.ambientHowl?.play();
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
      this.musicHowl.unload();
      this.musicHowl = null;
    }
    this.currentMusicSrc = null;
    this.musicVolumeMultiplier = 1;

    if (this.ambientHowl) {
      this.ambientHowl.stop();
      this.ambientHowl.unload();
      this.ambientHowl = null;
    }
    this.currentAmbientSrc = null;
    this.ambientVolumeMultiplier = 1;
  }

  private computeTargetMusicVolume(): number {
    const base = this.preferences.musicVolume * this.musicVolumeMultiplier;
    return this.isDucked ? base * 0.3 : base;
  }

  private computeTargetAmbientVolume(): number {
    return this.preferences.ambientVolume * this.ambientVolumeMultiplier;
  }

  private retireHowl(howl: Howl, fadeMs: number, bucket: Set<RetiringTrack>): void {
    const duration = Math.max(80, fadeMs);
    howl.fade(howl.volume(), 0, duration);
    const entry: RetiringTrack = {
      howl,
      timer: window.setTimeout(() => {
        bucket.delete(entry);
        howl.stop();
        howl.unload();
      }, duration + 80),
    };
    bucket.add(entry);
  }

  private clearRetiring(bucket: Set<RetiringTrack>): void {
    for (const entry of bucket) {
      window.clearTimeout(entry.timer);
      entry.howl.stop();
      entry.howl.unload();
    }
    bucket.clear();
  }

  private setDucking(duck: boolean): void {
    this.isDucked = duck;
    if (!this.musicHowl) return;
    this.musicHowl.fade(this.musicHowl.volume(), this.computeTargetMusicVolume(), 250);
  }
}

export const audioEngine = new AudioEngine();

export function playUiSfx(src: string | null | undefined, category: 'sfx' | 'ui' = 'ui'): void {
  if (src) {
    audioEngine.playOneShot(src, category);
  }
}
