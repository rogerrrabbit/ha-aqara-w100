/**
 * Synthétiseur Web Audio API léger (zéro fichier audio externe, OFF par défaut).
 * Joue un groove disco-synth rétro à ~122 BPM en hommage à l'ambiance de la pub 2005.
 */
export class FunkySynth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.timer = null;
    this.playing = false;
    this.step = 0;
  }

  toggle() {
    if (this.playing) {
      this.stop();
    } else {
      this.start();
    }
    return this.playing;
  }

  start() {
    if (this.playing) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.16;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.playing = true;
    this.step = 0;
    const stepMs = (60 / 122 / 4) * 1000; // double-croches à 122 BPM
    this._playStep();
    this.timer = window.setInterval(() => this._playStep(), stepMs);
  }

  stop() {
    this.playing = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  _playStep() {
    if (!this.ctx || !this.master || !this.playing) return;
    const now = this.ctx.currentTime;
    const s = this.step % 16;

    // Kick sur les temps (0, 4, 8, 12)
    if (s % 4 === 0) {
      this._kick(now);
    }
    // Hi-hat léger sur les contre-temps
    if (s % 2 === 1) {
      this._hat(now, s % 4 === 2 ? 0.09 : 0.05);
    }

    // Ligne de basse octave groovy (Do majeur / Ré mineur modal)
    const bassPattern = [
      130.81, 0, 261.63, 130.81,
      0, 130.81, 261.63, 0,
      146.83, 0, 293.66, 146.83,
      196.0, 0, 220.0, 246.94,
    ];
    const bassFreq = bassPattern[s];
    if (bassFreq > 0) {
      this._bass(now, bassFreq, 0.11);
    }

    // Hook synthé staccato joyeux (hommage rétro-disco sans reprendre de mélodie protégée)
    const leadPattern = [
      523.25, 523.25, 587.33, 0,
      659.25, 0, 783.99, 659.25,
      587.33, 0, 523.25, 587.33,
      659.25, 0, 523.25, 0,
    ];
    const leadFreq = leadPattern[s];
    if (leadFreq > 0) {
      this._lead(now, leadFreq, 0.09);
    }

    this.step = (this.step + 1) % 16;
  }

  _kick(t) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  _hat(t, vol) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(6400, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  _bass(t, freq, dur) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + dur);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _lead(t, freq, dur) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
