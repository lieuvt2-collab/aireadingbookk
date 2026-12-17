/**
 * Lyrical, soothing ("nhạc du dương") ambient soundtrack engine
 * Built on Web Audio API with stereo chamber reverb, warm string pads,
 * flowing harp arpeggios, deep acoustic bass, and expressive singing melody.
 * Zero external audio asset dependencies (works offline & instantaneously).
 */

type MusicStateListener = (state: AmbientMusicState) => void;

export interface AmbientMusicState {
  enabled: boolean;
  playing: boolean;
  waitingForGesture: boolean;
}

interface MelodyPhraseNote {
  step: number; // 0..5 inside the 6/8 bar
  midi: number;
  steps: number; // duration in eighth-note steps
  vel?: number;
}

interface ScoreBar {
  bass: number;
  pad: number[];
  arp: number[]; // 6 eighth-note arpeggio midis per bar
  melody: MelodyPhraseNote[];
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const STEP_DURATION_SEC = 0.44; // Gentle swaying 6/8 barcarolle (~2.64s per bar)
const STEPS_PER_BAR = 6;
const LOOKAHEAD_SEC = 0.28;
const SCHEDULER_INTERVAL_MS = 85;

/**
 * 24-bar (~63.4s seamless loop) lyrical ballad in F Major / D Minor:
 * Part A (Bars 1-8): Gentle, tender opening
 * Part B (Bars 9-16): Soaring, heartfelt middle section
 * Part A' (Bars 17-24): Warm, peaceful return & soft cadence
 */
const SCORE_BARS: ScoreBar[] = [
  // === Part A: Nhẹ nhàng, trong trẻo ===
  {
    // 1. Fmaj9
    bass: 41,
    pad: [53, 57, 60, 64],
    arp: [53, 60, 64, 67, 64, 60],
    melody: [
      { step: 0, midi: 69, steps: 2, vel: 0.78 },
      { step: 2, midi: 72, steps: 1, vel: 0.72 },
      { step: 3, midi: 74, steps: 2, vel: 0.84 },
      { step: 5, midi: 72, steps: 1, vel: 0.68 },
    ],
  },
  {
    // 2. Cadd9/E
    bass: 40,
    pad: [52, 55, 60, 62],
    arp: [52, 59, 62, 67, 62, 59],
    melody: [
      { step: 0, midi: 67, steps: 3, vel: 0.76 },
      { step: 3, midi: 69, steps: 2, vel: 0.72 },
      { step: 5, midi: 72, steps: 1, vel: 0.7 },
    ],
  },
  {
    // 3. Dm9
    bass: 38,
    pad: [50, 57, 60, 64],
    arp: [50, 57, 64, 65, 64, 57],
    melody: [
      { step: 0, midi: 69, steps: 2, vel: 0.76 },
      { step: 2, midi: 74, steps: 1, vel: 0.78 },
      { step: 3, midi: 76, steps: 2, vel: 0.86 },
      { step: 5, midi: 74, steps: 1, vel: 0.72 },
    ],
  },
  {
    // 4. Am7
    bass: 45,
    pad: [52, 57, 60, 64],
    arp: [52, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 72, steps: 4, vel: 0.8 },
      { step: 4, midi: 69, steps: 2, vel: 0.66 },
    ],
  },
  {
    // 5. Bbmaj7
    bass: 46,
    pad: [53, 58, 62, 65],
    arp: [53, 58, 62, 65, 62, 58],
    melody: [
      { step: 0, midi: 77, steps: 2, vel: 0.85 },
      { step: 2, midi: 76, steps: 1, vel: 0.76 },
      { step: 3, midi: 74, steps: 2, vel: 0.8 },
      { step: 5, midi: 72, steps: 1, vel: 0.7 },
    ],
  },
  {
    // 6. Fmaj7/A
    bass: 45,
    pad: [53, 57, 60, 64],
    arp: [53, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 72, steps: 3, vel: 0.78 },
      { step: 3, midi: 69, steps: 2, vel: 0.7 },
      { step: 5, midi: 67, steps: 1, vel: 0.64 },
    ],
  },
  {
    // 7. Gm9
    bass: 43,
    pad: [55, 58, 62, 69],
    arp: [55, 58, 62, 65, 62, 58],
    melody: [
      { step: 0, midi: 69, steps: 2, vel: 0.74 },
      { step: 2, midi: 70, steps: 1, vel: 0.72 },
      { step: 3, midi: 69, steps: 2, vel: 0.7 },
      { step: 5, midi: 67, steps: 1, vel: 0.64 },
    ],
  },
  {
    // 8. C9sus4
    bass: 48,
    pad: [55, 58, 60, 62],
    arp: [55, 60, 62, 67, 62, 60],
    melody: [
      { step: 0, midi: 67, steps: 4, vel: 0.74 },
      { step: 4, midi: 69, steps: 2, vel: 0.68 },
    ],
  },

  // === Part B: Dạt dào, bay bổng ===
  {
    // 9. Bbmaj7
    bass: 46,
    pad: [53, 58, 62, 65],
    arp: [53, 58, 62, 69, 65, 62],
    melody: [
      { step: 0, midi: 74, steps: 2, vel: 0.82 },
      { step: 2, midi: 77, steps: 1, vel: 0.84 },
      { step: 3, midi: 79, steps: 2, vel: 0.88 },
      { step: 5, midi: 77, steps: 1, vel: 0.78 },
    ],
  },
  {
    // 10. C7/Bb
    bass: 46,
    pad: [52, 55, 60, 64],
    arp: [52, 58, 60, 67, 64, 60],
    melody: [
      { step: 0, midi: 76, steps: 3, vel: 0.84 },
      { step: 3, midi: 72, steps: 2, vel: 0.76 },
      { step: 5, midi: 74, steps: 1, vel: 0.74 },
    ],
  },
  {
    // 11. Am7
    bass: 45,
    pad: [52, 57, 60, 64],
    arp: [52, 57, 60, 67, 64, 60],
    melody: [
      { step: 0, midi: 76, steps: 2, vel: 0.84 },
      { step: 2, midi: 79, steps: 1, vel: 0.88 },
      { step: 3, midi: 81, steps: 2, vel: 0.9 },
      { step: 5, midi: 79, steps: 1, vel: 0.78 },
    ],
  },
  {
    // 12. Dm9
    bass: 38,
    pad: [50, 57, 60, 64],
    arp: [50, 57, 64, 69, 64, 57],
    melody: [
      { step: 0, midi: 77, steps: 3, vel: 0.86 },
      { step: 3, midi: 76, steps: 2, vel: 0.78 },
      { step: 5, midi: 74, steps: 1, vel: 0.72 },
    ],
  },
  {
    // 13. Gm7
    bass: 43,
    pad: [53, 58, 62, 65],
    arp: [55, 58, 62, 65, 62, 58],
    melody: [
      { step: 0, midi: 74, steps: 2, vel: 0.8 },
      { step: 2, midi: 72, steps: 1, vel: 0.74 },
      { step: 3, midi: 70, steps: 2, vel: 0.76 },
      { step: 5, midi: 69, steps: 1, vel: 0.7 },
    ],
  },
  {
    // 14. C9
    bass: 48,
    pad: [52, 58, 62, 67],
    arp: [52, 58, 62, 64, 62, 58],
    melody: [
      { step: 0, midi: 67, steps: 2, vel: 0.74 },
      { step: 2, midi: 69, steps: 1, vel: 0.72 },
      { step: 3, midi: 72, steps: 2, vel: 0.78 },
      { step: 5, midi: 74, steps: 1, vel: 0.74 },
    ],
  },
  {
    // 15. Fmaj7
    bass: 41,
    pad: [53, 57, 60, 64],
    arp: [53, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 72, steps: 4, vel: 0.8 },
      { step: 4, midi: 69, steps: 2, vel: 0.7 },
    ],
  },
  {
    // 16. C9sus4
    bass: 48,
    pad: [55, 58, 60, 62],
    arp: [55, 60, 62, 65, 62, 60],
    melody: [
      { step: 0, midi: 67, steps: 3, vel: 0.74 },
      { step: 3, midi: 72, steps: 3, vel: 0.72 },
    ],
  },

  // === Part A': Êm đềm, lắng đọng ===
  {
    // 17. Dm9
    bass: 38,
    pad: [50, 57, 60, 64],
    arp: [50, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 69, steps: 2, vel: 0.76 },
      { step: 2, midi: 72, steps: 1, vel: 0.74 },
      { step: 3, midi: 77, steps: 2, vel: 0.84 },
      { step: 5, midi: 76, steps: 1, vel: 0.74 },
    ],
  },
  {
    // 18. Am7/C
    bass: 48,
    pad: [52, 57, 60, 64],
    arp: [52, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 76, steps: 3, vel: 0.78 },
      { step: 3, midi: 72, steps: 3, vel: 0.72 },
    ],
  },
  {
    // 19. Bbmaj7
    bass: 46,
    pad: [53, 58, 62, 65],
    arp: [53, 58, 62, 65, 62, 58],
    melody: [
      { step: 0, midi: 74, steps: 2, vel: 0.78 },
      { step: 2, midi: 72, steps: 1, vel: 0.72 },
      { step: 3, midi: 70, steps: 2, vel: 0.74 },
      { step: 5, midi: 69, steps: 1, vel: 0.68 },
    ],
  },
  {
    // 20. Fmaj7/A
    bass: 45,
    pad: [53, 57, 60, 64],
    arp: [53, 57, 60, 64, 60, 57],
    melody: [
      { step: 0, midi: 72, steps: 3, vel: 0.76 },
      { step: 3, midi: 69, steps: 3, vel: 0.7 },
    ],
  },
  {
    // 21. Gm9
    bass: 43,
    pad: [55, 58, 62, 69],
    arp: [55, 58, 62, 65, 62, 58],
    melody: [
      { step: 0, midi: 67, steps: 2, vel: 0.72 },
      { step: 2, midi: 69, steps: 1, vel: 0.7 },
      { step: 3, midi: 70, steps: 2, vel: 0.74 },
      { step: 5, midi: 69, steps: 1, vel: 0.68 },
    ],
  },
  {
    // 22. C9
    bass: 48,
    pad: [52, 55, 58, 62],
    arp: [52, 58, 60, 62, 60, 58],
    melody: [
      { step: 0, midi: 67, steps: 3, vel: 0.7 },
      { step: 3, midi: 64, steps: 2, vel: 0.64 },
      { step: 5, midi: 67, steps: 1, vel: 0.66 },
    ],
  },
  {
    // 23. Fmaj9
    bass: 41,
    pad: [53, 57, 60, 64],
    arp: [53, 60, 64, 67, 64, 60],
    melody: [
      { step: 0, midi: 69, steps: 4, vel: 0.76 },
      { step: 4, midi: 67, steps: 2, vel: 0.64 },
    ],
  },
  {
    // 24. Fmaj9 (lắng dịu)
    bass: 41,
    pad: [53, 57, 60, 64],
    arp: [53, 60, 64, 67, 64, 60],
    melody: [{ step: 0, midi: 65, steps: 5.5, vel: 0.74 }],
  },
];

function createWarmReverbImpulse(ctx: AudioContext, durationSec = 2.6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const fadeSamples = Math.max(1, Math.floor(sampleRate * 0.045));

  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    let lpState = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      // Smooth warm decay curve with soft cosine swell at the start
      const attack = i < fadeSamples ? Math.sin((i / fadeSamples) * (Math.PI / 2)) : 1;
      const decay = Math.pow(1 - t, 2.55);
      const white = Math.random() * 2 - 1;
      // Gentle one-pole lowpass so hall tail feels velvety, never metallic
      lpState = lpState * 0.76 + white * 0.24;
      data[i] = lpState * attack * decay;
    }
  }
  return impulse;
}

class AmbientMusicEngine {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private timerId: number | null = null;

  private currentBarIndex = 0;
  private currentStepInBar = 0;
  private nextNoteTime = 0;

  private enabled = true;
  private playing = false;
  private waitingForGesture = false;
  private gestureBound = false;
  private listeners = new Set<MusicStateListener>();
  private cleanupGesture: (() => void) | null = null;

  public getState(): AmbientMusicState {
    return {
      enabled: this.enabled,
      playing: this.playing,
      waitingForGesture: this.waitingForGesture,
    };
  }

  public subscribe(listener: MusicStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const mixBus = ctx.createGain();
    mixBus.gain.setValueAtTime(1, ctx.currentTime);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.72, ctx.currentTime);

    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmReverbImpulse(ctx, 2.7);

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.setValueAtTime(1650, ctx.currentTime);
    wetFilter.Q.setValueAtTime(0.4, ctx.currentTime);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.44, ctx.currentTime);

    const warmBusFilter = ctx.createBiquadFilter();
    warmBusFilter.type = 'lowpass';
    warmBusFilter.frequency.setValueAtTime(2200, ctx.currentTime);
    warmBusFilter.Q.setValueAtTime(0.45, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(3, ctx.currentTime);
    compressor.attack.setValueAtTime(0.025, ctx.currentTime);
    compressor.release.setValueAtTime(0.3, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);

    mixBus.connect(dryGain);
    dryGain.connect(warmBusFilter);

    mixBus.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(wetGain);
    wetGain.connect(warmBusFilter);

    warmBusFilter.connect(compressor);
    compressor.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.mixBus = mixBus;
    this.masterGain = master;
    return ctx;
  }

  private connectWithPan(node: AudioNode, panValue: number) {
    if (!this.ctx || !this.mixBus) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, panValue)), this.ctx.currentTime);
      node.connect(panner);
      panner.connect(this.mixBus);
    } else {
      node.connect(this.mixBus);
    }
  }

  private scheduleBassNote(freq: number, startTime: number, duration: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;

    const fund = ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, startTime);

    const subWarmth = ctx.createOscillator();
    subWarmth.type = 'triangle';
    subWarmth.frequency.setValueAtTime(freq * 2, startTime);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.06, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.16, startTime + 0.16);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    fund.connect(env);
    subWarmth.connect(overGain);
    overGain.connect(env);
    this.connectWithPan(env, 0);

    fund.start(startTime);
    subWarmth.start(startTime);
    fund.stop(startTime + duration + 0.08);
    subWarmth.stop(startTime + duration + 0.08);
  }

  private schedulePadChord(midis: number[], startTime: number, barDuration: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const totalDur = barDuration + 1.15;

    midis.forEach((midi, idx) => {
      const freq = midiToFreq(midi);
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(freq, startTime);
      oscB.frequency.setValueAtTime(freq, startTime);
      oscA.detune.setValueAtTime(-4.5, startTime);
      oscB.detune.setValueAtTime(4.5, startTime);

      const env = ctx.createGain();
      const voiceGain = 0.036 / Math.max(1, midis.length * 0.28);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(voiceGain, startTime + 0.85);
      env.gain.setValueAtTime(voiceGain * 0.9, startTime + barDuration * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur);

      oscA.connect(env);
      oscB.connect(env);
      const pan = ((idx % 2 === 0 ? -1 : 1) * (0.14 + idx * 0.06));
      this.connectWithPan(env, pan);

      oscA.start(startTime);
      oscB.start(startTime);
      oscA.stop(startTime + totalDur + 0.08);
      oscB.stop(startTime + totalDur + 0.08);
    });
  }

  private scheduleArpNote(midi: number, startTime: number, stepIndex: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);
    const duration = STEP_DURATION_SEC * 3.4;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(freq, startTime);

    const bodyMix = ctx.createGain();
    bodyMix.gain.setValueAtTime(0.65, startTime);

    const noteFilter = ctx.createBiquadFilter();
    noteFilter.type = 'lowpass';
    noteFilter.frequency.setValueAtTime(1450, startTime);
    noteFilter.frequency.exponentialRampToValueAtTime(480, startTime + duration * 0.85);
    noteFilter.Q.setValueAtTime(0.6, startTime);

    const vel = stepIndex === 0 ? 0.088 : stepIndex === 3 ? 0.082 : 0.068;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(vel, startTime + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(noteFilter);
    body.connect(bodyMix);
    bodyMix.connect(noteFilter);
    noteFilter.connect(env);

    const pan = -0.26 + (stepIndex / Math.max(1, STEPS_PER_BAR - 1)) * 0.52;
    this.connectWithPan(env, pan);

    osc.start(startTime);
    body.start(startTime);
    osc.stop(startTime + duration + 0.06);
    body.stop(startTime + duration + 0.06);
  }

  private scheduleMelodyNote(note: MelodyPhraseNote, startTime: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const freq = midiToFreq(note.midi);
    const duration = Math.max(STEP_DURATION_SEC * 0.9, note.steps * STEP_DURATION_SEC * 1.15);
    const vel = note.vel ?? 0.75;

    // Gentle human rubato micro-offset
    const t0 = startTime + (note.step === 0 ? 0.006 : 0.012);

    // Expressive felt-piano / warm flute hybrid voice
    const mainOsc = ctx.createOscillator();
    mainOsc.type = 'sine';
    mainOsc.frequency.setValueAtTime(freq, t0);

    const warmOsc = ctx.createOscillator();
    warmOsc.type = 'triangle';
    warmOsc.frequency.setValueAtTime(freq, t0);

    const warmMix = ctx.createGain();
    warmMix.gain.setValueAtTime(0.24, t0);

    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(freq * 2, t0);

    const shimmerMix = ctx.createGain();
    shimmerMix.gain.setValueAtTime(0.08, t0);

    // Subtle singing vibrato on longer held notes
    let vibratoLfo: OscillatorNode | null = null;
    if (note.steps >= 2) {
      vibratoLfo = ctx.createOscillator();
      vibratoLfo.type = 'sine';
      vibratoLfo.frequency.setValueAtTime(4.4, t0);

      const vibratoDepth = ctx.createGain();
      vibratoDepth.gain.setValueAtTime(0.0001, t0);
      vibratoDepth.gain.setValueAtTime(0.0001, t0 + 0.22);
      vibratoDepth.gain.linearRampToValueAtTime(freq * 0.0026, t0 + 0.55);

      vibratoLfo.connect(vibratoDepth);
      vibratoDepth.connect(mainOsc.frequency);
      vibratoDepth.connect(warmOsc.frequency);
    }

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(1850, t0);
    toneFilter.frequency.exponentialRampToValueAtTime(720, t0 + duration * 0.9);
    toneFilter.Q.setValueAtTime(0.5, t0);

    const env = ctx.createGain();
    const peak = 0.145 * vel;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.042);
    env.gain.exponentialRampToValueAtTime(peak * 0.62, t0 + Math.min(duration * 0.45, 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.25);

    mainOsc.connect(toneFilter);
    warmOsc.connect(warmMix);
    warmMix.connect(toneFilter);
    shimmerOsc.connect(shimmerMix);
    shimmerMix.connect(toneFilter);
    toneFilter.connect(env);

    this.connectWithPan(env, 0.06);

    const stopAt = t0 + duration + 0.32;
    mainOsc.start(t0);
    warmOsc.start(t0);
    shimmerOsc.start(t0);
    vibratoLfo?.start(t0);

    mainOsc.stop(stopAt);
    warmOsc.stop(stopAt);
    shimmerOsc.stop(stopAt);
    vibratoLfo?.stop(stopAt);
  }

  private scheduleCurrentStep(time: number) {
    const bar = SCORE_BARS[this.currentBarIndex % SCORE_BARS.length];
    const step = this.currentStepInBar;

    if (step === 0) {
      const barDur = STEP_DURATION_SEC * STEPS_PER_BAR;
      this.scheduleBassNote(midiToFreq(bar.bass), time, barDur * 1.15);
      this.schedulePadChord(bar.pad, time, barDur);
    }

    const arpMidi = bar.arp[step % bar.arp.length];
    if (arpMidi) {
      this.scheduleArpNote(arpMidi, time, step);
    }

    for (const note of bar.melody) {
      if (note.step === step) {
        this.scheduleMelodyNote(note, time);
      }
    }

    this.currentStepInBar += 1;
    if (this.currentStepInBar >= STEPS_PER_BAR) {
      this.currentStepInBar = 0;
      this.currentBarIndex = (this.currentBarIndex + 1) % SCORE_BARS.length;
    }
  }

  private runScheduler = () => {
    if (!this.ctx || !this.playing) return;
    // Prevent burst catch-up if tab was suspended
    if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      this.scheduleCurrentStep(this.nextNoteTime);
      this.nextNoteTime += STEP_DURATION_SEC;
    }
  };

  private startLoop() {
    if (this.timerId !== null || !this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.runScheduler();
    this.timerId = window.setInterval(this.runScheduler, SCHEDULER_INTERVAL_MS);
  }

  private stopLoop() {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private bindGestureUnlock() {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;

    const unlock = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[data-music-toggle="true"]')) {
        return;
      }
      this.unbindGestureUnlock();
      if (this.enabled && !this.playing) {
        void this.play();
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
    window.addEventListener('keydown', unlock, { passive: true, capture: true });
    this.cleanupGesture = () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }

  private unbindGestureUnlock() {
    if (this.cleanupGesture) {
      this.cleanupGesture();
      this.cleanupGesture = null;
    }
    this.gestureBound = false;
  }

  /** Attempt initial gentle playback on app load; gracefully falls back to unlocking on first tap/key */
  public initAutoplay() {
    if (!this.enabled) return;
    void this.play();
  }

  public async play() {
    this.enabled = true;
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain) return;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // Blocked until user interaction
    }

    if (ctx.state !== 'running') {
      this.playing = false;
      this.waitingForGesture = true;
      this.bindGestureUnlock();
      this.emit();
      return;
    }

    this.unbindGestureUnlock();
    this.waitingForGesture = false;
    this.playing = true;

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.36, now + 0.75);

    this.startLoop();
    this.emit();
  }

  public pause() {
    this.enabled = false;
    this.waitingForGesture = false;
    this.unbindGestureUnlock();

    if (this.ctx && this.masterGain && this.playing) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.4);
    }

    this.playing = false;
    this.stopLoop();
    this.emit();
  }

  public toggle() {
    if (this.playing) {
      this.pause();
    } else {
      void this.play();
    }
  }
}

export const ambientMusic = new AmbientMusicEngine();
