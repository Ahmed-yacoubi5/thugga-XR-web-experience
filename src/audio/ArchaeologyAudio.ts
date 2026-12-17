import * as xb from 'xrblocks';

/**
 * Subtle procedural spatial/UI archaeological audio cues and gentle Mediterranean wind bed.
 * Zero external audio file dependencies.
 */
export class ArchaeologyAudio {
  private ctx: AudioContext | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = false;

  startAmbience(): void {
    if (this.enabled) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, sampleRate * 3, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.2;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.035;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      source.start();

      this.windSource = source;
      this.windGain = gain;
      this.enabled = true;
    } catch {
      // Audio context blocked or unavailable in headless mode
    }
  }

  playSelectChime(): void {
    try {
      xb.core.sound?.soundSynthesizer?.playTone(528, 0.14, 0.08, 'sine');
    } catch {
      // Ignore if synthesizer unavailable before gesture
    }
  }

  playArtefactDiscovery(): void {
    try {
      const synth = xb.core.sound?.soundSynthesizer;
      if (!synth) return;
      synth.playTone(587.33, 0.12, 0.09, 'triangle');
      window.setTimeout(() => {
        synth.playTone(880, 0.22, 0.08, 'sine');
      }, 95);
    } catch {
      // Ignore
    }
  }

  playPeriodShift(): void {
    try {
      const synth = xb.core.sound?.soundSynthesizer;
      if (!synth) return;
      synth.playTone(293.66, 0.22, 0.07, 'sine');
      window.setTimeout(() => {
        synth.playTone(440, 0.28, 0.07, 'triangle');
      }, 110);
    } catch {
      // Ignore
    }
  }

  dispose(): void {
    try {
      this.windSource?.stop();
      this.windSource?.disconnect();
      this.windGain?.disconnect();
      void this.ctx?.close();
    } catch {
      // Ignore
    }
    this.windSource = null;
    this.windGain = null;
    this.ctx = null;
    this.enabled = false;
  }
}
