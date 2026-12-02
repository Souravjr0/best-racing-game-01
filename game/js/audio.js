// audio.js — a tiny WebAudio engine: no sound files.
//
// Engine hum from two detuned oscillators whose pitch follows speed, a
// filtered-noise skid while drifting, beeps for the countdown and a chime
// when a lap is completed. Everything is generated; the context starts on
// the first user gesture, as browsers require.

export function createAudio() {
  const audio = {
    ctx: null,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    skidSource: null,
    skidGain: null,
    skidFilter: null,
    muted: false,
    started: false,

    ensure() {
      if (this.started) return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx();
        // Engine: saw + square, one octave apart, through a lowpass.
        this.engineOsc1 = this.ctx.createOscillator();
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'square';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        this.engineOsc1.connect(filter);
        this.engineOsc2.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc1.start();
        this.engineOsc2.start();
        // Skid: looped white noise through a bandpass.
        const len = this.ctx.sampleRate;
        const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.skidSource = this.ctx.createBufferSource();
        this.skidSource.buffer = buffer;
        this.skidSource.loop = true;
        this.skidFilter = this.ctx.createBiquadFilter();
        this.skidFilter.type = 'bandpass';
        this.skidFilter.frequency.value = 800;
        this.skidGain = this.ctx.createGain();
        this.skidGain.gain.value = 0;
        this.skidSource.connect(this.skidFilter);
        this.skidFilter.connect(this.skidGain);
        this.skidGain.connect(this.ctx.destination);
        this.skidSource.start();
        this.started = true;
      } catch {
        // No audio on this browser: the game still plays, silently.
        this.started = false;
      }
    },

    // Called every frame while racing: engine pitch follows speed.
    updateEngine(speedRatio, drifting, racing) {
      if (!this.started || !this.ctx) return;
      const t = this.ctx.currentTime;
      const target = this.muted || !racing ? 0 : 0.05 + speedRatio * 0.075;
      this.engineGain.gain.setTargetAtTime(target, t, 0.08);
      const freq = 46 + speedRatio * 175;
      this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
      const skidTarget = this.muted || !drifting ? 0 : 0.11;
      this.skidGain.gain.setTargetAtTime(skidTarget, t, 0.05);
    },

    beep(freq = 440, dur = 0.14, type = 'sine', vol = 0.16) {
      if (!this.started || !this.ctx || this.muted) return;
      try {
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const gain = this.ctx.createGain();
        gain.gain.value = vol;
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + dur);
      } catch { /* ignore */ }
    },

    countdownBeep(final) {
      this.beep(final ? 880 : 440, final ? 0.4 : 0.16, 'square', 0.14);
    },

    lapChime() {
      this.beep(660, 0.12);
      setTimeout(() => this.beep(880, 0.18), 110);
    },

    thud() {
      this.beep(90, 0.18, 'sine', 0.22);
    },

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    },
  };
  return audio;
}
