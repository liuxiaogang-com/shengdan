/**
 * Synthesized festive Web Audio sound effects (no external audio assets needed).
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playGatherChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Ascending magical arpeggio (C5 - E5 - G5 - C6)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.playBell(ctx, freq, ctx.currentTime + i * 0.065, 0.45, 0.07);
    });
  }

  public playExplodeWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Descending crystalline shimmer
    const notes = [1174.66, 987.77, 783.99, 587.33];
    notes.forEach((freq, i) => {
      this.playBell(ctx, freq, ctx.currentTime + i * 0.045, 0.55, 0.06);
    });
  }

  public playThemeSwitch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playBell(ctx, 880, ctx.currentTime, 0.35, 0.07);
    this.playBell(ctx, 1318.5, ctx.currentTime + 0.08, 0.45, 0.07);
  }

  public playStarCelebrate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Festive sparkle chord
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, i) => {
      this.playBell(ctx, freq, ctx.currentTime + i * 0.055, 0.7, 0.065);
    });
  }

  private playBell(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc2.start(startTime);
    osc.stop(startTime + duration + 0.02);
    osc2.stop(startTime + duration + 0.02);
  }
}
