/**
 * Pure procedural Web Audio API celesta / music-box synthesizer (zero external audio files).
 * Plays a tranquil winter holiday arpeggio plus gentle chimes on interaction.
 */
export class WinterMusicBox {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private isPlaying = false;
  private stepIndex = 0;

  // Gentle festive music-box melody in F major / D minor pentatonic voicings (Hz)
  private readonly sequence: Array<{ freq: number; gain: number }> = [
    { freq: 523.25, gain: 0.14 }, // C5
    { freq: 659.25, gain: 0.13 }, // E5
    { freq: 783.99, gain: 0.15 }, // G5
    { freq: 1046.5, gain: 0.12 }, // C6
    { freq: 987.77, gain: 0.12 }, // B5
    { freq: 783.99, gain: 0.13 }, // G5
    { freq: 659.25, gain: 0.12 }, // E5
    { freq: 587.33, gain: 0.13 }, // D5

    { freq: 440.0, gain: 0.14 },  // A4
    { freq: 523.25, gain: 0.13 }, // C5
    { freq: 659.25, gain: 0.15 }, // E5
    { freq: 880.0, gain: 0.12 },  // A5
    { freq: 783.99, gain: 0.12 }, // G5
    { freq: 659.25, gain: 0.13 }, // E5
    { freq: 523.25, gain: 0.12 }, // C5
    { freq: 587.33, gain: 0.11 }, // D5

    { freq: 349.23, gain: 0.14 }, // F4
    { freq: 440.0, gain: 0.13 },  // A4
    { freq: 523.25, gain: 0.14 }, // C5
    { freq: 698.46, gain: 0.13 }, // F5
    { freq: 659.25, gain: 0.12 }, // E5
    { freq: 523.25, gain: 0.12 }, // C5
    { freq: 587.33, gain: 0.13 }, // D5
    { freq: 783.99, gain: 0.13 }, // G5
  ];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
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

  private playBellNote(freq: number, volume = 0.12, duration = 2.1) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Metallic music-box tine harmonic
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(volume * 0.22, now + 0.01);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.45);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  public playSparkleChime(high = true) {
    if (!this.isPlaying) return;
    const notes = high ? [1046.5, 1318.5, 1567.98] : [783.99, 659.25, 523.25];
    notes.forEach((f, idx) => {
      window.setTimeout(() => this.playBellNote(f, 0.075, 1.3), idx * 65);
    });
  }

  public start() {
    if (this.isPlaying) return;
    this.ensureContext();
    this.isPlaying = true;
    const step = () => {
      if (!this.isPlaying) return;
      const note = this.sequence[this.stepIndex % this.sequence.length];
      this.playBellNote(note.freq, note.gain, 2.2);
      this.stepIndex += 1;
      this.timerId = window.setTimeout(step, 460);
    };
    step();
  }

  public stop() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
