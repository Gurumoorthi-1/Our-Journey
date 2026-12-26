import gsap from 'gsap';
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { RENDER_LAYERS, prefersReducedMotion } from '../../config/constants';
import type {
  AssetRegistry,
  CharacterId,
  CharacterPosition,
  GameConfig,
  MusicCategory,
  Scene,
  SceneCharacterPlacement,
} from '../../types/game';
import {
  resolveBackgroundPath,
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
  private backgroundFallback: Graphics | null = null;
  private vignetteOverlay: Graphics | null = null;
  private fadeOverlay: Graphics | null = null;
  private speakerGlow: Graphics | null = null;
  private atmosphereLayer: Container | null = null;
  private characterNodes = new Map<Exclude<CharacterId, 'narrator'>, CharacterNode>();
  private activeTweens: gsap.core.Tween[] = [];
  private ambientTweens: gsap.core.Tween[] = [];
  private activeSpeaker: CharacterId | null = null;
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

  private initOverlays(): void {
    if (!this.layers) return;

    const glow = new Graphics();
    glow.alpha = 0;
    this.layers.highlight.addChild(glow);
    this.speakerGlow = glow;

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
      // Subtle warm romantic top/bottom edge framing
      this.vignetteOverlay.rect(0, 0, width, height * 0.14).fill({ color: 0x0b0b12, alpha: 0.24 });
      this.vignetteOverlay
        .rect(0, height * 0.78, width, height * 0.22)
        .fill({ color: 0x0b0b12, alpha: 0.36 });
    }

    if (this.fadeOverlay) {
      this.fadeOverlay.clear();
      this.fadeOverlay.rect(0, 0, width, height).fill({ color: 0x09080f, alpha: 1 });
    }

    if (this.speakerGlow) {
      this.speakerGlow.clear();
      this.speakerGlow
        .ellipse(0, 0, Math.min(220, width * 0.22), Math.min(300, height * 0.38))
        .fill({ color: 0xffe6d0, alpha: 0.12 });
    }
  }

  private handleResize(): void {
    if (!this.app || !this.layers) return;
    this.app.resize();
    this.syncRootPivot();
    this.redrawOverlays();
    this.layoutBackground();
    this.layoutCharacters();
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

  async loadScene(
    scene: Scene,
    config: GameConfig,
    registry?: AssetRegistry | null
  ): Promise<void> {
    if (!this.layers) return;
    this.killCharacterTweens();
    this.killAmbientTweens();

    const bgPath = resolveBackgroundPath(scene, registry);
    await this.setBackground(bgPath, registry?.fallbacks?.background);
    await this.setCharacters(scene.characters, config, registry);
    this.setAtmosphere(scene.audio?.musicCategory);
  }

  private setAtmosphere(mood?: MusicCategory): void {
    if (!this.atmosphereLayer) return;
    this.atmosphereLayer.removeChildren().forEach((c) => c.destroy());

    if (prefersReducedMotion()) return;
    if (mood !== 'romantic' && mood !== 'cinematic' && mood !== 'emotional') return;

    const { width, height } = this.getViewportSize();
    const count = 12;
    const color = mood === 'emotional' ? 0xb8d4f0 : 0xffe4c4;
    const maxAlpha = mood === 'emotional' ? 0.16 : 0.24;

    for (let i = 0; i < count; i++) {
      const mote = new Graphics();
      const radius = 2 + (i % 3) * 1.4;
      mote.circle(0, 0, radius).fill({ color, alpha: maxAlpha });
      const startX = ((i + 0.5) / count) * width;
      const startY = height * (0.2 + ((i * 37) % 60) / 100);
      mote.position.set(startX, startY);
      mote.alpha = 0.2;
      this.atmosphereLayer.addChild(mote);

      this.ambientTweens.push(
        gsap.to(mote, {
          y: startY - (18 + (i % 4) * 8),
          x: startX + (i % 2 === 0 ? 12 : -12),
          alpha: 0.75,
          duration: 3.2 + (i % 4) * 0.7,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
          delay: (i % 5) * 0.35,
        })
      );
    }
  }

  private async setBackground(assetPath: string, fallbackPath?: string): Promise<void> {
    if (!this.layers) return;

    if (this.backgroundSprite) {
      this.layers.background.removeChild(this.backgroundSprite);
      this.backgroundSprite.destroy();
      this.backgroundSprite = null;
    }
    if (this.backgroundFallback) {
      this.layers.background.removeChild(this.backgroundFallback);
      this.backgroundFallback.destroy();
      this.backgroundFallback = null;
    }

    let texture = await this.loadTextureSafe(assetPath);
    if (!texture && fallbackPath && fallbackPath !== assetPath) {
      texture = await this.loadTextureSafe(fallbackPath);
    }
    if (!this.layers) return;

    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      this.layers.background.addChild(sprite);
      this.backgroundSprite = sprite;
      this.layoutBackground();
    } else {
      const fallback = new Graphics();
      const { width, height } = this.getViewportSize();
      fallback.rect(0, 0, width, height).fill({ color: 0x1a1726 });
      this.layers.background.addChild(fallback);
      this.backgroundFallback = fallback;
    }
  }

  private layoutBackground(): void {
    const { width, height } = this.getViewportSize();
    if (this.backgroundSprite && this.backgroundSprite.texture) {
      const texW = Math.max(1, this.backgroundSprite.texture.width);
      const texH = Math.max(1, this.backgroundSprite.texture.height);
      // Slight 1.06x overscan prevents edge gaps during camera pan/zoom
      const scale = Math.max(width / texW, height / texH) * 1.06;
      this.backgroundSprite.scale.set(scale);
      this.backgroundSprite.position.set(width / 2, height / 2);
    }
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
        const offset = node.resolvedPosition.preset === 'left' ? -36 : 36;
        node.container.x = targetX + offset;
        node.container.alpha = 0;

        this.trackTween(
          gsap.to(node.container, {
            x: targetX,
            alpha: 1,
            duration: 0.65,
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

  private layoutCharacters(): void {
    const { width, height } = this.getViewportSize();
    const isNarrow = width < 640;

    for (const node of this.characterNodes.values()) {
      const { resolvedPosition, sprite, container } = node;
      let xPct = resolvedPosition.xPercent;
      if (isNarrow) {
        // Keep left/right characters comfortably inside narrow mobile viewports while preserving center
        if (resolvedPosition.preset === 'left') {
          xPct = Math.max(22, xPct);
        } else if (resolvedPosition.preset === 'right') {
          xPct = Math.min(78, xPct);
        }
      }

      const targetHeight = Math.max(260, Math.min(height * 0.78, isNarrow ? height * 0.68 : 660));
      const texHeight = Math.max(1, sprite.texture.height);
      const baseScale = (targetHeight / texHeight) * resolvedPosition.scale;
      const flip = resolvedPosition.flipX ? -1 : 1;

      sprite.scale.set(baseScale * flip, baseScale);

      const yPct = resolvedPosition.yPercent;
      container.position.set((width * xPct) / 100, (height * yPct) / 100);
    }

    this.updateSpeakerHighlight(this.activeSpeaker, true);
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
    const { height } = this.getViewportSize();
    const baseY = (height * node.resolvedPosition.yPercent) / 100;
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
    if (prefersReducedMotion() || this.characterNodes.size === 0) return;
    const duration = Math.max(0.1, durationMs / 1000);
    await Promise.all(
      Array.from(this.characterNodes.values()).map(
        (node) =>
          new Promise<void>((resolve) => {
            const offset = node.resolvedPosition.preset === 'left' ? -24 : 24;
            this.trackTween(
              gsap.to(node.container, {
                x: node.container.x + offset,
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
      const targetAlpha = isDimmed ? 0.78 : 1.0;
      const targetTint = isDimmed ? 0x8b8696 : 0xffffff;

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
