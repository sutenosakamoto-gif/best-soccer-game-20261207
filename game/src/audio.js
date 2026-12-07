// audio.js — every sound in the game is synthesised with WebAudio: a kick
// thump, the referee's whistle, a post ping and a looping crowd bed whose
// volume swells when a goal goes in. No audio files are loaded. The context
// is created lazily on the first user gesture, as browsers require.

export class SoundEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdLevel = 0.16; // resting crowd volume
    this.crowdTarget = 0.16;
    this.muted = false;
  }

  // Call from any click or key press. Safe to call repeatedly.
  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.context.destination);
    this.startCrowdBed();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // A looping band of filtered noise stands in for forty thousand people.
  startCrowdBed() {
    const ctx = this.context;
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Brown-ish noise: integrate white noise and leak, for a soft roar.
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 480;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = this.crowdLevel;
    source.connect(filter).connect(this.crowdGain).connect(this.master);
    source.start();
  }

  // Raise the crowd for a few seconds (a goal, a near miss), then settle.
  swellCrowd(strength = 0.5, seconds = 2.6) {
    if (!this.context || !this.crowdGain) return;
    const now = this.context.currentTime;
    const gain = this.crowdGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(this.crowdLevel, gain.value), now);
    gain.linearRampToValueAtTime(Math.min(0.85, this.crowdLevel + strength), now + 0.12);
    gain.exponentialRampToValueAtTime(this.crowdLevel, now + seconds);
  }

  tone({ frequency, endFrequency = null, type = 'sine', duration = 0.15, volume = 0.4, when = 0 }) {
    if (!this.context) return;
    const ctx = this.context;
    const start = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency !== null) osc.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  // A boot meeting the ball: a short low thump with a noise click on top.
  kick(power = 0.5) {
    this.tone({ frequency: 120 - power * 40, endFrequency: 45, type: 'sine', duration: 0.12, volume: 0.35 + power * 0.4 });
  }

  bounce() {
    this.tone({ frequency: 200, endFrequency: 120, type: 'sine', duration: 0.06, volume: 0.12 });
  }

  // Ball against the woodwork: a bright metallic ping.
  postPing() {
    this.tone({ frequency: 2093, type: 'triangle', duration: 0.35, volume: 0.25 });
    this.tone({ frequency: 1568, type: 'triangle', duration: 0.22, volume: 0.12 });
  }

  // The referee's whistle: two or three short peeps of a shrill square wave
  // with vibrato, the classic pea-whistle trill.
  whistle(peeps = 1) {
    if (!this.context) return;
    const ctx = this.context;
    for (let p = 0; p < peeps; p++) {
      const start = ctx.currentTime + p * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      lfo.frequency.value = 38;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.setValueAtTime(0.08, start + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(this.master);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + 0.2);
      lfo.stop(start + 0.2);
    }
  }

  goalRoar() {
    this.swellCrowd(0.7, 3.4);
  }

  nearMissGroan() {
    this.swellCrowd(0.25, 1.2);
  }
}
