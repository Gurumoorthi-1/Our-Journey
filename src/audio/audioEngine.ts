import { Howl, Howler } from 'howler';
import { DEFAULT_AUDIO_PREFERENCES } from '../config/constants';
import type { AudioPreferences } from '../types/game';

export type AudioCategory = 'music' | 'voice' | 'ambient' | 'sfx' | 'ui';

class AudioEngine {
  private unlocked = false;
  private preferences: AudioPreferences = DEFAULT_AUDIO_PREFERENCES;
  private musicHowl: Howl | null = null;
  private ambientHowl: Howl | null = null;
  private voiceHowl: Howl | null = null;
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

  applyPreferences(prefs: AudioPreferences): void {
    this.preferences = prefs;
    Howler.mute(prefs.muted);
    Howler.volume(prefs.muted ? 0 : prefs.masterVolume);

    if (this.musicHowl) {
      const target = this.isDucked ? prefs.musicVolume * 0.3 : prefs.musicVolume;
      this.musicHowl.volume(target);
    }
    if (this.ambientHowl) {
      this.ambientHowl.volume(prefs.ambientVolume);
    }
  }

  playMusic(src: string, crossfadeMs = 600): void {
    if (!this.unlocked) return;
    const previous = this.musicHowl;
    if (previous) {
      previous.fade(previous.volume(), 0, crossfadeMs);
      window.setTimeout(() => previous.unload(), crossfadeMs + 50);
    }

    const next = new Howl({
      src: [src],
      loop: true,
      volume: 0,
    });
    this.musicHowl = next;
    next.play();
    const target = this.isDucked
      ? this.preferences.musicVolume * 0.3
      : this.preferences.musicVolume;
    next.fade(0, target, crossfadeMs);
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
    if (!this.unlocked) return;
    this.stopVoice();
    this.setDucking(true);

    const voice = new Howl({
      src: [src],
      volume: this.preferences.voiceVolume,
      onend: () => {
        if (this.voiceHowl === voice) {
          this.voiceHowl = null;
          this.setDucking(false);
        }
      },
      onloaderror: () => this.setDucking(false),
    });
    this.voiceHowl = voice;
    voice.play();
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
    if (!this.unlocked) return;
    const volume =
      category === 'ui' ? this.preferences.sfxVolume * 0.8 : this.preferences.sfxVolume;
    const sound = new Howl({
      src: [src],
      volume,
      onend: () => sound.unload(),
    });
    sound.play();
  }

  cleanupSceneAudio(): void {
    this.stopVoice();
    if (this.musicHowl) {
      this.musicHowl.stop();
      this.musicHowl.unload();
      this.musicHowl = null;
    }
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
