import { Howl, Howler } from 'howler';

class AudioManager {
  private bgm: Howl | null = null;
  private bgmSrc: string | null = null;
  private bgmBaseVolume = 0.45;
  private voice: Howl | null = null;
  private typingHowl: Howl | null = null;
  private typingSrc: string | null = null;
  private isDucked = false;
  private unlocked = false;

  unlock() {
    this.unlocked = true;
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
  }

  setMaster(volume: number, muted: boolean) {
    Howler.volume(muted ? 0 : Math.max(0, Math.min(1, volume)));
    Howler.mute(muted);
  }

  setTypingSound(src?: string) {
    if (!src || src === this.typingSrc) return;
    this.typingSrc = src;
    this.typingHowl?.unload();
    this.typingHowl = new Howl({
      src: [src],
      volume: 0.28,
      preload: true,
    });
  }

  playTypingBlip() {
    if (!this.unlocked || !this.typingHowl) return;
    // Slight pitch variation for a softer natural feel
    this.typingHowl.rate(0.95 + Math.random() * 0.12);
    this.typingHowl.play();
  }

  playMusic(src?: string, baseVolume = 0.45) {
    if (!this.unlocked) return;
    if (!src) {
      this.stopMusic();
      return;
    }

    this.bgmBaseVolume = baseVolume;
    if (this.bgmSrc === src && this.bgm) {
      const target = this.isDucked ? baseVolume * 0.28 : baseVolume;
      this.bgm.fade(this.bgm.volume(), target, 500);
      return;
    }

    const oldBgm = this.bgm;
    if (oldBgm) {
      oldBgm.fade(oldBgm.volume(), 0, 700);
      setTimeout(() => oldBgm.unload(), 750);
    }

    this.bgmSrc = src;
    const nextBgm = new Howl({
      src: [src],
      loop: true,
      volume: 0,
      onloaderror: () => {
        // Gracefully ignore missing custom audio files
      },
    });
    this.bgm = nextBgm;
    nextBgm.play();
    const target = this.isDucked ? baseVolume * 0.28 : baseVolume;
    nextBgm.fade(0, target, 900);
  }

  stopMusic() {
    if (!this.bgm) return;
    const current = this.bgm;
    this.bgm = null;
    this.bgmSrc = null;
    current.fade(current.volume(), 0, 500);
    setTimeout(() => current.unload(), 550);
  }

  playVoice(src?: string) {
    this.stopVoice();
    if (!this.unlocked || !src) return;

    this.duckMusic(true);
    const voice = new Howl({
      src: [src],
      volume: 0.95,
      onend: () => {
        if (this.voice === voice) {
          this.voice = null;
          this.duckMusic(false);
        }
      },
      onloaderror: () => {
        this.duckMusic(false);
      },
      onplayerror: () => {
        this.duckMusic(false);
      },
    });
    this.voice = voice;
    voice.play();
  }

  stopVoice() {
    if (this.voice) {
      this.voice.stop();
      this.voice.unload();
      this.voice = null;
    }
    this.duckMusic(false);
  }

  private duckMusic(duck: boolean) {
    this.isDucked = duck;
    if (!this.bgm) return;
    const target = duck ? this.bgmBaseVolume * 0.28 : this.bgmBaseVolume;
    this.bgm.fade(this.bgm.volume(), target, 300);
  }
}

export const audioManager = new AudioManager();
