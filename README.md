# OwnStory — Cinematic Visual Novel Engine (Phase 1 Foundation)

A browser-based, data-driven 2D visual novel foundation built with React, TypeScript, Vite, Tailwind CSS, PixiJS, GSAP, Zustand, Howler.js, and IndexedDB (`idb`).

## Prerequisites

- Node.js 22+
- npm 11+
- Git

## Setup & Commands

```bash
npm install
npm run dev          # Start Vite development server
npm run build        # Type-check and build production bundle
npm run lint         # Run ESLint across the codebase
npm run format       # Format source files with Prettier
npm run format:check # Verify Prettier formatting
```

## Phase 1 Architecture Overview

- `src/types/game.ts` — Strongly typed data models (`GameConfig`, `Chapter`, `Scene`, `Dialogue`, `CameraEffect`, `GameProgress`, etc.).
- `src/story-data/` — JSON-driven story configuration (`config.json`, `chapters/chapter-01.json`) with placeholder test data.
- `src/engine/rendering/pixiStage.ts` — PixiJS v8 layered 2D stage (`background`, `environment`, `characters`, `highlight`, `cinematic`).
- `src/camera/cameraController.ts` — GSAP camera controller foundation with `prefers-reduced-motion` support.
- `src/audio/audioEngine.ts` — Howler.js centralized audio manager (music, voice, ambient, sfx, ui, ducking, crossfade).
- `src/state/gameStore.ts` — Zustand runtime state store (decoupled from story data).
- `src/storage/progressStorage.ts` — IndexedDB persistence module (`idb`) for versioned saves and audio preferences.
- `src/utils/storyLoader.ts` — Lazy story JSON loader and asset preloading helper.
