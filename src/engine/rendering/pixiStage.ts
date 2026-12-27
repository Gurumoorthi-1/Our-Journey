import gsap from 'gsap';
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { RENDER_LAYERS, prefersReducedMotion } from '../../config/constants';
import type {
  AssetRegistry,
  BackgroundMood,
  CharacterId,
  CharacterPosition,
  GameConfig,
  MusicCategory,
  Scene,
  SceneCharacterPlacement,
} from '../../types/game';
import {
  resolveBackgroundPath,
  resolveBackgroundPathById,
  resolveCharacterFallbackPath,
  resolveCharacterPlacement,
  resolveCharacterSpritePath,
} from '../../utils/storyLoader';

export interface StageLayers {
  root: Container;
  background: Container;
  environment: Container;
  characters: Container;
  highlight: Container;
  cinematic: Container;
}

interface CharacterNode {
  id: Exclude<CharacterId, 'narrator'>;
  container: Container;
  sprite: Sprite;
  placement: SceneCharacterPlacement;
  resolvedPosition: Required<CharacterPosition>;
  currentSpritePath: string | null;
  currentExpression: string;
}

/**
 * PixiJS v8 2D stage manager with 5 layered containers:
 * background -> environment -> characters -> highlight -> cinematic.
 * Manages responsive aspect-ratio scaling, expression swaps, speaker highlighting,
 * entrance animations, and smooth fade transitions.
 */
export class PixiStageManager {
  private app: Application | null = null;
  private layers: StageLayers | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private textureCache = new Map<string, Texture>();
  private backgroundSprite: Sprite | null = null;
  private outgoingBackgroundSprite: Sprite | null = null;
  private backgroundFallback: Graphics | null = null;
  private currentBackgroundPath: string | null = null;
  private currentBackgroundFocal = { x: 0.5, y: 0.5 };
  private currentMood: BackgroundMood = 'default';
  private lastAtmosphereMusicMood: MusicCategory | undefined = undefined;
  private moodOverlay: Graphics | null = null;
  private vignetteOverlay: Graphics | null = null;
  private fadeOverlay: Graphics | null = null;
  private speakerGlow: Graphics | null = null;
  private atmosphereLayer: Container | null = null;
  private characterNodes = new Map<Exclude<CharacterId, 'narrator'>, CharacterNode>();
  private activeTweens: gsap.core.Tween[] = [];
  private ambientTweens: gsap.core.Tween[] = [];
  private bgSwapCounter = 0;
  private activeSpeaker: CharacterId | null = null;
  private choiceActive = false;
  private onViewportResize: ((width: number, height: number) => void) | null = null;

  async init(
    hostElement: HTMLElement,
    onResize?: (width: number, height: number) => void
  ): Promise<StageLayers | null> {
    this.destroyed = false;
    this.onViewportResize = onResize ?? null;

    const app = new Application();
    await app.init({
      resizeTo: hostElement,
      backgroundColor: 0x0b0b12,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return null;
    }

    app.canvas.style.position = 'absolute';
    app.canvas.style.inset = '0';
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    hostElement.replaceChildren(app.canvas);

    const root = new Container();
    root.label = 'camera-root';

    const background = new Container();
    background.label = RENDER_LAYERS.BACKGROUND;

    const environment = new Container();
    environment.label = RENDER_LAYERS.ENVIRONMENT;

    const characters = new Container();
    characters.label = RENDER_LAYERS.CHARACTERS;
    characters.sortableChildren = true;

    const highlight = new Container();
    highlight.label = RENDER_LAYERS.HIGHLIGHT;

    const cinematic = new Container();
    cinematic.label = RENDER_LAYERS.CINEMATIC;

    root.addChild(background, environment, characters, highlight);
    app.stage.addChild(root, cinematic);

    this.app = app;
    this.layers = { root, background, environment, characters, highlight, cinematic };

    this.initOverlays();
    this.syncRootPivot();

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(hostElement);

    return this.layers;
  }

  getViewportSize(): { width: number; height: number } {
    if (!this.app) return { width: 1280, height: 720 };
    return {
      width: Math.max(1, this.app.screen.width),
      height: Math.max(1, this.app.screen.height),
    };
  }

  getLayers(): StageLayers | null {
    return this.layers;
  }

  /**
   * Returns current stage-space focus coordinates for each visible character
   * (x = horizontal center, y = upper-chest/face anchor) for character-aware camera framing.
   */
  getCharacterFocusMap(): Partial<
    Record<Exclude<CharacterId, 'narrator'>, { x: number; y: number; height: number }>
  > {
    const map: Partial<
      Record<Exclude<CharacterId, 'narrator'>, { x: number; y: number; height: number }>
    > = {};
    for (const [id, node] of this.characterNodes.entries()) {
      const spriteHeight = Math.max(1, node.sprite.texture.height * Math.abs(node.sprite.scale.y));
      // Character anchor is bottom-center (0.5, 1); face/eyes sit around 74% up from feet
      map[id] = {
        x: node.container.x,
        y: node.container.y - spriteHeight * 0.72,
        height: spriteHeight,
      };
    }
    return map;
  }

  private initOverlays(): void {
    if (!this.layers) return;

    const glow = new Graphics();
    glow.alpha = 0;
    this.layers.highlight.addChild(glow);
    this.speakerGlow = glow;

    const moodOverlay = new Graphics();
    moodOverlay.alpha = 0;
    this.layers.environment.addChild(moodOverlay);
    this.moodOverlay = moodOverlay;

    const vignette = new Graphics();
    this.layers.environment.addChild(vignette);
    this.vignetteOverlay = vignette;

    const atmosphere = new Container();
    atmosphere.label = 'atmosphere-motes';
    this.layers.environment.addChild(atmosphere);
    this.atmosphereLayer = atmosphere;

    const fade = new Graphics();
    fade.alpha = 0;
    this.layers.cinematic.addChild(fade);
    this.fadeOverlay = fade;

    this.redrawOverlays();
  }

  private syncRootPivot(): void {
    if (!this.layers || !this.app) return;
    const { width, height } = this.getViewportSize();
    this.layers.root.pivot.set(width / 2, height / 2);
    this.layers.root.position.set(width / 2, height / 2);
  }

  private redrawOverlays(): void {
    const { width, height } = this.getViewportSize();

    if (this.vignetteOverlay) {
      this.vignetteOverlay.clear();
      // Smooth multi-stop feathered top/bottom framing (avoids hard horizontal seams on tall mobile viewports)
      const steps = 14;
      const topHeight = height * 0.16;
      const topStepH = topHeight / steps;
      for (let i = 0; i < steps; i++) {
        const t = 1 - i / steps;
        this.vignetteOverlay
          .rect(0, i * topStepH, width, topStepH + 0.5)
          .fill({ color: 0x0b0b12, alpha: 0.22 * t * t });
      }
      const bottomHeight = height * 0.24;
      const bottomStartY = height - bottomHeight;
      const bottomStepH = bottomHeight / steps;
      for (let i = 0; i < steps; i++) {
        const t = (i + 1) / steps;
        this.vignetteOverlay
          .rect(0, bottomStartY + i * bottomStepH, width, bottomStepH + 0.5)
          .fill({ color: 0x0b0b12, alpha: 0.34 * t * t });
      }
    }

    if (this.moodOverlay) {
      this.drawMoodOverlay(this.currentMood);
    }

    if (this.fadeOverlay) {
      this.fadeOverlay.clear();
      this.fadeOverlay.rect(0, 0, width, height).fill({ color: 0x09080f, alpha: 1 });
    }

    if (this.speakerGlow) {
      this.speakerGlow.clear();
      // Multi-stop feathered glow so there is no sharp circular/oval border
      const rx = Math.min(240, width * 0.25);
      const ry = Math.min(320, height * 0.42);
      const stops = [
        { scale: 1.0, alpha: 0.014 },
        { scale: 0.85, alpha: 0.016 },
        { scale: 0.7, alpha: 0.018 },
        { scale: 0.55, alpha: 0.02 },
        { scale: 0.4, alpha: 0.022 },
        { scale: 0.25, alpha: 0.024 },
      ];
      for (const stop of stops) {
        this.speakerGlow
          .ellipse(0, 0, rx * stop.scale, ry * stop.scale)
          .fill({ color: 0xffe6d0, alpha: stop.alpha });
      }
    }
  }

  private handleResize(): void {
    if (!this.app || !this.layers) return;
    this.app.resize();
    this.syncRootPivot();
    this.redrawOverlays();
    this.layoutBackground();
    this.layoutCharacters();
    if (this.currentMood === 'rainy-melancholy') {
      this.setAtmosphere(this.lastAtmosphereMusicMood, this.currentMood);
    }
    const { width, height } = this.getViewportSize();
    this.onViewportResize?.(width, height);
  }

  private async loadTextureSafe(url: string): Promise<Texture | null> {
    if (!url) return null;
    const cached = this.textureCache.get(url);
    if (cached) return cached;

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          if (url.toLowerCase().endsWith('.svg')) {
            const w = img.naturalWidth || img.width || 1600;
            const h = img.naturalHeight || img.height || 900;
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            const texture = Texture.from(canvas);
            this.textureCache.set(url, texture);
            resolve(texture);
          } else {
            const texture = Texture.from(img);
            this.textureCache.set(url, texture);
            resolve(texture);
          }
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private getMoodStyle(mood: BackgroundMood): { color: number; alpha: number } {
    switch (mood) {
      case 'warm-golden':
        return { color: 0xf6a96c, alpha: 0.18 };
      case 'cool-tense':
        return { color: 0x26384e, alpha: 0.26 };
      case 'cool-muted':
        return { color: 0x3b485e, alpha: 0.18 };
      case 'rainy-melancholy':
        return { color: 0x1a2844, alpha: 0.32 };
      case 'twilight-hope':
        return { color: 0x5c4778, alpha: 0.22 };
      case 'blue-hour':
        return { color: 0x213158, alpha: 0.25 };
      case 'cool-melancholy':
        return { color: 0x18233d, alpha: 0.34 };
      case 'starlit-romantic':
        return { color: 0x2a1f4a, alpha: 0.2 };
      case 'lavender-dream':
        return { color: 0x7a5085, alpha: 0.18 };
      default:
        return { color: 0x000000, alpha: 0 };
    }
  }

  private drawMoodOverlay(mood: BackgroundMood): void {
    if (!this.moodOverlay) return;
    const { width, height } = this.getViewportSize();
    const { color, alpha } = this.getMoodStyle(mood);
    this.moodOverlay.clear();
    this.moodOverlay.rect(0, 0, width, height).fill({ color, alpha: 1 });
    // Store target opacity without jumping if currently animating
    if (!gsap.isTweening(this.moodOverlay)) {
      this.moodOverlay.alpha = alpha;
    }
  }

  setMoodOverlay(mood: BackgroundMood = 'default', durationMs = 650): void {
    if (!this.moodOverlay) return;
    const changed = this.currentMood !== mood;
    this.currentMood = mood;
    const { width, height } = this.getViewportSize();
    const { color, alpha } = this.getMoodStyle(mood);

    gsap.killTweensOf(this.moodOverlay, 'alpha');
    this.moodOverlay.clear();
    this.moodOverlay.rect(0, 0, width, height).fill({ color, alpha: 1 });

    const duration = prefersReducedMotion() ? 0 : Math.max(0.1, durationMs / 1000);
    if (duration === 0) {
      this.moodOverlay.alpha = alpha;
    } else {
      this.trackTween(
        gsap.to(this.moodOverlay, {
          alpha,
          duration,
          ease: 'sine.inOut',
        })
      );
    }

    if (changed) {
      this.setAtmosphere(undefined, mood);
    }
  }

  async loadScene(
    scene: Scene,
    config: GameConfig,
    registry?: AssetRegistry | null,
    override?: {
      backgroundId?: string;
      backgroundAssetPath?: string;
      backgroundMood?: BackgroundMood;
    }
  ): Promise<void> {
    if (!this.layers) return;
    this.killCharacterTweens();
    this.killAmbientTweens();

    const bgId = override?.backgroundId ?? scene.backgroundId;
    const bgAssetMeta = bgId ? registry?.backgrounds[bgId] : undefined;
    this.currentBackgroundFocal = {
      x: scene.mobileFocalX ?? bgAssetMeta?.mobileFocalX ?? 0.5,
      y: scene.mobileFocalY ?? bgAssetMeta?.mobileFocalY ?? 0.5,
    };

    const bgPath =
      (override?.backgroundId
        ? resolveBackgroundPathById(override.backgroundId, registry)
        : null) ??
      override?.backgroundAssetPath ??
      resolveBackgroundPath(scene, registry);
    await this.setBackground(bgPath, registry?.fallbacks?.background, 0);
    const mood = override?.backgroundMood ?? scene.backgroundMood ?? 'default';
    this.currentMood = mood;
    this.lastAtmosphereMusicMood = scene.audio?.musicCategory;
    this.drawMoodOverlay(mood);
    if (this.moodOverlay) {
      this.moodOverlay.alpha = this.getMoodStyle(mood).alpha;
    }
    await this.setCharacters(scene.characters, config, registry);
    this.setAtmosphere(scene.audio?.musicCategory, mood);
  }

  async crossfadeBackground(
    assetPath: string,
    durationMs = 650,
    fallbackPath?: string,
    focal?: { x?: number; y?: number }
  ): Promise<void> {
    if (focal) {
      this.currentBackgroundFocal = {
        x: focal.x ?? 0.5,
        y: focal.y ?? 0.5,
      };
    }
    await this.setBackground(assetPath, fallbackPath, durationMs);
  }

  private setAtmosphere(musicMood?: MusicCategory, bgMood?: BackgroundMood): void {
    if (!this.atmosphereLayer) return;
    if (musicMood !== undefined) {
      this.lastAtmosphereMusicMood = musicMood;
    }
    this.killAmbientTweens();
    this.atmosphereLayer.mask = null;
    this.atmosphereLayer.removeChildren().forEach((c) => c.destroy());

    if (prefersReducedMotion()) return;

    const effectiveBgMood = bgMood ?? this.currentMood;
    const isRain = effectiveBgMood === 'rainy-melancholy';
    const isWarm =
      effectiveBgMood === 'warm-golden' ||
      effectiveBgMood === 'lavender-dream' ||
      musicMood === 'romantic' ||
      musicMood === 'first-spark' ||
      musicMood === 'midnight-promise' ||
      musicMood === 'forever-finale' ||
      musicMood === 'cinematic';
    const isCool =
      effectiveBgMood === 'blue-hour' ||
      effectiveBgMood === 'cool-melancholy' ||
      effectiveBgMood === 'cool-tense' ||
      effectiveBgMood === 'starlit-romantic' ||
      musicMood === 'emotional' ||
      musicMood === 'lockdown-rain' ||
      musicMood === 'unspoken-ache';

    if (!isRain && !isWarm && !isCool) return;

    const { width, height } = this.getViewportSize();

    if (isRain) {
      const isIndoorWindowScene = Boolean(
        this.currentBackgroundPath?.includes('ch02-lockdown-study-room')
      );
      if (isIndoorWindowScene) {
        // Clip rain strictly to the exterior window panes on the right so it never rains inside the room
        let winX = width * 0.62;
        let winY = height * 0.14;
        let winW = width * 0.34;
        let winH = height * 0.4;
        if (this.backgroundSprite?.texture) {
          const dispW = this.backgroundSprite.texture.width * this.backgroundSprite.scale.x;
          const dispH = this.backgroundSprite.texture.height * this.backgroundSprite.scale.y;
          const bgLeft = this.backgroundSprite.x - dispW / 2;
          const bgTop = this.backgroundSprite.y - dispH / 2;
          winX = bgLeft + dispW * 0.62;
          winY = bgTop + dispH * 0.14;
          winW = dispW * 0.34;
          winH = dispH * 0.4;
        }

        const windowMask = new Graphics();
        windowMask.rect(winX, winY, winW, winH).fill({ color: 0xffffff, alpha: 1 });
        this.atmosphereLayer.addChild(windowMask);
        this.atmosphereLayer.mask = windowMask;

        const dropCount = 24;
        for (let i = 0; i < dropCount; i++) {
          const drop = new Graphics();
          const len = 14 + (i % 4) * 7;
          drop.moveTo(0, 0).lineTo(-3, len).stroke({ color: 0xc2d8f2, width: 1.15, alpha: 0.42 });
          const startX = winX + ((i + 0.35) / dropCount) * winW;
          const startY = winY - 24 - ((i * 37) % Math.max(80, winH * 0.6));
          drop.position.set(startX, startY);
          this.atmosphereLayer.addChild(drop);

          this.ambientTweens.push(
            gsap.to(drop, {
              y: winY + winH + 24,
              x: startX - 18,
              duration: 0.95 + (i % 5) * 0.16,
              repeat: -1,
              ease: 'none',
              delay: (i % 7) * 0.14,
            })
          );
        }
        return;
      }

      // Outdoor rain streaks
      const dropCount = 26;
      for (let i = 0; i < dropCount; i++) {
        const drop = new Graphics();
        const len = 18 + (i % 4) * 9;
        drop.moveTo(0, 0).lineTo(-3, len).stroke({ color: 0xc2d8f2, width: 1.1, alpha: 0.28 });
        const startX = ((i + 0.3) / dropCount) * width;
        const startY = -((i * 53) % Math.max(200, height));
        drop.position.set(startX, startY);
        this.atmosphereLayer.addChild(drop);

        this.ambientTweens.push(
          gsap.to(drop, {
            y: height + 60,
            x: startX - 24,
            duration: 1.3 + (i % 5) * 0.22,
            repeat: -1,
            ease: 'none',
            delay: (i % 7) * 0.18,
          })
        );
      }
      return;
    }

    const count = 14;
    const color = isWarm ? 0xffe4c4 : 0xb8d4f0;
    const maxAlpha = isWarm ? 0.25 : 0.17;

    for (let i = 0; i < count; i++) {
      const mote = new Graphics();
      const radius = 1.8 + (i % 3) * 1.4;
      mote.circle(0, 0, radius).fill({ color, alpha: maxAlpha });
      const startX = ((i + 0.5) / count) * width;
      const startY = height * (0.16 + ((i * 37) % 64) / 100);
      mote.position.set(startX, startY);
      mote.alpha = 0.2;
      this.atmosphereLayer.addChild(mote);

      this.ambientTweens.push(
        gsap.to(mote, {
          y: startY - (16 + (i % 4) * 9),
          x: startX + (i % 2 === 0 ? 12 : -12),
          alpha: 0.78,
          duration: 3.1 + (i % 4) * 0.7,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
          delay: (i % 5) * 0.32,
        })
      );
    }
  }

  private async setBackground(
    assetPath: string,
    fallbackPath?: string,
    crossfadeMs = 0
  ): Promise<void> {
    if (!this.layers) return;
    if (this.currentBackgroundPath === assetPath && this.backgroundSprite) {
      return;
    }

    const swapId = ++this.bgSwapCounter;
    let texture = await this.loadTextureSafe(assetPath);
    let resolvedPath = assetPath;
    if (!texture && fallbackPath && fallbackPath !== assetPath) {
      texture = await this.loadTextureSafe(fallbackPath);
      if (texture) resolvedPath = fallbackPath;
    }
    if (!this.layers || swapId !== this.bgSwapCounter) return;

    if (this.outgoingBackgroundSprite) {
      gsap.killTweensOf(this.outgoingBackgroundSprite, 'alpha');
      this.layers.background.removeChild(this.outgoingBackgroundSprite);
      this.outgoingBackgroundSprite.destroy();
      this.outgoingBackgroundSprite = null;
    }

    if (this.backgroundFallback) {
      this.layers.background.removeChild(this.backgroundFallback);
      this.backgroundFallback.destroy();
      this.backgroundFallback = null;
    }

    if (texture) {
      const nextSprite = new Sprite(texture);
      nextSprite.anchor.set(0.5);
      const shouldFade =
        crossfadeMs > 0 && Boolean(this.backgroundSprite) && !prefersReducedMotion();

      if (shouldFade && this.backgroundSprite) {
        const previous = this.backgroundSprite;
        this.outgoingBackgroundSprite = previous;
        nextSprite.alpha = 0;
        this.layers.background.addChild(nextSprite);
        this.backgroundSprite = nextSprite;
        this.currentBackgroundPath = resolvedPath;
        this.layoutBackground();

        await new Promise<void>((resolve) => {
          this.trackTween(
            gsap.to(nextSprite, {
              alpha: 1,
              duration: Math.max(0.15, crossfadeMs / 1000),
              ease: 'power2.inOut',
              onComplete: () => {
                if (this.outgoingBackgroundSprite === previous) {
                  this.layers?.background.removeChild(previous);
                  previous.destroy();
                  this.outgoingBackgroundSprite = null;
                }
                resolve();
              },
            })
          );
        });
      } else {
        if (this.backgroundSprite) {
          this.layers.background.removeChild(this.backgroundSprite);
          this.backgroundSprite.destroy();
        }
        this.layers.background.addChild(nextSprite);
        this.backgroundSprite = nextSprite;
        this.currentBackgroundPath = resolvedPath;
        this.layoutBackground();
      }
    } else {
      if (this.backgroundSprite) {
        this.layers.background.removeChild(this.backgroundSprite);
        this.backgroundSprite.destroy();
        this.backgroundSprite = null;
      }
      this.currentBackgroundPath = null;
      const fallback = new Graphics();
      const { width, height } = this.getViewportSize();
      fallback.rect(0, 0, width, height).fill({ color: 0x1a1726 });
      this.layers.background.addChild(fallback);
      this.backgroundFallback = fallback;
    }
  }

  private fitBackgroundSprite(sprite: Sprite | null): void {
    if (!sprite || !sprite.texture) return;
    const { width, height } = this.getViewportSize();
    const texW = Math.max(1, sprite.texture.width);
    const texH = Math.max(1, sprite.texture.height);
    // Slight 1.10x overscan prevents edge gaps during camera pan/zoom while preserving aspect ratio
    const scale = Math.max(width / texW, height / texH) * 1.1;
    sprite.scale.set(scale);

    const dispW = texW * scale;
    const dispH = texH * scale;
    const isPortrait = height > width;
    const focalX = isPortrait ? this.currentBackgroundFocal.x : 0.5;
    const focalY = isPortrait ? this.currentBackgroundFocal.y : 0.5;

    // Position the focal point near screen center while clamping strictly so no empty edges show
    const desiredX = width / 2 - (focalX - 0.5) * dispW;
    const desiredY = height / 2 - (focalY - 0.5) * dispH;
    const minX = width - dispW / 2;
    const maxX = dispW / 2;
    const minY = height - dispH / 2;
    const maxY = dispH / 2;

    sprite.position.set(
      Math.max(minX, Math.min(maxX, desiredX)),
      Math.max(minY, Math.min(maxY, desiredY))
    );
  }

  private layoutBackground(): void {
    const { width, height } = this.getViewportSize();
    this.fitBackgroundSprite(this.outgoingBackgroundSprite);
    this.fitBackgroundSprite(this.backgroundSprite);
    if (this.backgroundFallback) {
      this.backgroundFallback.clear();
      this.backgroundFallback.rect(0, 0, width, height).fill({ color: 0x1a1726 });
    }
  }

  private async setCharacters(
    placements: SceneCharacterPlacement[],
    config: GameConfig,
    registry?: AssetRegistry | null
  ): Promise<void> {
    if (!this.layers) return;

    for (const node of this.characterNodes.values()) {
      this.layers.characters.removeChild(node.container);
      node.container.destroy({ children: true });
    }
    this.characterNodes.clear();

    const reduced = prefersReducedMotion();
    const visiblePlacements = placements.filter((p) => p.visible !== false);

    await Promise.all(
      visiblePlacements.map(async (placement) => {
        if (!this.layers) return;
        const charDef = config.characters[placement.characterId];
        const pose = placement.pose ?? charDef?.defaultPose ?? 'standing';
        const expression = placement.expression ?? charDef?.defaultExpression ?? 'neutral';

        let spritePath = resolveCharacterSpritePath(
          config,
          placement.characterId,
          pose,
          expression,
          registry
        );
        let texture = spritePath ? await this.loadTextureSafe(spritePath) : null;
        if (!texture) {
          const fallbackPath = resolveCharacterFallbackPath(placement.characterId, registry);
          if (fallbackPath && fallbackPath !== spritePath) {
            texture = await this.loadTextureSafe(fallbackPath);
            if (texture) spritePath = fallbackPath;
          }
        }
        if (!this.layers) return;

        const container = new Container();
        container.label = `character-${placement.characterId}`;

        const sprite = new Sprite(texture ?? Texture.WHITE);
        sprite.anchor.set(0.5, 1);
        if (!texture) {
          sprite.width = 220;
          sprite.height = 420;
          sprite.tint =
            placement.characterId === 'boy'
              ? 0x4b6b8a
              : placement.characterId === 'priya'
                ? 0x7c6a99
                : placement.characterId === 'sreeja'
                  ? 0x6c8c78
                  : placement.characterId === 'amma'
                    ? 0x8f4f4b
                    : 0x9b5a6f;
        }

        container.addChild(sprite);
        this.layers.characters.addChild(container);

        const node: CharacterNode = {
          id: placement.characterId,
          container,
          sprite,
          placement,
          resolvedPosition: resolveCharacterPlacement(placement, config),
          currentSpritePath: spritePath,
          currentExpression: expression,
        };
        this.characterNodes.set(placement.characterId, node);
      })
    );

    this.layoutCharacters();

    // Entrance animation & subtle idle breathing
    if (!reduced) {
      for (const node of this.characterNodes.values()) {
        const targetX = node.container.x;
        const targetY = node.container.y;
        const preset = node.resolvedPosition.preset;
        const offsetX = preset === 'center' ? 0 : preset === 'left' ? -32 : 32;
        const offsetY = preset === 'center' ? 12 : 0;
        node.container.x = targetX + offsetX;
        node.container.y = targetY + offsetY;
        node.container.alpha = 0;

        this.trackTween(
          gsap.to(node.container, {
            x: targetX,
            y: targetY,
            alpha: 1,
            duration: 0.72,
            ease: 'power2.out',
          })
        );

        // Subtle idle breathing (lightweight y-offset yoyo)
        this.ambientTweens.push(
          gsap.to(node.sprite, {
            y: -3,
            duration: 2.6,
            repeat: -1,
            yoyo: true,
            ease: 'sine.inOut',
            delay:
              node.resolvedPosition.preset === 'right'
                ? 0.6
                : node.resolvedPosition.preset === 'center'
                  ? 0.3
                  : 0,
          })
        );
      }
    }
  }

  setChoicePresentation(active: boolean): void {
    if (this.choiceActive === active) return;
    this.choiceActive = active;
    this.layoutCharacters(true);
  }

  private layoutCharacters(animate = false): void {
    const { width, height } = this.getViewportSize();
    const isNarrow = width < 640;
    const isPortrait = height > width;
    const isMobileLandscape = !isPortrait && height < 520;
    const isThreeOrMore = this.characterNodes.size >= 3;
    const isTwoChars = this.characterNodes.size === 2;
    const duration = animate && !prefersReducedMotion() ? 0.28 : 0;

    for (const node of this.characterNodes.values()) {
      const { resolvedPosition, sprite, container } = node;
      let xPct = resolvedPosition.xPercent;
      if (isNarrow && isPortrait) {
        if (isThreeOrMore) {
          if (resolvedPosition.preset === 'left') xPct = 27;
          else if (resolvedPosition.preset === 'right') xPct = 73;
          else xPct = 50;
        } else if (isTwoChars) {
          // Bring both characters closer toward center with a natural conversational gap
          const innerGap = width <= 360 ? 34 : 33;
          if (resolvedPosition.preset === 'left') xPct = innerGap;
          else if (resolvedPosition.preset === 'right') xPct = 100 - innerGap;
        } else {
          // Single character centered cleanly
          xPct = resolvedPosition.preset === 'center' ? 50 : Math.min(62, Math.max(38, xPct));
        }
      } else if (isMobileLandscape) {
        if (isThreeOrMore) {
          if (resolvedPosition.preset === 'left') xPct = Math.max(25, xPct);
          else if (resolvedPosition.preset === 'right') xPct = Math.min(75, xPct);
          else xPct = 50;
        } else if (isTwoChars) {
          if (resolvedPosition.preset === 'left') xPct = Math.max(30, xPct);
          else if (resolvedPosition.preset === 'right') xPct = Math.min(70, xPct);
        }
      }

      let maxHeightRatio = isNarrow
        ? isThreeOrMore
          ? 0.44
          : isTwoChars
            ? 0.57
            : 0.59
        : isMobileLandscape
          ? isThreeOrMore
            ? 0.72
            : 0.78
          : 0.78;
      let yPct =
        isNarrow && isPortrait
          ? Math.min(resolvedPosition.yPercent, 93)
          : isMobileLandscape
            ? Math.min(resolvedPosition.yPercent, 94)
            : resolvedPosition.yPercent;

      // Lift & gently compact sprites during active choices so faces stay cleanly above the choice UI
      if (this.choiceActive) {
        if (isNarrow && isPortrait) {
          maxHeightRatio = isThreeOrMore ? 0.41 : 0.48;
          yPct = Math.min(yPct, 71);
        } else if (isMobileLandscape) {
          maxHeightRatio = isThreeOrMore ? 0.56 : 0.58;
          yPct = Math.min(yPct, 73);
        } else if (isThreeOrMore) {
          maxHeightRatio = 0.7;
          yPct = Math.min(yPct, 88);
        }
      }

      const minTargetHeight = isMobileLandscape ? Math.min(180, height * 0.74) : 210;
      const targetHeight = Math.max(
        minTargetHeight,
        Math.min(height * maxHeightRatio, isNarrow ? height * maxHeightRatio : 660)
      );
      const texHeight = Math.max(1, sprite.texture.height);
      const placementScale =
        isNarrow && isPortrait && isThreeOrMore
          ? Math.max(resolvedPosition.scale, 0.94)
          : resolvedPosition.scale;
      const baseScale = (targetHeight / texHeight) * placementScale;
      const flip = resolvedPosition.flipX ? -1 : 1;

      const targetX = (width * xPct) / 100;
      const targetY = (height * yPct) / 100;

      if (duration === 0) {
        sprite.scale.set(baseScale * flip, baseScale);
        container.position.set(targetX, targetY);
      } else {
        gsap.killTweensOf(sprite.scale);
        gsap.killTweensOf(container, 'x,y');
        this.trackTween(
          gsap.to(sprite.scale, {
            x: baseScale * flip,
            y: baseScale,
            duration,
            ease: 'power2.out',
          })
        );
        this.trackTween(
          gsap.to(container, {
            x: targetX,
            y: targetY,
            duration,
            ease: 'power2.out',
          })
        );
      }
    }

    this.updateSpeakerHighlight(this.activeSpeaker, !animate);
  }

  async updateCharacterExpression(
    characterId: Exclude<CharacterId, 'narrator'>,
    pose: string,
    expression: string,
    config: GameConfig,
    registry?: AssetRegistry | null
  ): Promise<void> {
    const node = this.characterNodes.get(characterId);
    if (!node) return;

    const expressionChanged = node.currentExpression !== expression;
    node.currentExpression = expression;

    let spritePath = resolveCharacterSpritePath(config, characterId, pose, expression, registry);
    if (!spritePath || spritePath === node.currentSpritePath) {
      if (expressionChanged) {
        this.triggerExpressionMotion(characterId, expression);
      }
      return;
    }

    let texture = await this.loadTextureSafe(spritePath);
    if (!texture) {
      const fallbackPath = resolveCharacterFallbackPath(characterId, registry);
      if (fallbackPath && fallbackPath !== spritePath) {
        texture = await this.loadTextureSafe(fallbackPath);
        if (texture) spritePath = fallbackPath;
      }
    }
    if (!texture || !this.characterNodes.has(characterId)) return;

    node.sprite.texture = texture;
    node.currentSpritePath = spritePath;
    this.layoutCharacters();

    if (!prefersReducedMotion()) {
      gsap.killTweensOf(node.sprite, 'alpha');
      node.sprite.alpha = 0.78;
      this.trackTween(
        gsap.to(node.sprite, {
          alpha: 1,
          duration: 0.22,
          ease: 'power1.out',
        })
      );
      this.triggerExpressionMotion(characterId, expression);
    }
  }

  private triggerExpressionMotion(
    characterId: Exclude<CharacterId, 'narrator'>,
    expression: string
  ): void {
    const node = this.characterNodes.get(characterId);
    if (!node || prefersReducedMotion()) return;

    gsap.killTweensOf(node.sprite, 'x,rotation');
    node.sprite.x = 0;
    node.sprite.rotation = 0;

    gsap.killTweensOf(node.container, 'y');
    const { width, height } = this.getViewportSize();
    const isNarrow = width < 640;
    const isPortrait = height > width;
    const isThreeOrMore = this.characterNodes.size >= 3;
    const baseYPct =
      isNarrow && isPortrait
        ? Math.min(node.resolvedPosition.yPercent, 93)
        : node.resolvedPosition.yPercent;
    const yPct =
      this.choiceActive && isNarrow && isPortrait
        ? Math.min(baseYPct, 71)
        : this.choiceActive && isThreeOrMore
          ? Math.min(baseYPct, 88)
          : baseYPct;
    const baseY = (height * yPct) / 100;
    node.container.y = baseY;

    const dir = node.resolvedPosition.preset === 'left' ? -1 : 1;

    if (expression === 'shy') {
      this.trackTween(
        gsap.to(node.sprite, {
          x: 6 * dir,
          rotation: 0.025 * dir,
          duration: 0.24,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        })
      );
    } else if (expression === 'surprised') {
      this.trackTween(
        gsap.to(node.container, {
          y: baseY - 12,
          duration: 0.14,
          yoyo: true,
          repeat: 1,
          ease: 'power2.out',
        })
      );
    } else if (expression === 'angry') {
      this.trackTween(
        gsap.to(node.sprite, {
          x: 4,
          duration: 0.055,
          yoyo: true,
          repeat: 3,
          ease: 'sine.inOut',
          onComplete: () => {
            node.sprite.x = 0;
          },
        })
      );
    } else if (expression === 'sad') {
      this.trackTween(
        gsap.to(node.container, {
          y: baseY + 6,
          duration: 0.35,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        })
      );
    } else if (expression === 'thoughtful') {
      this.trackTween(
        gsap.to(node.sprite, {
          rotation: 0.02 * dir,
          duration: 0.32,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        })
      );
    } else if (expression === 'happy' || expression === 'smiling') {
      this.trackTween(
        gsap.to(node.container, {
          y: baseY - 5,
          duration: 0.18,
          yoyo: true,
          repeat: 1,
          ease: 'sine.out',
        })
      );
    }
  }

  async playCharacterExit(durationMs = 280): Promise<void> {
    if (this.speakerGlow) {
      gsap.killTweensOf(this.speakerGlow, 'alpha');
      if (prefersReducedMotion()) {
        this.speakerGlow.alpha = 0;
      } else {
        this.trackTween(
          gsap.to(this.speakerGlow, {
            alpha: 0,
            duration: Math.max(0.08, durationMs / 1400),
            ease: 'power2.in',
          })
        );
      }
    }
    if (prefersReducedMotion() || this.characterNodes.size === 0) return;
    const duration = Math.max(0.1, durationMs / 1000);
    await Promise.all(
      Array.from(this.characterNodes.values()).map(
        (node) =>
          new Promise<void>((resolve) => {
            const preset = node.resolvedPosition.preset;
            const offsetX = preset === 'center' ? 0 : preset === 'left' ? -24 : 24;
            const offsetY = preset === 'center' ? 10 : 0;
            this.trackTween(
              gsap.to(node.container, {
                x: node.container.x + offsetX,
                y: node.container.y + offsetY,
                alpha: 0,
                duration,
                ease: 'power2.in',
                onComplete: resolve,
              })
            );
          })
      )
    );
  }

  updateSpeakerHighlight(speakerId: CharacterId | null, immediate = false): void {
    this.activeSpeaker = speakerId;
    const duration = immediate || prefersReducedMotion() ? 0 : 0.35;
    const hasCharacterSpeaker = speakerId !== null && speakerId !== 'narrator';

    for (const node of this.characterNodes.values()) {
      const isSpeaking = speakerId === node.id;
      const isDimmed = hasCharacterSpeaker && !isSpeaking;

      node.container.zIndex = isSpeaking ? 20 : 10;

      const targetScale = isSpeaking ? 1.04 : isDimmed ? 0.96 : 1.0;
      // Keep inactive character sprites 100% opaque; use tint/brightness to dim listeners cleanly
      const targetAlpha = 1.0;
      const targetTint = isDimmed ? 0x767282 : 0xffffff;

      node.sprite.tint = targetTint;

      if (duration === 0) {
        gsap.killTweensOf(node.container.scale);
        gsap.killTweensOf(node.container, 'alpha');
        node.container.scale.set(targetScale);
        node.container.alpha = targetAlpha;
      } else {
        gsap.killTweensOf(node.container.scale);
        gsap.killTweensOf(node.container, 'alpha');
        this.trackTween(
          gsap.to(node.container.scale, {
            x: targetScale,
            y: targetScale,
            duration,
            ease: 'power2.out',
          })
        );
        this.trackTween(
          gsap.to(node.container, {
            alpha: targetAlpha,
            duration,
            ease: 'power2.out',
          })
        );
      }
    }

    if (this.speakerGlow) {
      gsap.killTweensOf(this.speakerGlow, 'alpha');
      const activeNode = hasCharacterSpeaker ? this.characterNodes.get(speakerId) : null;
      if (activeNode) {
        const { height } = this.getViewportSize();
        this.speakerGlow.position.set(
          activeNode.container.x,
          activeNode.container.y - height * 0.35
        );
        this.trackTween(
          gsap.to(this.speakerGlow, {
            alpha: 1,
            duration,
            ease: 'power2.out',
          })
        );
      } else {
        this.trackTween(
          gsap.to(this.speakerGlow, {
            alpha: 0,
            duration,
            ease: 'power2.out',
          })
        );
      }
    }
  }

  async fadeOut(durationMs: number): Promise<void> {
    if (!this.fadeOverlay) return;
    const duration = prefersReducedMotion() ? 0 : Math.max(0.1, durationMs / 1000);
    await new Promise<void>((resolve) => {
      this.trackTween(
        gsap.to(this.fadeOverlay!, {
          alpha: 1,
          duration,
          ease: 'power2.inOut',
          onComplete: resolve,
        })
      );
    });
  }

  async fadeIn(durationMs: number): Promise<void> {
    if (!this.fadeOverlay) return;
    const duration = prefersReducedMotion() ? 0 : Math.max(0.1, durationMs / 1000);
    await new Promise<void>((resolve) => {
      this.trackTween(
        gsap.to(this.fadeOverlay!, {
          alpha: 0,
          duration,
          ease: 'power2.inOut',
          onComplete: resolve,
        })
      );
    });
  }

  private trackTween(tween: gsap.core.Tween): void {
    this.activeTweens.push(tween);
  }

  private killCharacterTweens(): void {
    for (const tween of this.activeTweens) {
      tween.kill();
    }
    this.activeTweens = [];
  }

  private killAmbientTweens(): void {
    for (const tween of this.ambientTweens) {
      tween.kill();
    }
    this.ambientTweens = [];
  }

  destroy(): void {
    this.destroyed = true;
    this.killCharacterTweens();
    this.killAmbientTweens();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.characterNodes.clear();
    this.textureCache.clear();
    if (this.app) {
      this.app.canvas.remove();
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.layers = null;
  }
}
