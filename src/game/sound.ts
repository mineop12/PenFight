import type { SettingsState } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private settings: SettingsState = {
    sfxVolume: 0.75,
    ambienceVolume: 0.25,
    muted: false,
    graphicsQuality: 'high',
    showAimGuide: true,
    dragSensitivity: 1.0,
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public updateSettings(next: SettingsState): void {
    this.settings = next;
    if (this.ambienceGain && this.ctx) {
      const target = next.muted ? 0 : next.ambienceVolume * 0.08;
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    }
  }

  public startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.ambienceSource) return;

    // Gentle filtered brown-noise classroom ambience (warm muffled hall tone)
    const bufferSize = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    const gain = ctx.createGain();
    gain.gain.value = this.settings.muted ? 0 : this.settings.ambienceVolume * 0.08;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    this.ambienceSource = source;
    this.ambienceGain = gain;
  }

  public stopAmbience(): void {
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
      } catch {
        // ignore
      }
      this.ambienceSource.disconnect();
      this.ambienceSource = null;
      this.ambienceGain = null;
    }
  }

  private get sfxLevel(): number {
    return this.settings.muted ? 0 : this.settings.sfxVolume;
  }

  public playPenClick(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);

    gain.gain.setValueAtTime(0.18 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playFlick(power: number): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clampedPower = Math.max(0.15, Math.min(1, power));

    // Crisp fingernail-on-plastic snap + air whoosh
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 260 + clampedPower * 240;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);

    gain.gain.setValueAtTime(0.28 * vol * (0.5 + clampedPower * 0.5), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    // Subtle desk wood scrape burst
    const len = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(750 + clampedPower * 650, now);
    band.Q.value = 1.6;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.14 * vol * clampedPower, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(band);
    band.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  public playCollision(intensity: number): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const jitter = 0.92 + Math.random() * 0.16;

    // Dual-harmonic crisp plastic/acrylic clack
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1180 * jitter, now);
    osc1.frequency.exponentialRampToValueAtTime(420, now + 0.055);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(2460 * jitter, now);
    osc2.frequency.exponentialRampToValueAtTime(880, now + 0.038);

    gain.gain.setValueAtTime(0.36 * vol * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.07);
    osc2.stop(now + 0.07);
  }

  public playKnockoutFall(): void {
    const vol = this.sfxLevel;
    if (vol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Descending slide + classroom floor clatter
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.28);

    gain.gain.setValueAtTime(0.24 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);

    // Delayed floor thud bounce
    const thudTime = now + 0.28;
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(170, thudTime);
    thud.frequency.exponentialRampToValueAtTime(55, thudTime + 0.09);

    tGain.gain.setValueAtTime(0.3 * vol, thudTime);
    tGain.gain.exponentialRampToValueAtTime(0.001, thudTime + 0.1);

    thud.connect(tGain);
    tGain.connect(ctx.destination);
    thud.start(thudTime);
    thud.stop(thudTime + 0.11);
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
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22 * vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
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
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.18 * vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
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
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.07);

    gain.gain.setValueAtTime(0.15 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}

export const soundEngine = new SoundEngine();
