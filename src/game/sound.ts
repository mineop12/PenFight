import type { PenSkin, SettingsState } from './types';

export type PenSoundStyle = PenSkin['style'];

interface MaterialModalProfile {
  partials: readonly [number, number, number];
  decay: number;
  ringGain: number;
  clickFreq: number;
}

const MATERIAL_PROFILES: Record<PenSoundStyle, MaterialModalProfile> = {
  ballpoint: {
    partials: [1320, 2690, 4240],
    decay: 0.068,
    ringGain: 0.34,
    clickFreq: 1950,
  },
  gel: {
    partials: [1080, 2240, 3580],
    decay: 0.062,
    ringGain: 0.3,
    clickFreq: 1580,
  },
  pencil: {
    partials: [940, 1890, 3120],
    decay: 0.055,
    ringGain: 0.28,
    clickFreq: 1420,
  },
  fountain: {
    partials: [1480, 2940, 4720],
    decay: 0.115,
    ringGain: 0.38,
    clickFreq: 2150,
  },
  metallic: {
    partials: [1860, 3640, 5680],
    decay: 0.165,
    ringGain: 0.44,
    clickFreq: 2750,
  },
  custom: {
    partials: [1220, 2480, 3960],
    decay: 0.072,
    ringGain: 0.34,
    clickFreq: 1800,
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Classroom ambience nodes
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private airSource: AudioBufferSourceNode | null = null;

  // Continuous physics-driven desk slide foley nodes
  private slideSource: AudioBufferSourceNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
  private slideGain: GainNode | null = null;

  private settings: SettingsState = {
    sfxVolume: 0.75,
    ambienceVolume: 0.25,
    muted: false,
    graphicsQuality: 'high',
    showAimGuide: true,
    dragSensitivity: 1.0,
    cameraAngle: 'angled',
  };

  private userInteracted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        this.userInteracted = true;
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || !this.userInteracted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master dynamics compressor so crisp layered impacts never clip
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;
      compressor.connect(ctx.destination);

      const master = ctx.createGain();
      master.gain.value = 0.95;
      master.connect(compressor);
      this.masterBus = master;

      // Procedural warm classroom room reverb (short wood-paneled early reflections + airy tail)
      const irLen = Math.floor(ctx.sampleRate * 0.44);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const env = Math.pow(1 - t, 2.7);
          const raw = (Math.random() * 2 - 1) * env;
          lp = lp * 0.72 + raw * 0.28;
          // Early desk/wall reflection spikes
          const early =
            i === Math.floor(ctx.sampleRate * (0.011 + ch * 0.003)) ||
            i === Math.floor(ctx.sampleRate * (0.024 + ch * 0.005)) ||
            i === Math.floor(ctx.sampleRate * (0.041 + ch * 0.004))
              ? (Math.random() > 0.5 ? 0.48 : -0.48)
              : 0;
          data[i] = lp * 0.55 + early;
        }
      }
      const convolver = ctx.createConvolver();
      convolver.buffer = irBuf;

      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      wet.connect(convolver);
      convolver.connect(compressor);
      this.wetBus = wet;

      // Shared 2-second cached noise buffer for zero-GC transient bursts
      const nLen = Math.floor(ctx.sampleRate * 2.0);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nData = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        nData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nBuf;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private route(node: AudioNode, wetAmount = 0.45): void {
    if (!this.masterBus || !this.wetBus || !this.ctx) return;
    node.connect(this.masterBus);
    if (wetAmount > 0.01) {
      const send = this.ctx.createGain();
      send.gain.value = wetAmount;
      node.connect(send);
      send.connect(this.wetBus);
    }
  }

  public updateSettings(next: SettingsState): void {
    this.settings = next;
    if (this.ambienceGain && this.ctx) {
      const target = next.muted ? 0 : next.ambienceVolume * 0.075;
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    }
    if (next.muted && this.slideGain && this.ctx) {
      this.slideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.ambienceSource || !this.masterBus) return;

    // 1. Warm muffled classroom room-tone bed (filtered brown noise)
    const bufferSize = ctx.sampleRate * 5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 1.9;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 310;

    // 2. Subtle airy window-breeze / hallway room presence
    const airBuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const airData = airBuf.getChannelData(0);
    for (let i = 0; i < airData.length; i++) {
      const mod = 0.65 + 0.35 * Math.sin((i / ctx.sampleRate) * 0.55);
      airData[i] = (Math.random() * 2 - 1) * 0.18 * mod;
    }
    const air = ctx.createBufferSource();
    air.buffer = airBuf;
    air.loop = true;

    const airBand = ctx.createBiquadFilter();
    airBand.type = 'bandpass';
    airBand.frequency.value = 680;
    airBand.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.value = this.settings.muted ? 0 : this.settings.ambienceVolume * 0.075;

    source.connect(filter);
    filter.connect(gain);
    air.connect(airBand);
    airBand.connect(gain);
    gain.connect(this.masterBus);

    source.start();
    air.start();

    this.ambienceSource = source;
    this.airSource = air;
    this.ambienceGain = gain;
  }

  public stopAmbience(): void {
    this.updateDeskSlide(0);
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
      } catch {
        // ignore
      }
      this.ambienceSource.disconnect();
      this.ambienceSource = null;
    }
    if (this.airSource) {
      try {
        this.airSource.stop();
      } catch {
        // ignore
      }
      this.airSource.disconnect();
      this.airSource = null;
    }
    if (this.ambienceGain) {
      this.ambienceGain.disconnect();
      this.ambienceGain = null;
    }
  }

  private get sfxLevel(): number {
    return this.settings.muted ? 0 : this.settings.sfxVolume;
  }

  /**
   * Continuous oak-desk friction whisper scaled by live pen sliding speed (0..1).
   * Silences automatically when speed drops to 0.
   */
  public updateDeskSlide(speedRatio: number): void {
    const vol = this.sfxLevel;
    const clamped = Math.max(0, Math.min(1, speedRatio));

    if (vol <= 0.01 || clamped < 0.06) {
      if (this.slideGain && this.ctx) {
        this.slideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.045);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.masterBus) return;

    if (!this.slideSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 1.9;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      this.route(gain, 0.25);
      src.start();

      this.slideSource = src;
      this.slideFilter = filter;
      this.slideGain = gain;
    }

    if (this.slideFilter && this.slideGain) {
      const now = ctx.currentTime;
      this.slideFilter.frequency.setTargetAtTime(620 + clamped * 1150, now, 0.04);
      this.slideGain.gain.setTargetAtTime(clamped * clamped * 0.11 * vol, now, 0.04);
    }
  }

  /**
   * Authentic 2-stage mechanical click-clack (spring detent + barrel resonance)
   * when picking up a pen or equipping one in the Pen Case.
   */
  public playPenClick(style: PenSoundStyle = 'ballpoint'): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const prof = MATERIAL_PROFILES[style] ?? MATERIAL_PROFILES.ballpoint;
    const jitter = 0.96 + Math.random() * 0.08;

    // Stage 1: initial mechanical latch click
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(prof.clickFreq * jitter, now);
    osc1.frequency.exponentialRampToValueAtTime(prof.clickFreq * 0.34, now + 0.022);
    g1.gain.setValueAtTime(0.18 * vol, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
    osc1.connect(g1);
    this.route(g1, 0.35);
    osc1.start(now);
    osc1.stop(now + 0.03);

    // Stage 2: spring return snap (+28ms)
    const t2 = now + 0.028;
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = style === 'metallic' || style === 'fountain' ? 'sine' : 'triangle';
    osc2.frequency.setValueAtTime(prof.partials[0] * 1.18 * jitter, t2);
    osc2.frequency.exponentialRampToValueAtTime(prof.partials[0] * 0.55, t2 + 0.038);
    g2.gain.setValueAtTime(0.14 * vol, t2);
    g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.042);
    osc2.connect(g2);
    this.route(g2, 0.45);
    osc2.start(t2);
    osc2.stop(t2 + 0.048);
  }

  /**
   * Subtle tactile pullback tension tick as aim power crosses charge thresholds (0..1).
   */
  public playAimTick(power: number): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const p = Math.max(0, Math.min(1, power));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 + p * 680, now);
    osc.frequency.exponentialRampToValueAtTime(280 + p * 260, now + 0.022);

    gain.gain.setValueAtTime((0.065 + p * 0.055) * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

    osc.connect(gain);
    this.route(gain, 0.2);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /**
   * Multi-layered pen flick: crisp fingernail snap + hollow barrel pop +
   * oak desk impulse resonance + velocity-scaled wood-grain slide swoosh.
   */
  public playFlick(power: number, style: PenSoundStyle = 'ballpoint'): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const p = Math.max(0.15, Math.min(1, power));
    const prof = MATERIAL_PROFILES[style] ?? MATERIAL_PROFILES.ballpoint;
    const jitter = 0.94 + Math.random() * 0.12;

    // 1. Fingernail-on-barrel crisp snap transient
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'triangle';
    snapOsc.frequency.setValueAtTime(prof.clickFreq * (0.85 + p * 0.32) * jitter, now);
    snapOsc.frequency.exponentialRampToValueAtTime(prof.partials[0] * 0.42, now + 0.036);
    snapGain.gain.setValueAtTime(0.24 * vol * (0.55 + p * 0.45), now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    snapOsc.connect(snapGain);
    this.route(snapGain, 0.35);
    snapOsc.start(now);
    snapOsc.stop(now + 0.048);

    // 2. Oak desk wooden body resonance thump
    const woodOsc = ctx.createOscillator();
    const woodGain = ctx.createGain();
    woodOsc.type = 'sine';
    woodOsc.frequency.setValueAtTime(195 + p * 65, now);
    woodOsc.frequency.exponentialRampToValueAtTime(76, now + 0.095);
    woodGain.gain.setValueAtTime(0.24 * vol * (0.45 + p * 0.55), now);
    woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    woodOsc.connect(woodGain);
    this.route(woodGain, 0.4);
    woodOsc.start(now);
    woodOsc.stop(now + 0.12);

    // 3. Filtered wood-grain scrape / air launch swoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(1450 + p * 1200, now);
      band.frequency.exponentialRampToValueAtTime(480, now + 0.16 + p * 0.08);
      band.Q.value = 1.7;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.19 * vol * p, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17 + p * 0.09);

      noise.connect(band);
      band.connect(nGain);
      this.route(nGain, 0.35);
      noise.start(now, Math.random() * 0.8, 0.3);
    }
  }

  /**
   * Modal-synthesized material-aware pen-to-pen clack & ring collision.
   * Differentiates acrylic ballpoints, rubberized gel, drafting pencils, lacquered fountain pens,
   * and machined metallic / varsity gold pens!
   */
  public playCollision(
    intensity: number,
    styleA: PenSoundStyle = 'ballpoint',
    styleB: PenSoundStyle = 'ballpoint'
  ): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0.14, Math.min(1, intensity));
    const jitter = 0.93 + Math.random() * 0.14;

    const profA = MATERIAL_PROFILES[styleA] ?? MATERIAL_PROFILES.ballpoint;
    const profB = MATERIAL_PROFILES[styleB] ?? MATERIAL_PROFILES.ballpoint;

    // Blend partials from both colliding pens for rich authentic timbre
    const freqs = [
      profA.partials[0] * jitter,
      profB.partials[1] * (0.96 + Math.random() * 0.08),
      ((profA.partials[2] + profB.partials[2]) * 0.5) * jitter,
    ];
    const decay = Math.max(profA.decay, profB.decay) * (0.85 + clamped * 0.45);
    const ringGain = (profA.ringGain + profB.ringGain) * 0.5;

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * (idx === 0 ? 0.72 : 0.88), now + decay);

      const partialAmp = idx === 0 ? 1.0 : idx === 1 ? 0.62 : 0.32;
      const partialDecay = idx === 0 ? decay : decay * (idx === 1 ? 0.82 : 0.6);

      gain.gain.setValueAtTime(ringGain * partialAmp * vol * clamped, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + partialDecay);

      osc.connect(gain);
      this.route(gain, 0.55);
      osc.start(now);
      osc.stop(now + partialDecay + 0.015);
    });

    // Crisp microsecond impact transient crack (filtered noise impulse)
    if (this.noiseBuffer) {
      const crack = ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 3200 + clamped * 1600;
      hp.Q.value = 1.2;

      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.32 * vol * clamped, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

      crack.connect(hp);
      hp.connect(cGain);
      this.route(cGain, 0.4);
      crack.start(now, Math.random() * 1.2, 0.035);
    }

    // Heavy slam adds resonant wooden school-desk punch for knockout impact feel
    if (clamped > 0.42) {
      const punch = ctx.createOscillator();
      const pGain = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(145 + clamped * 45, now);
      punch.frequency.exponentialRampToValueAtTime(48, now + 0.11);

      const punchAmp = ((clamped - 0.35) / 0.65) * 0.34 * vol;
      pGain.gain.setValueAtTime(punchAmp, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      punch.connect(pGain);
      this.route(pGain, 0.3);
      punch.start(now);
      punch.stop(now + 0.13);
    }
  }

  /**
   * Pen tipping off the wooden desk lip + falling air descent.
   */
  public playKnockoutFall(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Desk edge wood scrape click
    const edgeOsc = ctx.createOscillator();
    const edgeGain = ctx.createGain();
    edgeOsc.type = 'triangle';
    edgeOsc.frequency.setValueAtTime(640, now);
    edgeOsc.frequency.exponentialRampToValueAtTime(210, now + 0.055);
    edgeGain.gain.setValueAtTime(0.2 * vol, now);
    edgeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    edgeOsc.connect(edgeGain);
    this.route(edgeGain, 0.5);
    edgeOsc.start(now);
    edgeOsc.stop(now + 0.07);

    // Subtle descending air tumble whistle
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.3);

    gain.gain.setValueAtTime(0.16 * vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(gain);
    this.route(gain, 0.55);
    osc.start(now + 0.02);
    osc.stop(now + 0.34);
  }

  /**
   * Realistic 4-bounce decaying clatter when the knocked-off pen hits the wooden classroom floor.
   */
  public playFloorBounce(style: PenSoundStyle = 'ballpoint'): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const prof = MATERIAL_PROFILES[style] ?? MATERIAL_PROFILES.ballpoint;
    const taps = [
      { delay: 0, gain: 1.0, pitch: 1.0 },
      { delay: 0.072, gain: 0.52, pitch: 1.08 },
      { delay: 0.128, gain: 0.28, pitch: 1.16 },
      { delay: 0.17, gain: 0.14, pitch: 1.24 },
    ];

    for (const tap of taps) {
      const t = now + tap.delay;
      // Floor wood thud
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(165 * tap.pitch, t);
      thud.frequency.exponentialRampToValueAtTime(58, t + 0.065);
      tg.gain.setValueAtTime(0.24 * vol * tap.gain, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.072);
      thud.connect(tg);
      this.route(tg, 0.65);
      thud.start(t);
      thud.stop(t + 0.08);

      // Pen shell clatter partial
      const shell = ctx.createOscillator();
      const sg = ctx.createGain();
      shell.type = 'sine';
      shell.frequency.setValueAtTime(prof.partials[0] * 0.85 * tap.pitch, t);
      shell.frequency.exponentialRampToValueAtTime(prof.partials[0] * 0.45, t + 0.045);
      sg.gain.setValueAtTime(0.15 * vol * tap.gain, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      shell.connect(sg);
      this.route(sg, 0.7);
      shell.start(t);
      shell.stop(t + 0.055);
    }
  }

  public playCameraSwitch(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.032);
    gain.gain.setValueAtTime(0.09 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    this.route(gain, 0.2);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playTurnChime(isMyTurn: boolean): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = isMyTurn ? [587.33, 880.0] : [493.88];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11 * vol, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      this.route(gain, 0.5);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  public playVictoryBell(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6 upbeat school chime
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const bell = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, start);

      const bellGain = ctx.createGain();
      bellGain.gain.value = 0.22;

      const dur = idx === notes.length - 1 ? 0.55 : 0.36;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22 * vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      bell.connect(bellGain);
      bellGain.connect(gain);
      this.route(gain, 0.65);

      osc.start(start);
      bell.start(start);
      osc.stop(start + dur + 0.03);
      bell.stop(start + dur + 0.03);
    });
  }

  public playDefeatSting(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [392.0, 349.23, 293.66];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.16 * vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);

      osc.connect(gain);
      this.route(gain, 0.55);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  public playEmojiPop(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.068);

    gain.gain.setValueAtTime(0.14 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    this.route(gain, 0.4);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playRankPromotion(isMajorTier: boolean): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = isMajorTier
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [440.0, 554.37, 659.25, 880.0];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, start);

      const isFinal = idx === notes.length - 1;
      const dur = isFinal ? 0.72 : 0.36;
      const peak = (isFinal ? 0.28 : 0.2) * vol;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.26;

      osc.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      this.route(gain, 0.72);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + dur + 0.04);
      overtone.stop(start + dur + 0.04);
    });
  }

  public playRankDemotion(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, start + 0.25);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18 * vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);

      osc.connect(gain);
      this.route(gain, 0.6);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  public playObstacleHit(kind: 'eraser' | 'ruler' | 'pencil_case', intensity: number): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, intensity));

    if (kind === 'eraser') {
      // Bouncy matte rubber boing/thump
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165 + clamped * 55, now);
      osc.frequency.exponentialRampToValueAtTime(340 + clamped * 90, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.14);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24 * clamped * vol, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      osc.connect(gain);
      this.route(gain, 0.35);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    }

    if (kind === 'ruler') {
      // Crisp maple wooden clack
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760 + clamped * 220, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.055);

      gain.gain.setValueAtTime(0.22 * clamped * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      this.route(gain, 0.48);
      osc.start(now);
      osc.stop(now + 0.085);
      return;
    }

    // Hollow canvas/tin pencil case thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190 + clamped * 40, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.09);

    gain.gain.setValueAtTime(0.24 * clamped * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    this.route(gain, 0.4);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playKoSlowMoImpact(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Deep dramatic bass swell + crisp shimmer chord
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(132, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.26 * vol, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    sub.connect(subGain);
    this.route(subGain, 0.5);
    sub.start(now);
    sub.stop(now + 0.48);

    const bell = ctx.createOscillator();
    const bellGain = ctx.createGain();
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(880, now + 0.03);
    bell.frequency.exponentialRampToValueAtTime(1318.5, now + 0.22);
    bellGain.gain.setValueAtTime(0.001, now + 0.03);
    bellGain.gain.linearRampToValueAtTime(0.14 * vol, now + 0.055);
    bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    bell.connect(bellGain);
    this.route(bellGain, 0.7);
    bell.start(now + 0.03);
    bell.stop(now + 0.44);
  }

  public playShotClockTick(urgent: boolean): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 1040 : 780, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 880 : 660, now + 0.04);

    gain.gain.setValueAtTime((urgent ? 0.14 : 0.08) * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    this.route(gain, 0.2);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const soundEngine = new SoundEngine();

