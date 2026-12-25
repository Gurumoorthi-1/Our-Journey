import { Howl, Howler } from 'howler';
import { DEFAULT_AUDIO_PREFERENCES } from '../config/constants';
import type { AudioPreferences } from '../types/game';

export type AudioCategory = 'music' | 'voice' | 'ambient' | 'sfx' | 'ui';

class AudioEngine {
  private unlocked = false;
  private preferences: AudioPreferences = DEFAULT_AUDIO_PREFERENCES;
  private musicHowl: Howl | null = null;
  private currentMusicSrc: string | null = null;
  private musicUnloadTimer: number | null = null;
  private ambientHowl: Howl | null = null;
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

  applyPreferences(prefs: AudioPreferences): void {
    this.preferences = prefs;
    Howler.mute(prefs.muted);
    Howler.volume(prefs.muted ? 0 : prefs.masterVolume);

    if (this.musicHowl) {
      const target = this.isDucked ? prefs.musicVolume * 0.3 : prefs.musicVolume;
      this.musicHowl.volume(target);
    }
    if (this.voiceHowl) {
      this.voiceHowl.volume(prefs.voiceVolume);
    }
    if (this.ambientHowl) {
      this.ambientHowl.volume(prefs.ambientVolume);
    }
  }

  playMusic(src: string, crossfadeMs = 600, sceneVolumeMultiplier = 1): void {
    if (!this.unlocked || !src) return;

    // Avoid restarting music unnecessarily when the same track is already active
    if (this.currentMusicSrc === src && this.musicHowl) {
      return;
    }

    if (this.musicUnloadTimer !== null) {
      window.clearTimeout(this.musicUnloadTimer);
      this.musicUnloadTimer = null;
    }

    const previous = this.musicHowl;
    if (previous) {
      previous.fade(previous.volume(), 0, crossfadeMs);
      this.musicUnloadTimer = window.setTimeout(() => {
        previous.stop();
        previous.unload();
        this.musicUnloadTimer = null;
      }, crossfadeMs + 60);
    }

    this.currentMusicSrc = src;
    const baseVolume = this.preferences.musicVolume * sceneVolumeMultiplier;
    const target = this.isDucked ? baseVolume * 0.3 : baseVolume;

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
    next.fade(0, target, crossfadeMs);
  }

  stopMusic(fadeMs = 350): void {
    const active = this.musicHowl;
    if (!active) {
      this.currentMusicSrc = null;
      return;
    }
    this.musicHowl = null;
    this.currentMusicSrc = null;
    active.fade(active.volume(), 0, fadeMs);
    window.setTimeout(() => {
      active.stop();
      active.unload();
    }, fadeMs + 50);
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
    if (this.musicUnloadTimer !== null) {
      window.clearTimeout(this.musicUnloadTimer);
      this.musicUnloadTimer = null;
    }
    if (this.musicHowl) {
      this.musicHowl.stop();
      this.musicHowl.unload();
      this.musicHowl = null;
    }
    this.currentMusicSrc = null;
    if (this.ambientHowl) {
      this.ambientHowl.stop();
      this.ambientHowl.unload();
      this.ambientHowl = null;
    }
  }

  private setDucking(duck: boolean): void {
    this.isDucked = duck;
    if (!this.musicHowl) return;
    const target = duck ? this.preferences.musicVolume * 0.3 : this.preferences.musicVolume;
    this.musicHowl.fade(this.musicHowl.volume(), target, 250);
  }
}

export const audioEngine = new AudioEngine();

export function playUiSfx(src: string | null | undefined, category: 'sfx' | 'ui' = 'ui'): void {
  if (src) {
    audioEngine.playOneShot(src, category);
  }
}
