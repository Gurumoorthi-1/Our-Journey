#!/usr/bin/env node
/**
 * Procedural Stereo Soundtrack Generator for "OUR JOURNEY (9th to Forever)"
 *
 * Generates 13 rich, seamless, bar-aligned stereo instrumental loops (22.05 kHz, 16-bit PCM WAV)
 * plus 3 gentle mono ambient soundscapes. Zero external dependencies — pure Node.js.
 *
 * Circular modulo rendering + 2-pass Schroeder stereo reverb ensures zero clicks/cuts at loop seams.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MUSIC_DIR = path.join(ROOT, 'public', 'assets', 'music');
const AMBIENT_DIR = path.join(ROOT, 'public', 'assets', 'audio', 'ambient');

const SR = 22050; // 11 kHz Nyquist — warm, silky piano/strings/pads, compact web-friendly size
const TAU = Math.PI * 2;

fs.mkdirSync(MUSIC_DIR, { recursive: true });
fs.mkdirSync(AMBIENT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Seeded PRNG for deterministic, reproducible musical humanization
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Music theory helpers
// ---------------------------------------------------------------------------
const NOTE_SEMITONES = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

function midiOf(name) {
  const m = /^([A-G][b#]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Invalid note name: ${name}`);
  const semitone = NOTE_SEMITONES[m[1]];
  const octave = Number(m[2]);
  return (octave + 1) * 12 + semitone;
}

function freqOf(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function panGains(pan) {
  // Constant-power stereo panner (-1 = left, +1 = right)
  const angle = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

// ---------------------------------------------------------------------------
// Stereo circular buffer (supports seamless wrap-around note decay)
// ---------------------------------------------------------------------------
function createStereoBuffer(durationSec) {
  const length = Math.round(durationSec * SR);
  return {
    length,
    durationSec: length / SR,
    L: new Float32Array(length),
    R: new Float32Array(length),
  };
}

function addSample(buf, idx, valL, valR) {
  const i = ((idx % buf.length) + buf.length) % buf.length;
  buf.L[i] += valL;
  buf.R[i] += valR;
}

// ---------------------------------------------------------------------------
// Instruments (warm, organic, film-score timbres)
// ---------------------------------------------------------------------------

/** Felt Upright Piano — multi-harmonic, mild stiffness, soft hammer transient */
function playFeltPiano(buf, startSec, midi, durSec, vel = 0.5, opts = {}) {
  const { brightness = 1.0, sustain = 1.35, rng = Math.random } = opts;
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const totalSec = Math.min(durSec + sustain, buf.durationSec * 0.65);
  const n = Math.floor(totalSec * SR);

  // Subtle stereo keyboard spread (bass left, treble right)
  const pan = Math.max(-0.62, Math.min(0.62, (midi - 60) / 30));
  const [gL, gR] = panGains(pan);

  // Piano unison string slight detuning for warmth
  const detune = (rng() - 0.5) * 0.0022;
  const f1 = f0 * (1 + detune);
  const f2 = f0 * (1 - detune * 0.7);

  // Number of harmonics kept below Nyquist with gentle rolloff for felt warmth
  const maxHarm = Math.min(7, Math.floor((SR * 0.43) / f0));
  const B = 0.00018 * Math.pow(f0 / 261.63, 1.4); // mild piano inharmonicity

  const decayRate = (1.05 + (midi - 48) * 0.022) / Math.max(0.65, sustain * 0.85);
  const attackSec = 0.007 + (1 - vel) * 0.006;
  const attackN = Math.max(1, Math.floor(attackSec * SR));
  const releaseStart = Math.floor(durSec * SR);
  const releaseRate = 3.2;

  let hp = 0; // gentle felt hammer thump state
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env;
    if (i < attackN) {
      env = Math.sin((i / attackN) * (Math.PI / 2));
    } else if (i < releaseStart) {
      env = Math.exp(-decayRate * (t - attackSec));
    } else {
      const envAtRel = Math.exp(-decayRate * (durSec - attackSec));
      env = envAtRel * Math.exp(-(decayRate + releaseRate) * (t - durSec));
    }
    if (env < 0.0004) break;

    let sample = 0;
    for (let h = 1; h <= maxHarm; h++) {
      const fh = f1 * h * Math.sqrt(1 + B * h * h);
      const damp = Math.exp(-t * (0.45 * h * h));
      const amp =
        (Math.pow(0.54, h - 1) * (1 + 0.25 * vel * brightness) * damp) / (1 + 0.14 * h);
      if (h === 1) {
        sample += amp * (0.62 * Math.sin(TAU * fh * t) + 0.38 * Math.sin(TAU * f2 * t));
      } else {
        sample += amp * Math.sin(TAU * fh * t + h * 0.35);
      }
    }

    // Soft felt hammer knock (first 18 ms)
    if (t < 0.018) {
      const nEnv = Math.exp(-t * 210) * Math.sin((t / 0.018) * Math.PI);
      hp = hp * 0.72 + (rng() * 2 - 1) * 0.28;
      sample += hp * nEnv * 0.14 * vel;
    }

    const out = sample * env * vel * 0.26;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Cozy Rhodes / Electric Piano — mellow bell attack + gentle stereo tremolo */
function playRhodes(buf, startSec, midi, durSec, vel = 0.45, opts = {}) {
  const { pan = 0, tremoloRate = 2.6, tremoloDepth = 0.18 } = opts;
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const totalSec = durSec + 0.7;
  const n = Math.floor(totalSec * SR);
  const attackN = Math.floor(0.012 * SR);

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env;
    if (i < attackN) {
      env = i / attackN;
    } else if (t < durSec) {
      env = Math.exp(-t * 0.65);
    } else {
      env = Math.exp(-durSec * 0.65) * Math.exp(-(t - durSec) * 4.5);
    }
    if (env < 0.0005) break;

    const tine = Math.exp(-t * 8.5) * 0.38 * Math.sin(TAU * f0 * 4 * t);
    const body =
      Math.sin(TAU * f0 * t) +
      0.24 * Math.exp(-t * 1.4) * Math.sin(TAU * f0 * 2 * t) +
      0.08 * Math.exp(-t * 2.5) * Math.sin(TAU * f0 * 3 * t) +
      tine;

    const lfo = Math.sin(TAU * tremoloRate * (startSec + t));
    const p = Math.max(-0.85, Math.min(0.85, pan + lfo * tremoloDepth));
    const [gL, gR] = panGains(p);
    const out = body * env * vel * 0.22;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Music Box / Celesta sparkle — crystalline, shy romantic chime */
function playMusicBox(buf, startSec, midi, durSec, vel = 0.3, opts = {}) {
  const { pan = 0 } = opts;
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const totalSec = Math.min(durSec + 1.8, 3.6);
  const n = Math.floor(totalSec * SR);
  const [gL, gR] = panGains(pan);

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const attack = t < 0.003 ? t / 0.003 : 1;
    const env = attack * Math.exp(-t * 1.9);
    if (env < 0.0004) break;
    const overtone = f0 * 2.756 < SR * 0.44 ? Math.sin(TAU * f0 * 2.756 * t) * Math.exp(-t * 5.2) * 0.26 : 0;
    const oct = f0 * 2 < SR * 0.44 ? Math.sin(TAU * f0 * 2 * t) * Math.exp(-t * 3.1) * 0.2 : 0;
    const s = Math.sin(TAU * f0 * t) + oct + overtone;
    const out = s * env * vel * 0.2;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Warm Plucked Harp / Acoustic Guitar */
function playPluck(buf, startSec, midi, durSec, vel = 0.35, opts = {}) {
  const { pan = 0 } = opts;
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const n = Math.floor(Math.min(durSec + 1.1, 3.2) * SR);
  const [gL, gR] = panGains(pan);
  const maxHarm = Math.min(6, Math.floor((SR * 0.42) / f0));

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const attack = t < 0.004 ? t / 0.004 : 1;
    let s = 0;
    for (let h = 1; h <= maxHarm; h++) {
      s += (Math.sin(TAU * f0 * h * t) * Math.exp(-t * (1.2 + h * 1.45))) / Math.pow(h, 1.3);
    }
    const out = s * attack * vel * 0.24;
    if (Math.abs(out) < 0.0001 && t > 0.2) break;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Lush Stereo String Ensemble / Warm Cello Pad */
function playStringVoice(buf, startSec, midi, durSec, vel = 0.25, opts = {}) {
  const {
    pan = 0,
    attackSec = 0.45,
    releaseSec = 0.75,
    cutoff = 1150,
    vibratoHz = 4.9,
    vibratoDepth = 0.0038,
    detuneCents = 0,
  } = opts;
  const baseFreq = freqOf(midi) * Math.pow(2, detuneCents / 1200);
  const startIdx = Math.floor(startSec * SR);
  const totalSec = durSec + releaseSec;
  const n = Math.floor(totalSec * SR);
  const [gL, gR] = panGains(pan);

  // One-pole resonant-feel low-pass coefficients (two cascaded poles for warm bow tone)
  const rc = 1 / (TAU * cutoff);
  const dt = 1 / SR;
  const alpha = dt / (rc + dt);
  let lp1 = 0;
  let lp2 = 0;
  let phase = ((midi * 0.37 + detuneCents * 0.1) % 1 + 1) % 1;
  const maxHarm = Math.min(8, Math.floor((SR * 0.42) / baseFreq));

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 1;
    if (t < attackSec) {
      env = 0.5 - 0.5 * Math.cos((t / attackSec) * Math.PI);
    } else if (t > durSec) {
      const rt = (t - durSec) / releaseSec;
      env = rt >= 1 ? 0 : 0.5 + 0.5 * Math.cos(rt * Math.PI);
    }
    if (env <= 0.0004) continue;

    // Gentle delayed vibrato just like a real string player
    const vibFade = Math.min(1, t / 0.6);
    const vib = Math.sin(TAU * vibratoHz * t + detuneCents) * vibratoDepth * vibFade;
    const f = baseFreq * (1 + vib);
    phase += f * dt;

    // Band-limited warm saw wave
    let saw = 0;
    const pRad = TAU * phase;
    for (let h = 1; h <= maxHarm; h++) {
      saw += Math.sin(pRad * h) / h;
    }
    lp1 += alpha * (saw - lp1);
    lp2 += alpha * (lp1 - lp2);

    const out = lp2 * env * vel * 0.19;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Lush chord pad — stacks stereo detuned strings seamlessly */
function playStringChord(buf, startSec, notes, durSec, vel = 0.24, opts = {}) {
  const spread = 0.72;
  notes.forEach((n, idx) => {
    const frac = notes.length === 1 ? 0 : (idx / (notes.length - 1)) * 2 - 1;
    playStringVoice(buf, startSec, n, durSec, vel / Math.sqrt(notes.length), {
      ...opts,
      pan: frac * spread * 0.8,
      detuneCents: -4.5 + (idx % 2) * 3,
    });
    playStringVoice(buf, startSec, n, durSec, (vel * 0.62) / Math.sqrt(notes.length), {
      ...opts,
      pan: -frac * spread * 0.65,
      detuneCents: 4.5 + (idx % 3) * 1.8,
    });
  });
}

/** Airy Flute / Warm Breath Pad */
function playAiryPad(buf, startSec, midi, durSec, vel = 0.22, opts = {}) {
  const { pan = 0, attackSec = 0.55, releaseSec = 0.85 } = opts;
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const totalSec = durSec + releaseSec;
  const n = Math.floor(totalSec * SR);
  const [gL, gR] = panGains(pan);

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 1;
    if (t < attackSec) env = Math.sin((t / attackSec) * (Math.PI / 2));
    else if (t > durSec) env = Math.cos((((t - durSec) / releaseSec) * Math.PI) / 2);
    if (env <= 0.0004) continue;
    const swell = 1 + 0.08 * Math.sin(TAU * 0.45 * t);
    const s =
      Math.sin(TAU * f0 * t) +
      0.18 * Math.sin(TAU * f0 * 2 * t) +
      0.06 * Math.sin(TAU * f0 * 3 * t);
    const out = s * env * swell * vel * 0.14;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

/** Soft Upright / Sub Bass anchor */
function playWarmBass(buf, startSec, midi, durSec, vel = 0.38) {
  const f0 = freqOf(midi);
  const startIdx = Math.floor(startSec * SR);
  const n = Math.floor((durSec + 0.22) * SR);
  const attackN = Math.floor(0.018 * SR);

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 1;
    if (i < attackN) env = i / attackN;
    else if (t < durSec) env = Math.exp(-t * 0.72);
    else env = Math.exp(-durSec * 0.72) * Math.exp(-(t - durSec) * 8);
    if (env < 0.0005) break;
    const s = Math.sin(TAU * f0 * t) + 0.28 * Math.sin(TAU * f0 * 2 * t) * Math.exp(-t * 1.4);
    const out = s * env * vel * 0.27;
    addSample(buf, startIdx + i, out * 0.707, out * 0.707);
  }
}

/** Soft wooden brush / shaker tick for lighthearted playful rhythm */
function playSoftTick(buf, startSec, vel = 0.09, pan = 0, rng = Math.random) {
  const startIdx = Math.floor(startSec * SR);
  const n = Math.floor(0.045 * SR);
  const [gL, gR] = panGains(pan);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const white = rng() * 2 - 1;
    const hp = white - prev * 0.82;
    prev = white;
    const env = Math.exp(-t * 110) * Math.sin(Math.min(1, t / 0.003) * (Math.PI / 2));
    const out = hp * env * vel * 0.22;
    addSample(buf, startIdx + i, out * gL, out * gR);
  }
}

// ---------------------------------------------------------------------------
// Seamless Circular Schroeder Stereo Reverb (2-pass wrap so loops NEVER click!)
// ---------------------------------------------------------------------------
function applyCircularReverb(buf, wet = 0.28, decay = 0.76, damp = 0.35) {
  const N = buf.length;
  const dryL = buf.L;
  const dryR = buf.R;
  const revL = new Float32Array(N);
  const revR = new Float32Array(N);

  // Coprime-ish delay times scaled for SR = 22050 Hz (rich hall tail without ringing)
  const combsL = [778, 869, 956, 1043];
  const combsR = [797, 892, 979, 1071];

  const runCombs = (input, delays, out) => {
    for (const d of delays) {
      const comb = new Float32Array(d);
      let lp = 0;
      let p = 0;
      // Two passes around the loop so reverb tail wraps smoothly from end → start
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < N; i++) {
          const y = comb[p];
          lp = y * (1 - damp) + lp * damp;
          comb[p] = input[i] + lp * decay;
          p = (p + 1) % d;
          if (pass === 1) {
            out[i] += y * 0.25;
          }
        }
      }
    }
  };

  runCombs(dryL, combsL, revL);
  runCombs(dryR, combsR, revR);

  // One soft circular all-pass diffuser per channel
  const runAllPass = (arr, d, g = 0.5) => {
    const ap = new Float32Array(d);
    let p = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const x = arr[i];
        const y = ap[p];
        const out = -x * g + y;
        ap[p] = x + out * g;
        p = (p + 1) % d;
        if (pass === 1) arr[i] = out;
      }
    }
  };
  runAllPass(revL, 211, 0.48);
  runAllPass(revR, 233, 0.48);

  const dryGain = 1 - wet * 0.35;
  for (let i = 0; i < N; i++) {
    // Tiny cross-feed gives realistic room width
    buf.L[i] = dryL[i] * dryGain + (revL[i] * 0.8 + revR[i] * 0.2) * wet;
    buf.R[i] = dryR[i] * dryGain + (revR[i] * 0.8 + revL[i] * 0.2) * wet;
  }
}

// ---------------------------------------------------------------------------
// Mastering: DC block, gentle warmth saturation, RMS matching & soft limiter
// ---------------------------------------------------------------------------
function masterStereoBuffer(buf, targetRms = 0.14) {
  const N = buf.length;
  // Remove DC offset per channel
  let meanL = 0;
  let meanR = 0;
  for (let i = 0; i < N; i++) {
    meanL += buf.L[i];
    meanR += buf.R[i];
  }
  meanL /= N;
  meanR /= N;
  for (let i = 0; i < N; i++) {
    buf.L[i] -= meanL;
    buf.R[i] -= meanR;
  }

  // Gentle circular 1-pole warmth smoothing (tames harsh digital edges above ~7.5 kHz)
  const smooth = 0.14;
  let sL = buf.L[N - 1];
  let sR = buf.R[N - 1];
  for (let i = 0; i < N; i++) {
    sL += (buf.L[i] - sL) * (1 - smooth);
    sR += (buf.R[i] - sR) * (1 - smooth);
    buf.L[i] = sL;
    buf.R[i] = sR;
  }

  // Soft analog tape saturation + RMS normalization
  let sumSq = 0;
  for (let i = 0; i < N; i++) {
    const a = buf.L[i];
    const b = buf.R[i];
    sumSq += (a * a + b * b) * 0.5;
  }
  const rms = Math.sqrt(sumSq / N) || 1e-6;
  const gain = targetRms / rms;

  const peakCeil = 0.89; // ~ -1 dBFS
  for (let i = 0; i < N; i++) {
    buf.L[i] = Math.tanh(buf.L[i] * gain * 0.92) * peakCeil;
    buf.R[i] = Math.tanh(buf.R[i] * gain * 0.92) * peakCeil;
  }

  // Ultra-short 12 ms equal-power circular seam blend so loop wrap is mathematically click-free
  const seamN = Math.min(Math.floor(0.012 * SR), Math.floor(N / 20));
  const endL0 = buf.L[N - seamN];
  const endR0 = buf.R[N - seamN];
  const startL0 = buf.L[0];
  const startR0 = buf.R[0];
  const targetL = (endL0 + startL0) * 0.5;
  const targetR = (endR0 + startR0) * 0.5;
  for (let i = 0; i < seamN; i++) {
    const t = i / seamN;
    const wOut = t * t * (3 - 2 * t); // smoothstep 0 -> 1
    buf.L[N - seamN + i] = buf.L[N - seamN + i] * (1 - wOut) + targetL * wOut;
    buf.R[N - seamN + i] = buf.R[N - seamN + i] * (1 - wOut) + targetR * wOut;
    const wIn = 1 - wOut; // 1 -> 0
    buf.L[i] = buf.L[i] * (1 - wIn) + targetL * wIn;
    buf.R[i] = buf.R[i] * (1 - wIn) + targetR * wIn;
  }
}

// ---------------------------------------------------------------------------
// WAV writer (PCM 16-bit LE)
// ---------------------------------------------------------------------------
function writeWavStereo(filePath, buf) {
  const N = buf.length;
  const dataBytes = N * 2 * 2;
  const out = Buffer.allocUnsafe(44 + dataBytes);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8);
  out.write('fmt ', 12);
  out.writeUInt32LE(16, 16); // PCM fmt chunk size
  out.writeUInt16LE(1, 20); // PCM format
  out.writeUInt16LE(2, 22); // stereo
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 4, 28); // byte rate
  out.writeUInt16LE(4, 32); // block align
  out.writeUInt16LE(16, 34); // bits per sample
  out.write('data', 36);
  out.writeUInt32LE(dataBytes, 40);

  let p = 44;
  for (let i = 0; i < N; i++) {
    const l = Math.max(-1, Math.min(1, buf.L[i]));
    const r = Math.max(-1, Math.min(1, buf.R[i]));
    out.writeInt16LE(Math.round(l * 32767), p);
    out.writeInt16LE(Math.round(r * 32767), p + 2);
    p += 4;
  }
  fs.writeFileSync(filePath, out);
  return out.length;
}

function writeWavMono(filePath, arr) {
  const N = arr.length;
  const dataBytes = N * 2;
  const out = Buffer.allocUnsafe(44 + dataBytes);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8);
  out.write('fmt ', 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(dataBytes, 40);
  let p = 44;
  for (let i = 0; i < N; i++) {
    const s = Math.max(-1, Math.min(1, arr[i]));
    out.writeInt16LE(Math.round(s * 32767), p);
    p += 2;
  }
  fs.writeFileSync(filePath, out);
  return out.length;
}

// ---------------------------------------------------------------------------
// Pattern Helpers
// ---------------------------------------------------------------------------
function arpChord(buf, startSec, beatSec, notes, pattern, fn, vel = 0.35, jitter = 0.008, rng = Math.random) {
  pattern.forEach((step, idx) => {
    if (step === null) return;
    const midi = notes[step % notes.length] + Math.floor(step / notes.length) * 12;
    const t = startSec + idx * beatSec + (rng() - 0.5) * jitter;
    fn(buf, t, midi, beatSec * 1.4, vel * (0.88 + rng() * 0.22));
  });
}

function playMelody(buf, startSec, beatSec, seq, fn, vel = 0.42, jitter = 0.008, rng = Math.random) {
  // seq: array of [beatOffset, noteName, durBeats, velScale?]
  for (const item of seq) {
    const [offset, note, dur, vs = 1] = item;
    if (!note) continue;
    const t = startSec + offset * beatSec + (rng() - 0.5) * jitter;
    fn(buf, t, midiOf(note), dur * beatSec, vel * vs);
  }
}

// ---------------------------------------------------------------------------
// 13 Original Story-Matched Soundtrack Loops
// ---------------------------------------------------------------------------
const TRACKS = [
  // 1. CH01 SC01 — School Campus & Ground (bright morning sunlight, innocence)
  {
    file: 'school-breeze.wav',
    bpm: 96,
    bars: 16,
    targetRms: 0.135,
    reverb: { wet: 0.29, decay: 0.75, damp: 0.36 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'C3', ch: ['C4', 'E4', 'G4', 'B4'] },
        { bass: 'G2', ch: ['D4', 'G4', 'B4', 'D5'] },
        { bass: 'A2', ch: ['C4', 'E4', 'G4', 'C5'] },
        { bass: 'F2', ch: ['C4', 'F4', 'A4', 'C5'] },
      ];
      for (let b = 0; b < 16; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        const swell = b >= 8 ? 1.12 : 0.92;
        playWarmBass(buf, t, midiOf(chord.bass), 3.6 * beat, 0.32);
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 1, 3, 2],
          (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.05, rng }),
          0.3 * swell,
          0.008,
          rng
        );
        if (b >= 4) {
          playAiryPad(buf, t, ch[2] + 12, 3.8 * beat, 0.16, { pan: b % 2 === 0 ? -0.35 : 0.35 });
          playPluck(buf, t + beat * 1.5, ch[1] + 12, beat * 1.6, 0.22, { pan: 0.3 });
          playPluck(buf, t + beat * 3.0, ch[3], beat * 1.2, 0.18, { pan: -0.3 });
        }
        if (b % 2 === 1 && b >= 8) {
          playStringChord(buf, t, ch.slice(0, 3), 7.4 * beat, 0.18, { attackSec: 0.6, cutoff: 1200 });
        }
      }
      // Innocent schoolyard motif
      const melA = [
        [0, 'E5', 1.2, 1], [1.5, 'G5', 1, 0.9], [2.5, 'A5', 1.3, 1],
        [4, 'G5', 1.5, 0.95], [6, 'D5', 1.8, 0.85],
        [8, 'C5', 1.0, 0.9], [9.5, 'E5', 1.0, 0.95], [11, 'G5', 1.5, 1],
        [12.5, 'F5', 1.0, 0.9], [14, 'E5', 1.0, 0.85], [15, 'D5', 1.2, 0.8],
      ];
      playMelody(buf, 0, beat, melA, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { sustain: 1.4, rng }), 0.34, 0.008, rng);
      playMelody(buf, 8 * 4 * beat, beat, melA, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { sustain: 1.5, brightness: 1.1, rng }), 0.36, 0.008, rng);
      playMelody(buf, 8 * 4 * beat, beat, melA.map(([o, n, d]) => [o + 0.5, n, d, 0.65]), (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm + 12, dd, vv, { pan: 0.42 }), 0.17, 0.01, rng);
    },
  },

  // 2. CH01 SC02-03 & CH02 SC02 — Classroom Banter (playful, bold, teasing)
  {
    file: 'classroom-banter.wav',
    bpm: 104,
    bars: 16,
    targetRms: 0.145,
    reverb: { wet: 0.22, decay: 0.68, damp: 0.42 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'G2', ch: ['G3', 'B3', 'D4', 'F#4'] },
        { bass: 'E2', ch: ['G3', 'B3', 'D4', 'E4'] },
        { bass: 'C3', ch: ['G3', 'C4', 'E4', 'B4'] },
        { bass: 'D3', ch: ['F#3', 'A3', 'C4', 'E4'] },
      ];
      for (let b = 0; b < 16; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        // Bouncy bass
        playWarmBass(buf, t, midiOf(chord.bass), 1.4 * beat, 0.36);
        playWarmBass(buf, t + 2 * beat, midiOf(chord.bass) + 7, 1.1 * beat, 0.25);
        // Light offbeat Rhodes stabs
        playRhodes(buf, t + 0.5 * beat, ch[0] + 12, 0.6 * beat, 0.26, { pan: -0.25 });
        playRhodes(buf, t + 0.5 * beat, ch[2] + 12, 0.6 * beat, 0.24, { pan: 0.25 });
        playRhodes(buf, t + 1.5 * beat, ch[1] + 12, 0.7 * beat, 0.24, { pan: -0.2 });
        playRhodes(buf, t + 2.5 * beat, ch[0] + 12, 0.65 * beat, 0.27, { pan: 0.22 });
        playRhodes(buf, t + 3.5 * beat, ch[3], 0.55 * beat, 0.22, { pan: -0.3 });
        // Gentle cheerful shaker/brush ticks
        for (let k = 0; k < 8; k++) {
          playSoftTick(buf, t + k * 0.5 * beat, k % 2 === 1 ? 0.13 : 0.06, k % 2 === 0 ? -0.35 : 0.35, rng);
        }
        // Plucked sparkle
        if (b >= 4) {
          arpChord(
            buf,
            t,
            beat * 0.5,
            ch.map((x) => x + 12),
            [0, null, 2, 1, null, 3, 2, null],
            (bf, tt, mm, dd, vv) => playPluck(bf, tt, mm, dd, vv, { pan: -0.28 }),
            0.22,
            0.008,
            rng
          );
        }
      }
      const tease = [
        [0, 'B4', 0.45], [0.5, 'D5', 0.45], [1, 'G5', 0.8], [2.5, 'F#5', 0.45], [3, 'E5', 0.7],
        [4, 'D5', 0.5], [4.5, 'B4', 0.5], [5, 'E5', 0.8], [6.5, 'D5', 0.45], [7, 'B4', 0.8],
        [8, 'C5', 0.5], [8.5, 'E5', 0.5], [9, 'G5', 0.75], [10.5, 'A5', 0.45], [11, 'G5', 0.8],
        [12, 'F#5', 0.7], [13, 'E5', 0.5], [14, 'D5', 0.8], [15, 'A4', 0.7],
      ];
      playMelody(buf, 0, beat, tease, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: 0.34 }), 0.27, 0.007, rng);
      playMelody(buf, 4 * 4 * beat, beat, tease, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.15, sustain: 0.7, rng }), 0.31, 0.007, rng);
      playMelody(buf, 8 * 4 * beat, beat, tease.map(([o, n, d]) => [o, n, d, 0.9]), (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm + 12, dd, vv, { pan: -0.35 }), 0.22, 0.007, rng);
      playMelody(buf, 12 * 4 * beat, beat, tease, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.2, sustain: 0.8, rng }), 0.33, 0.007, rng);
    },
  },

  // 3. CH01 SC04 & romantic choice blooms — First Spark (tender, shy butterflies)
  {
    file: 'first-spark.wav',
    bpm: 80,
    bars: 12,
    targetRms: 0.135,
    reverb: { wet: 0.36, decay: 0.8, damp: 0.32 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'F2', ch: ['F3', 'A3', 'C4', 'E4'] },
        { bass: 'C3', ch: ['G3', 'C4', 'E4', 'G4'] },
        { bass: 'D3', ch: ['F3', 'A3', 'C4', 'E4'] },
        { bass: 'Bb2', ch: ['F3', 'Bb3', 'D4', 'A4'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        const swell = b >= 4 && b < 10 ? 1.15 : 0.92;
        playWarmBass(buf, t, midiOf(chord.bass), 3.7 * beat, 0.3);
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 3, 1, 2],
          (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.92, sustain: 1.65, rng }),
          0.31 * swell,
          0.012,
          rng
        );
        if (b >= 4) {
          playStringChord(buf, t, [ch[0], ch[1] + 12, ch[2] + 12], 3.9 * beat, 0.22, {
            attackSec: 0.65,
            releaseSec: 0.9,
            cutoff: 1050,
          });
        }
      }
      const mel = [
        [0.5, 'A5', 1.4], [2, 'G5', 1.2], [3.5, 'F5', 1.1],
        [4.5, 'E5', 1.4], [6, 'G5', 1.6],
        [8, 'F5', 1.2], [9.5, 'A5', 1.3], [11, 'C6', 1.4],
        [12.5, 'Bb5', 1.2], [14, 'A5', 1.2], [15.2, 'G5', 1.1],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { sustain: 1.9, brightness: 0.9, rng }), 0.36, 0.012, rng);
      playMelody(buf, 4 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: 0.36 }), 0.24, 0.012, rng);
      playMelody(buf, 8 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { sustain: 2.0, brightness: 0.98, rng }), 0.38, 0.012, rng);
    },
  },

  // 4. CH02 SC01 & SC03 warning — Corridor Tension (jealousy, whispers, betrayal)
  {
    file: 'corridor-tension.wav',
    bpm: 88,
    bars: 12,
    targetRms: 0.132,
    reverb: { wet: 0.34, decay: 0.78, damp: 0.45 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'D2', ch: ['D3', 'F3', 'A3', 'E4'] },
        { bass: 'Bb1', ch: ['D3', 'F3', 'A3', 'C4'] },
        { bass: 'G2', ch: ['D3', 'G3', 'Bb3', 'D4'] },
        { bass: 'A1', ch: ['C#3', 'E3', 'G3', 'A3'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        // Focused bowed cello pulse with faster attack
        playStringVoice(buf, t, midiOf(chord.bass) + 12, 3.8 * beat, 0.28, {
          pan: -0.22,
          attackSec: 0.28,
          releaseSec: 0.55,
          cutoff: 680,
          vibratoDepth: 0.0045,
        });
        playStringVoice(buf, t, midiOf(chord.bass) + 19, 3.6 * beat, 0.16, {
          pan: 0.28,
          attackSec: 0.38,
          releaseSec: 0.6,
          cutoff: 760,
        });
        // Rhythmic minor piano pulse
        playFeltPiano(buf, t, ch[1] + 12, beat * 1.6, 0.31, { brightness: 0.84, sustain: 1.3, rng });
        playFeltPiano(buf, t + beat * 1.0, ch[2] + 12, beat * 1.4, 0.26, { brightness: 0.78, sustain: 1.2, rng });
        playFeltPiano(buf, t + beat * 2.0, ch[1] + 12, beat * 1.3, 0.27, { brightness: 0.8, sustain: 1.2, rng });
        playFeltPiano(buf, t + beat * 3.0, ch[3] + 12, beat * 1.2, 0.28, { brightness: 0.85, sustain: 1.2, rng });
        if (b >= 4 && b < 10) {
          playWarmBass(buf, t + beat * 2, midiOf(chord.bass), beat * 0.7, 0.29);
        }
      }
      const motif = [
        [1, 'F5', 1.4], [2.8, 'E5', 1.2], [4.5, 'D5', 2.0],
        [9, 'Bb4', 1.4], [10.8, 'A4', 1.8], [13.5, 'C#5', 1.6],
      ];
      playMelody(buf, 0, beat, motif, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.7, sustain: 2.0, rng }), 0.29, 0.015, rng);
      playMelody(buf, 6 * 4 * beat, beat, motif, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.76, sustain: 2.1, rng }), 0.31, 0.015, rng);
    },
  },

  // 5. CH02 SC04 — Lockdown & Letting Go (melancholic flowing piano + warm strings)
  {
    file: 'lockdown-rain.wav',
    bpm: 76,
    bars: 10,
    targetRms: 0.128,
    reverb: { wet: 0.4, decay: 0.82, damp: 0.4 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'A2', ch: ['A3', 'C4', 'E4', 'B4'] },
        { bass: 'F2', ch: ['A3', 'C4', 'E4', 'G4'] },
        { bass: 'C3', ch: ['G3', 'C4', 'E4', 'G4'] },
        { bass: 'G2', ch: ['G3', 'B3', 'D4', 'F#4'] },
        { bass: 'D2', ch: ['F3', 'A3', 'C4', 'E4'] },
      ];
      for (let b = 0; b < 10; b++) {
        const chord = prog[b % 5];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        playStringChord(buf, t, [midiOf(chord.bass) + 12, ch[0], ch[1]], 3.95 * beat, 0.2, {
          attackSec: 0.35,
          releaseSec: 0.85,
          cutoff: 820,
        });
        playFeltPiano(buf, t, ch[0], beat * 2.5, 0.32, { brightness: 0.72, sustain: 2.0, rng });
        playFeltPiano(buf, t + beat * 1.0, ch[1], beat * 2.0, 0.28, { brightness: 0.72, sustain: 1.8, rng });
        playFeltPiano(buf, t + beat * 2.0, ch[2], beat * 1.8, 0.29, { brightness: 0.76, sustain: 1.8, rng });
        playFeltPiano(buf, t + beat * 3.0, ch[3], beat * 1.5, 0.25, { brightness: 0.7, sustain: 1.7, rng });
      }
      const mel = [
        [1, 'E5', 2.2], [3.5, 'D5', 1.4], [5, 'C5', 2.5], [8, 'B4', 1.5], [10, 'C5', 2.4],
        [13.5, 'G4', 2.2], [16.5, 'A4', 2.6],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.68, sustain: 2.5, rng }), 0.33, 0.02, rng);
      playMelody(buf, 5 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.72, sustain: 2.6, rng }), 0.35, 0.02, rng);
    },
  },

  // 6. CH03 SC01 — Quiet Longing (distance, separate schools, wistful hope)
  {
    file: 'quiet-longing.wav',
    bpm: 82,
    bars: 12,
    targetRms: 0.13,
    reverb: { wet: 0.4, decay: 0.81, damp: 0.36 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'E2', ch: ['E3', 'G3', 'B3', 'F#4'] },
        { bass: 'C3', ch: ['E3', 'G3', 'B3', 'D4'] },
        { bass: 'G2', ch: ['G3', 'B3', 'D4', 'F#4'] },
        { bass: 'D3', ch: ['F#3', 'A3', 'D4', 'E4'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        playWarmBass(buf, t, midiOf(chord.bass), 3.7 * beat, 0.28);
        arpChord(
          buf,
          t,
          beat,
          ch,
          [0, 2, 1, 3],
          (bf, tt, mm, dd, vv) => playPluck(bf, tt, mm + 12, dd * 1.4, vv, { pan: b % 2 === 0 ? -0.32 : 0.32 }),
          0.27,
          0.015,
          rng
        );
        if (b >= 3) {
          playAiryPad(buf, t, ch[1] + 12, 3.8 * beat, 0.18, { pan: -0.2 });
          playStringChord(buf, t, [ch[0], ch[2]], 3.9 * beat, 0.18, { attackSec: 0.8, cutoff: 950 });
        }
      }
      const mel = [
        [0.5, 'B4', 1.8], [2.5, 'D5', 1.4], [4, 'E5', 2.0],
        [6.5, 'D5', 1.3], [8, 'B4', 1.8], [10.5, 'A4', 1.6],
        [12.5, 'G4', 2.2], [15, 'F#4', 1.5],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm + 12, dd, vv, { brightness: 0.78, sustain: 2.0, rng }), 0.3, 0.016, rng);
      playMelody(buf, 4 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.82, sustain: 2.1, rng }), 0.34, 0.016, rng);
      playMelody(buf, 8 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm + 12, dd, vv, { brightness: 0.8, sustain: 2.2, rng }), 0.32, 0.016, rng);
    },
  },

  // 7. CH03 SC03 (after "No, I'm not interested") — Unspoken Ache (deep quiet hurt)
  {
    file: 'unspoken-ache.wav',
    bpm: 74,
    bars: 10,
    targetRms: 0.122,
    reverb: { wet: 0.42, decay: 0.82, damp: 0.38 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'B1', ch: ['B2', 'D3', 'F#3', 'A3'] },
        { bass: 'G2', ch: ['B2', 'D3', 'F#3', 'B3'] },
        { bass: 'D2', ch: ['A2', 'D3', 'F#3', 'E4'] },
        { bass: 'A1', ch: ['A2', 'C#3', 'E3', 'G#3'] },
        { bass: 'E2', ch: ['B2', 'E3', 'G3', 'F#4'] },
      ];
      for (let b = 0; b < 10; b++) {
        const chord = prog[b % 5];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        // Intimate cello sustain with responsive attack
        playStringVoice(buf, t, midiOf(chord.bass) + 12, 3.9 * beat, 0.27, {
          pan: -0.18,
          attackSec: 0.38,
          releaseSec: 0.9,
          cutoff: 640,
          vibratoDepth: 0.0042,
        });
        playFeltPiano(buf, t, ch[0] + 12, beat * 2.8, 0.29, { brightness: 0.65, sustain: 2.2, rng });
        playFeltPiano(buf, t + beat * 1.5, ch[2] + 12, beat * 2.2, 0.27, { brightness: 0.68, sustain: 2.0, rng });
        playFeltPiano(buf, t + beat * 2.75, ch[1] + 12, beat * 1.6, 0.24, { brightness: 0.65, sustain: 1.9, rng });
        if (b >= 5) {
          playAiryPad(buf, t, ch[3] + 12, 3.5 * beat, 0.11, { pan: 0.28 });
        }
      }
      const mel = [
        [1, 'F#5', 2.4], [4, 'E5', 2.0], [7, 'D5', 2.8],
        [11, 'C#5', 2.2], [14, 'B4', 3.0],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.64, sustain: 2.8, rng }), 0.31, 0.02, rng);
      playMelody(buf, 5 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.68, sustain: 2.9, rng }), 0.33, 0.02, rng);
    },
  },

  // 8. CH03 SC02 & playful ending — Reunion Spark (bright joyful reunion!)
  {
    file: 'reunion-spark.wav',
    bpm: 92,
    bars: 14,
    targetRms: 0.145,
    reverb: { wet: 0.28, decay: 0.74, damp: 0.34 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'D3', ch: ['D4', 'F#4', 'A4', 'C#5'] },
        { bass: 'A2', ch: ['E4', 'A4', 'C#5', 'E5'] },
        { bass: 'B2', ch: ['D4', 'F#4', 'A4', 'D5'] },
        { bass: 'G2', ch: ['D4', 'G4', 'B4', 'F#5'] },
      ];
      for (let b = 0; b < 14; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        playWarmBass(buf, t, midiOf(chord.bass), 3.4 * beat, 0.33);
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 3, 1, 2],
          (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.12, sustain: 1.25, rng }),
          0.3,
          0.008,
          rng
        );
        if (b >= 4) {
          playPluck(buf, t, ch[0] + 12, beat * 1.2, 0.22, { pan: -0.3 });
          playPluck(buf, t + beat * 2, ch[2] + 12, beat * 1.2, 0.22, { pan: 0.3 });
          playStringChord(buf, t, ch.slice(0, 3), 3.8 * beat, 0.19, { attackSec: 0.55, cutoff: 1250 });
        }
        if (b >= 8) {
          for (let k = 0; k < 4; k++) {
            playSoftTick(buf, t + k * beat + beat * 0.5, 0.09, k % 2 === 0 ? -0.3 : 0.3, rng);
          }
        }
      }
      const mel = [
        [0, 'F#5', 0.9], [1, 'A5', 0.9], [2, 'D6', 1.6],
        [4, 'C#6', 1.0], [5.5, 'A5', 1.0], [7, 'E5', 1.2],
        [8, 'F#5', 1.0], [9, 'G5', 0.8], [10, 'A5', 1.5],
        [12, 'G5', 1.0], [13.5, 'F#5', 1.0], [14.5, 'E5', 1.2],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: 0.32 }), 0.26, 0.007, rng);
      playMelody(buf, 4 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.15, sustain: 1.3, rng }), 0.35, 0.007, rng);
      playMelody(buf, 8 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: -0.3 }), 0.24, 0.007, rng);
    },
  },

  // 9. CH04 SC01, CH03 SC03 open, CH05 SC01 — College Warmth (cozy evening calls)
  {
    file: 'college-warmth.wav',
    bpm: 84,
    bars: 12,
    targetRms: 0.132,
    reverb: { wet: 0.33, decay: 0.77, damp: 0.38 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'Eb2', ch: ['G3', 'Bb3', 'D4', 'F4'] },
        { bass: 'C3', ch: ['G3', 'Bb3', 'Eb4', 'G4'] },
        { bass: 'Ab2', ch: ['G3', 'C4', 'Eb4', 'G4'] },
        { bass: 'Bb2', ch: ['F3', 'Ab3', 'C4', 'Eb4'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        playWarmBass(buf, t, midiOf(chord.bass), 3.6 * beat, 0.32);
        // Warm velvet Rhodes chords on beat 1 & gentle offbeat answer
        ch.forEach((n, idx) => {
          playRhodes(buf, t + idx * 0.035, n, beat * 2.8, 0.23, { pan: -0.32 + idx * 0.2 });
        });
        playRhodes(buf, t + beat * 2.5, ch[1] + 12, beat * 1.4, 0.19, { pan: 0.25 });
        playRhodes(buf, t + beat * 3.0, ch[2] + 12, beat * 1.3, 0.17, { pan: -0.2 });
        if (b >= 4) {
          playStringChord(buf, t, ch.slice(0, 3), 3.85 * beat, 0.17, { attackSec: 0.7, cutoff: 980 });
        }
      }
      const mel = [
        [0.5, 'G5', 1.4], [2.2, 'F5', 1.0], [3.5, 'Eb5', 1.4],
        [5.5, 'D5', 1.4], [7.2, 'Eb5', 1.5],
        [9, 'Bb4', 1.2], [10.5, 'C5', 1.2], [12, 'Eb5', 1.8],
        [14.2, 'F5', 1.5],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.85, sustain: 1.7, rng }), 0.28, 0.014, rng);
      playMelody(buf, 4 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.9, sustain: 1.8, rng }), 0.31, 0.014, rng);
      playMelody(buf, 8 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: 0.35 }), 0.18, 0.014, rng);
    },
  },

  // 10. CH04 SC02 — Playful Jealousy (WhatsApp status test! cheeky, bouncy, cute panic)
  {
    file: 'playful-jealousy.wav',
    bpm: 108,
    bars: 16,
    targetRms: 0.142,
    reverb: { wet: 0.21, decay: 0.65, damp: 0.44 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'G2', ch: ['G3', 'Bb3', 'D4', 'F4'] },
        { bass: 'Eb2', ch: ['G3', 'Bb3', 'D4', 'F4'] },
        { bass: 'F2', ch: ['F3', 'A3', 'C4', 'Eb4'] },
        { bass: 'D2', ch: ['F#3', 'A3', 'C4', 'Eb4'] },
      ];
      for (let b = 0; b < 16; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        // Cheeky walking bass bounce
        playWarmBass(buf, t, midiOf(chord.bass), 0.7 * beat, 0.37);
        playWarmBass(buf, t + 1.5 * beat, midiOf(chord.bass) + 3, 0.65 * beat, 0.28);
        playWarmBass(buf, t + 2.5 * beat, midiOf(chord.bass) + 7, 0.7 * beat, 0.3);
        // Short playful staccato plucks & EP
        [0, 1, 2, 3].forEach((k) => {
          playPluck(buf, t + k * beat + (k % 2 ? 0.5 * beat : 0), ch[k % 3] + 12, 0.45 * beat, 0.24, {
            pan: k % 2 === 0 ? -0.36 : 0.36,
          });
          playSoftTick(buf, t + k * beat + 0.5 * beat, 0.12, k % 2 === 0 ? 0.3 : -0.3, rng);
        });
        playRhodes(buf, t + 1 * beat, ch[1] + 12, 0.45 * beat, 0.22, { pan: -0.2 });
        playRhodes(buf, t + 3 * beat, ch[2] + 12, 0.45 * beat, 0.22, { pan: 0.2 });
      }
      const hook = [
        [0, 'D5', 0.4], [0.5, 'Bb4', 0.4], [1, 'F5', 0.6], [2, 'Eb5', 0.4], [2.5, 'D5', 0.6],
        [4, 'C5', 0.4], [4.5, 'D5', 0.4], [5, 'Eb5', 0.6], [6, 'G5', 0.7],
        [8, 'F5', 0.4], [8.5, 'D5', 0.4], [9, 'C5', 0.65], [10.5, 'A4', 0.6],
        [12, 'Bb4', 0.45], [12.5, 'C5', 0.45], [13, 'D5', 0.85], [14.5, 'A4', 0.6],
      ];
      playMelody(buf, 0, beat, hook, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm, dd, vv, { pan: -0.28 }), 0.25, 0.006, rng);
      playMelody(buf, 4 * 4 * beat, beat, hook, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.18, sustain: 0.48, rng }), 0.32, 0.006, rng);
      playMelody(buf, 8 * 4 * beat, beat, hook, (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm + 12, dd, vv, { pan: 0.32 }), 0.22, 0.006, rng);
      playMelody(buf, 12 * 4 * beat, beat, hook, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.2, sustain: 0.55, rng }), 0.34, 0.006, rng);
    },
  },

  // 11. CH04 SC03 & CH05 SC02 peak — Midnight Promise ("Will you marry me?" lush Tamil-ballad feel)
  {
    file: 'midnight-promise.wav',
    bpm: 68,
    bars: 10,
    targetRms: 0.145,
    reverb: { wet: 0.42, decay: 0.84, damp: 0.3 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'Ab2', ch: ['Ab3', 'C4', 'Eb4', 'G4'] },
        { bass: 'F2', ch: ['Ab3', 'C4', 'Eb4', 'Ab4'] },
        { bass: 'Db2', ch: ['F3', 'Ab3', 'C4', 'Eb4'] },
        { bass: 'Eb2', ch: ['G3', 'Bb3', 'Db4', 'F4'] },
        { bass: 'C2', ch: ['G3', 'C4', 'Eb4', 'Bb4'] },
      ];
      for (let b = 0; b < 10; b++) {
        const chord = prog[b % 5];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        const swell = b >= 4 ? 1.18 : 0.92;
        playWarmBass(buf, t, midiOf(chord.bass), 3.85 * beat, 0.33 * swell);
        // Sweeping romantic ballad strings
        playStringChord(buf, t, [midiOf(chord.bass) + 12, ...ch.slice(0, 3)], 3.95 * beat, 0.28 * swell, {
          attackSec: 0.72,
          releaseSec: 0.95,
          cutoff: b >= 4 ? 1320 : 980,
          vibratoDepth: 0.0042,
        });
        // Rolling arpeggiated grand felt piano
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 1, 3, 2],
          (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.92, sustain: 2.0, rng }),
          0.31 * swell,
          0.012,
          rng
        );
        // Starry celesta harmonics at midnight
        if (b % 2 === 0) {
          playMusicBox(buf, t + beat * 2.5, ch[3] + 12, 2.2 * beat, 0.16, { pan: b % 4 === 0 ? 0.45 : -0.45 });
        }
      }
      const mel = [
        [0.5, 'C6', 1.6], [2.2, 'Bb5', 1.2], [3.5, 'Ab5', 1.5],
        [5.2, 'G5', 1.3], [6.8, 'Ab5', 1.4], [8.5, 'Eb5', 2.0],
        [11, 'F5', 1.4], [12.5, 'G5', 1.4], [14.2, 'Ab5', 2.2],
        [17, 'Eb5', 1.6], [19, 'C5', 1.5],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.96, sustain: 2.3, rng }), 0.37, 0.014, rng);
      playMelody(buf, 5 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.05, sustain: 2.4, rng }), 0.41, 0.014, rng);
      playMelody(buf, 5 * 4 * beat, beat, mel.map(([o, n, d]) => [o, n, d, 0.55]), (bf, tt, mm, dd, vv) => playStringVoice(bf, tt, mm, dd * 1.1, vv, { pan: 0.15, attackSec: 0.28, releaseSec: 0.65, cutoff: 1450 }), 0.24, 0.012, rng);
    },
  },

  // 12. CH04 SC04 & emotional ending resolve — Amma's Blessing (warm morning peace & home)
  {
    file: 'amma-blessing.wav',
    bpm: 76,
    bars: 12,
    targetRms: 0.132,
    reverb: { wet: 0.34, decay: 0.78, damp: 0.35 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'G2', ch: ['G3', 'B3', 'D4', 'A4'] },
        { bass: 'D3', ch: ['F#3', 'A3', 'D4', 'G4'] },
        { bass: 'E2', ch: ['G3', 'B3', 'D4', 'G4'] },
        { bass: 'C3', ch: ['G3', 'C4', 'E4', 'G4'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        playWarmBass(buf, t, midiOf(chord.bass), 3.7 * beat, 0.3);
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 1, 2, 0],
          (bf, tt, mm, dd, vv) => playPluck(bf, tt, mm + 12, dd * 1.6, vv, { pan: -0.25 + (b % 2) * 0.5 }),
          0.26,
          0.012,
          rng
        );
        playAiryPad(buf, t, ch[2] + 12, 3.8 * beat, 0.19, { pan: b % 2 === 0 ? 0.3 : -0.3 });
        if (b >= 4) {
          playStringChord(buf, t, ch.slice(0, 3), 3.9 * beat, 0.22, { attackSec: 0.7, cutoff: 1080 });
        }
      }
      const mel = [
        [0, 'D5', 1.5], [1.8, 'G5', 1.5], [3.5, 'F#5', 1.2],
        [5, 'E5', 1.6], [7, 'D5', 1.5],
        [8.8, 'B4', 1.4], [10.5, 'D5', 1.5], [12.2, 'E5', 1.6],
        [14, 'G5', 1.8],
      ];
      playMelody(buf, 0, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.88, sustain: 1.9, rng }), 0.34, 0.012, rng);
      playMelody(buf, 4 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.92, sustain: 2.0, rng }), 0.36, 0.012, rng);
      playMelody(buf, 8 * 4 * beat, beat, mel, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 0.96, sustain: 2.1, rng }), 0.37, 0.012, rng);
    },
  },

  // 13. CH05 SC03 & romantic ending — Forever Finale (1,200 Fights & Nayani & Nayanithan!)
  {
    file: 'forever-finale.wav',
    bpm: 74,
    bars: 12,
    targetRms: 0.15,
    reverb: { wet: 0.38, decay: 0.82, damp: 0.3 },
    build(buf, beat, rng) {
      const prog = [
        { bass: 'D2', ch: ['D3', 'F#3', 'A3', 'C#4'] },
        { bass: 'B1', ch: ['D3', 'F#3', 'A3', 'D4'] },
        { bass: 'G2', ch: ['D3', 'G3', 'B3', 'F#4'] },
        { bass: 'A2', ch: ['E3', 'A3', 'C#4', 'E4'] },
      ];
      for (let b = 0; b < 12; b++) {
        const chord = prog[b % 4];
        const t = b * 4 * beat;
        const ch = chord.ch.map(midiOf);
        const build = b < 4 ? 0.9 : b < 8 ? 1.12 : 1.24;
        playWarmBass(buf, t, midiOf(chord.bass), 3.85 * beat, 0.36 * build);
        // Grand soaring layered strings
        playStringChord(buf, t, [midiOf(chord.bass) + 12, ...ch], 3.95 * beat, 0.27 * build, {
          attackSec: 0.58,
          releaseSec: 0.95,
          cutoff: 1100 + b * 32,
          vibratoDepth: 0.004,
        });
        // Rolling cinematic piano arpeggios
        arpChord(
          buf,
          t,
          beat * 0.5,
          ch,
          [0, 1, 2, 3, 2, 3, 1, 3],
          (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm + 12, dd, vv, { brightness: 1.05, sustain: 1.85, rng }),
          0.29 * build,
          0.01,
          rng
        );
        if (b >= 4) {
          playPluck(buf, t + beat * 1.5, ch[2] + 12, beat * 1.5, 0.2, { pan: 0.35 });
          playPluck(buf, t + beat * 3.0, ch[3] + 12, beat * 1.5, 0.2, { pan: -0.35 });
        }
      }
      // Soaring leitmotif echoing school_breeze & reunion_spark
      const theme = [
        [0, 'F#5', 1.2], [1.5, 'A5', 1.1], [2.8, 'D6', 1.6],
        [4.5, 'C#6', 1.2], [6, 'A5', 1.4], [7.5, 'F#5', 1.2],
        [9, 'G5', 1.1], [10.3, 'A5', 1.1], [11.8, 'B5', 1.5],
        [13.5, 'A5', 1.2], [14.8, 'E5', 1.5],
      ];
      playMelody(buf, 0, beat, theme, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.0, sustain: 2.1, rng }), 0.37, 0.01, rng);
      playMelody(buf, 4 * 4 * beat, beat, theme, (bf, tt, mm, dd, vv) => playStringVoice(bf, tt, mm, dd * 1.12, vv, { pan: 0, attackSec: 0.24, releaseSec: 0.65, cutoff: 1550 }), 0.33, 0.01, rng);
      playMelody(buf, 4 * 4 * beat, beat, theme.map(([o, n, d]) => [o, n, d, 0.85]), (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.08, sustain: 2.2, rng }), 0.37, 0.01, rng);
      playMelody(buf, 8 * 4 * beat, beat, theme.map(([o, n, d]) => [o + 0.25, n, d, 0.72]), (bf, tt, mm, dd, vv) => playMusicBox(bf, tt, mm + 12, dd, vv, { pan: 0.38 }), 0.23, 0.01, rng);
      playMelody(buf, 8 * 4 * beat, beat, theme, (bf, tt, mm, dd, vv) => playStringVoice(bf, tt, mm, dd * 1.15, vv, { pan: -0.15, attackSec: 0.22, releaseSec: 0.7, cutoff: 1620 }), 0.35, 0.01, rng);
      playMelody(buf, 8 * 4 * beat, beat, theme, (bf, tt, mm, dd, vv) => playFeltPiano(bf, tt, mm, dd, vv, { brightness: 1.1, sustain: 2.2, rng }), 0.39, 0.01, rng);
    },
  },
];

// ---------------------------------------------------------------------------
// 3 Gentle Seamless Ambient Loops (mono 22.05 kHz, 16s each)
// ---------------------------------------------------------------------------
function makePinkNoiseSeamless(N, rng) {
  // Generate raw noise and apply circular smoothing crossfade at boundary
  const arr = new Float32Array(N);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  // Warm up filter for 4000 samples
  for (let i = -4000; i < N; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
    b6 = white * 0.115926;
    if (i >= 0) arr[i] = pink;
  }
  // Equal-power circular crossfade over last 1.2s for invisible loop seam
  const xf = Math.floor(1.2 * SR);
  for (let i = 0; i < xf; i++) {
    const t = i / xf;
    const gOut = Math.cos(t * Math.PI * 0.5);
    const gIn = Math.sin(t * Math.PI * 0.5);
    arr[i] = arr[i] * gIn + arr[N - xf + i] * gOut;
  }
  return arr;
}

function lowPassCircular(arr, cutoffHz, passes = 2) {
  const N = arr.length;
  const rc = 1 / (TAU * cutoffHz);
  const dt = 1 / SR;
  const alpha = dt / (rc + dt);
  for (let p = 0; p < passes; p++) {
    let y = arr[N - 1];
    for (let i = 0; i < N; i++) {
      y += alpha * (arr[i] - y);
      arr[i] = y;
    }
  }
}

function normalizeRmsMono(arr, targetRms) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
  const rms = Math.sqrt(sum / arr.length) || 1e-6;
  const g = targetRms / rms;
  for (let i = 0; i < arr.length; i++) {
    arr[i] = Math.max(-0.8, Math.min(0.8, arr[i] * g));
  }
}

function generateAmbient() {
  const N = 16 * SR;
  const results = [];

  // 1. Campus Breeze — soft moving warm morning wind
  {
    const rng = makeRng(401);
    const a = makePinkNoiseSeamless(N, rng);
    lowPassCircular(a, 520, 2);
    for (let i = 0; i < N; i++) {
      const t = i / N;
      const swell = 0.68 + 0.32 * Math.sin(TAU * 2 * t) * Math.sin(TAU * 1 * t + 0.5);
      a[i] *= swell;
    }
    normalizeRmsMono(a, 0.055);
    const bytes = writeWavMono(path.join(AMBIENT_DIR, 'campus-breeze.wav'), a);
    results.push({ name: 'campus-breeze.wav', dur: 16, bytes });
  }

  // 2. Gentle Rain — cozy muted distant rain against a window
  {
    const rng = makeRng(402);
    const a = makePinkNoiseSeamless(N, rng);
    lowPassCircular(a, 1450, 1);
    const low = makePinkNoiseSeamless(N, makeRng(403));
    lowPassCircular(low, 240, 2);
    for (let i = 0; i < N; i++) {
      const t = i / N;
      const mod = 0.88 + 0.12 * Math.sin(TAU * 1 * t + 1.1);
      a[i] = (a[i] * 0.72 + low[i] * 0.55) * mod;
    }
    normalizeRmsMono(a, 0.068);
    const bytes = writeWavMono(path.join(AMBIENT_DIR, 'gentle-rain.wav'), a);
    results.push({ name: 'gentle-rain.wav', dur: 16, bytes });
  }

  // 3. Night Breeze — rooftop evening wind + faint distant warm cricket pulse
  {
    const rng = makeRng(404);
    const a = makePinkNoiseSeamless(N, rng);
    lowPassCircular(a, 380, 2);
    for (let i = 0; i < N; i++) {
      const t = i / N;
      const sec = i / SR;
      const swell = 0.65 + 0.35 * Math.sin(TAU * 1 * t + 0.2);
      // Very subtle distant evening cricket shimmer (~3.9 kHz modulated softly)
      const pulse = Math.pow(Math.max(0, Math.sin(TAU * 0.375 * sec)), 16);
      const chirp = Math.sin(TAU * 3920 * sec) * (0.5 + 0.5 * Math.sin(TAU * 16 * sec)) * pulse * 0.008;
      a[i] = a[i] * swell + chirp;
    }
    normalizeRmsMono(a, 0.05);
    const bytes = writeWavMono(path.join(AMBIENT_DIR, 'night-breeze.wav'), a);
    results.push({ name: 'night-breeze.wav', dur: 16, bytes });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Execute Synthesis + Seam/Signal Verification
// ---------------------------------------------------------------------------
console.log('Synthesizing OUR JOURNEY dynamic soundtrack...\n');
let totalBytes = 0;

for (let idx = 0; idx < TRACKS.length; idx++) {
  const tr = TRACKS[idx];
  const beatSec = 60 / tr.bpm;
  const durSec = tr.bars * 4 * beatSec;
  const buf = createStereoBuffer(durSec);
  const rng = makeRng(1000 + idx * 73);

  tr.build(buf, beatSec, rng);
  applyCircularReverb(buf, tr.reverb.wet, tr.reverb.decay, tr.reverb.damp);
  masterStereoBuffer(buf, tr.targetRms);

  // Verify no NaN, peak headroom & loop seam jump
  let maxPeak = 0;
  let sumSq = 0;
  let hasBad = false;
  for (let i = 0; i < buf.length; i++) {
    const l = buf.L[i];
    const r = buf.R[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      hasBad = true;
      break;
    }
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > maxPeak) maxPeak = p;
    sumSq += (l * l + r * r) * 0.5;
  }
  const rms = Math.sqrt(sumSq / buf.length);
  const seamDiff = Math.max(
    Math.abs(buf.L[buf.length - 1] - buf.L[0]),
    Math.abs(buf.R[buf.length - 1] - buf.R[0])
  );
  if (hasBad) throw new Error(`NaN/Inf detected in ${tr.file}`);

  const bytes = writeWavStereo(path.join(MUSIC_DIR, tr.file), buf);
  totalBytes += bytes;
  console.log(
    `  [music] ${tr.file.padEnd(22)} ${durSec.toFixed(1).padStart(5)}s  ${(bytes / 1048576).toFixed(2)} MB  RMS=${rms.toFixed(3)}  peak=${maxPeak.toFixed(3)}  seamΔ=${seamDiff.toFixed(4)}`
  );
}

const ambResults = generateAmbient();
for (const a of ambResults) {
  totalBytes += a.bytes;
  console.log(
    `  [amb]   ${a.name.padEnd(22)} ${a.dur.toFixed(1).padStart(5)}s  ${(a.bytes / 1048576).toFixed(2)} MB`
  );
}

console.log(`\nDone! Generated ${TRACKS.length} music loops + ${ambResults.length} ambient loops (${(totalBytes / 1048576).toFixed(2)} MB total).`);
