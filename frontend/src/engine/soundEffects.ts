/**
 * Zero-KB warm marimba micro-sounds synthesized locally via Web Audio API.
 * Never loads network assets, never fights voice MP3 playback, and respects
 * the user's ON/OFF setting in Ajustes.
 */
class DestrabaSoundEffects {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(next: boolean): void {
    this.enabled = next;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playMarimbaNote(freqHz: number, startOffsetSec: number, durationSec: number, gainPeak = 0.08): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const t0 = ctx.currentTime + startOffsetSec;
      const oscMain = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmGain = ctx.createGain();

      oscMain.type = 'sine';
      oscMain.frequency.setValueAtTime(freqHz, t0);

      // Soft marimba wood-bar overtone (slightly above 2x / octave)
      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.setValueAtTime(freqHz * 2, t0);

      harmGain.gain.setValueAtTime(0.18, t0);
      harmGain.gain.exponentialRampToValueAtTime(0.001, t0 + durationSec * 0.45);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

      oscMain.connect(gain);
      oscHarmonic.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(ctx.destination);

      oscMain.start(t0);
      oscHarmonic.start(t0);
      oscMain.stop(t0 + durationSec + 0.02);
      oscHarmonic.stop(t0 + durationSec + 0.02);
    } catch {
      // Fail silently if audio hardware is restricted
    }
  }

  /** Warm ascending fifth (C5 -> G5) on exact answer */
  playCorrect(): void {
    this.playMarimbaNote(523.25, 0, 0.16, 0.075);
    this.playMarimbaNote(783.99, 0.075, 0.22, 0.07);
  }

  /** Gentle warm neutral marimba tap (E5) on Amber near-miss */
  playNearMiss(): void {
    this.playMarimbaNote(659.25, 0, 0.17, 0.06);
  }

  /** Soft muted wood tap (A3) on wrong answer — never an aggressive buzzer */
  playSoftNudge(): void {
    this.playMarimbaNote(220.0, 0, 0.12, 0.05);
  }

  /** Warm major chord bloom (C5 -> E5 -> G5 -> C6) on round / challenge completion */
  playComplete(): void {
    this.playMarimbaNote(523.25, 0, 0.22, 0.07);
    this.playMarimbaNote(659.25, 0.08, 0.22, 0.065);
    this.playMarimbaNote(783.99, 0.16, 0.26, 0.07);
    this.playMarimbaNote(1046.5, 0.25, 0.36, 0.075);
  }
}

export const soundEffects = new DestrabaSoundEffects();
