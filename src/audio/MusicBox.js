// "Jingle Bells" is in the public domain. This is a quiet, original music-box
// arrangement synthesised with Web Audio oscillators and local scheduling.

const MELODY = [
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
  [64, 1], [67, 1], [60, 1], [62, 1], [64, 4],
  [65, 1], [65, 1], [65, 2], [65, 1], [64, 1], [64, 1], [64, 1],
  [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
  [64, 1], [67, 1], [60, 1], [62, 1], [64, 4],
  [65, 1], [65, 1], [65, 2], [65, 1], [64, 1], [64, 1], [64, 1],
  [67, 1], [67, 1], [65, 1], [62, 1], [60, 4],
];
const CHORDS = ["C", "C", "C", "C", "F", "C", "G", "G", "C", "C", "C", "C", "F", "C", "G", "C"];
const CHORD_NOTES = {
  C: { pad: [48, 55, 64], bass: 36, second: 48 },
  F: { pad: [53, 57, 60], bass: 41, second: 53 },
  G: { pad: [55, 59, 62], bass: 43, second: 55 },
};

export class MusicBox {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.chimeBus = null;
    this.enabled = false;
    this.timer = null;
    this.cursorBeat = 0;
    this.nextBeatTime = 0;
    this.tempoBpm = 132;
    this.beatSec = 60 / this.tempoBpm;
    this.totalBeats = 64;
    this.scheduledNotes = 0;
    this.events = this._buildTimeline();
    this._onVisibility = () => {
      if (!this.ctx || !this.enabled) return;
      if (document.hidden) {
        if (this.ctx.state === "running" && this.ctx.suspend) this.ctx.suspend().catch(() => {});
      } else if (this.ctx.resume) {
        this.ctx.resume().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", this._onVisibility);
  }

  _buildTimeline() {
    const events = [];
    for (let b = 0; b < Math.max(this.totalBeats, 80); b++) events.push([]);
    let beat = 0;
    for (const [midi, beats] of MELODY) {
      events[beat].push({ kind: "chime", midi, beats });
      beat += beats;
    }
    this.totalBeats = beat;
    for (let bar = 0; bar < CHORDS.length; bar++) {
      const chord = CHORD_NOTES[CHORDS[bar]];
      const barBeat = bar * 4;
      events[barBeat].push({ kind: "chord", chord, beats: 4 });
      events[barBeat].push({ kind: "bass", midi: chord.bass, gain: 1 });
      events[barBeat + 2].push({ kind: "bass", midi: chord.second, gain: 0.62 });
    }
    return events;
  }

  _ensureContext() {
    if (this.ctx) return true;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    try {
      const ctx = new AudioCtor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.master = master;
      const dry = ctx.createGain();
      dry.gain.value = 0.92;
      dry.connect(master);
      const chimeBus = ctx.createGain();
      chimeBus.gain.value = 0.92;
      chimeBus.connect(dry);
      this.chimeBus = chimeBus;
      const delay = ctx.createDelay(1.2);
      delay.delayTime.value = 0.315;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.24;
      const wet = ctx.createGain();
      wet.gain.value = 0.25;
      chimeBus.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 760;
      padFilter.Q.value = 0.45;
      padFilter.connect(master);
      this.padFilter = padFilter;
      const padBus = ctx.createGain();
      padBus.gain.value = 0.9;
      padBus.connect(padFilter);
      this.padBus = padBus;
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  _chime(midi, when, accent, beats) {
    const ctx = this.ctx;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const out = ctx.createGain();
    out.connect(this.chimeBus);
    const peak = 0.15 * (accent || 1);
    const tail = Math.min(2.45, Math.max(0.9, beats * this.beatSec * 1.7 + 0.34));
    out.gain.setValueAtTime(0.0001, when);
    out.gain.exponentialRampToValueAtTime(peak, when + 0.009);
    out.gain.exponentialRampToValueAtTime(0.0001, when + tail);
    const partials = [[1, 1.06], [2.006, 0.34], [3.014, 0.115], [5.03, 0.05]];
    for (const [ratio, gain] of partials) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * ratio, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, when);
      osc.connect(g);
      g.connect(out);
      osc.start(when);
      osc.stop(when + tail + 0.05);
    }
    this.scheduledNotes++;
  }

  _pad(chord, when, beats) {
    const ctx = this.ctx;
    const dur = beats * this.beatSec;
    chord.pad.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), when);
      const g = ctx.createGain();
      const level = i === 0 ? 0.032 : 0.021;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(level, when + 0.55);
      g.gain.setValueAtTime(level, when + Math.max(0.6, dur - 0.55));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.28);
      osc.connect(g);
      g.connect(this.padBus);
      osc.start(when);
      osc.stop(when + dur + 0.32);
    });
  }

  _bass(midi, when, gain) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.07 * gain, when + 0.065);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.45);
    osc.connect(g);
    g.connect(this.padFilter);
    osc.start(when);
    osc.stop(when + 1.5);
  }

  _tick() {
    if (!this.enabled || !this.ctx) return;
    const horizon = this.ctx.currentTime + 0.28;
    let guard = 0;
    while (this.nextBeatTime < horizon && guard < 16) {
      guard++;
      const events = this.events[this.cursorBeat % this.totalBeats] || [];
      for (const ev of events) {
        if (ev.kind === "chime") this._chime(ev.midi, this.nextBeatTime, ev.beats >= 2 ? 1 : 0.84, ev.beats);
        else if (ev.kind === "chord") this._pad(ev.chord, this.nextBeatTime, ev.beats);
        else if (ev.kind === "bass") this._bass(ev.midi, this.nextBeatTime, ev.gain);
      }
      this.cursorBeat++;
      this.nextBeatTime += this.beatSec;
    }
  }

  start() {
    if (this.enabled) return true;
    if (!this._ensureContext()) return false;
    const ctx = this.ctx;
    if (ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => {});
    this.enabled = true;
    this.cursorBeat = 0;
    this.nextBeatTime = ctx.currentTime + 0.12;
    const now = ctx.currentTime;
    const gain = this.master.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.exponentialRampToValueAtTime(0.78, now + 0.55);
    this._tick();
    this.timer = window.setInterval(() => this._tick(), 64);
    return true;
  }

  stop() {
    if (!this.enabled) return;
    this.enabled = false;
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      const gain = this.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    }
  }

  toggle() {
    if (this.enabled) {
      this.stop();
      return false;
    }
    return this.start();
  }

  getDebugInfo() {
    return {
      enabled: this.enabled,
      contextState: this.ctx ? this.ctx.state : "uninitialized",
      scheduledNotes: this.scheduledNotes,
      tempoBpm: this.tempoBpm,
      beatSec: this.beatSec,
    };
  }

  dispose() {
    this.stop();
    document.removeEventListener("visibilitychange", this._onVisibility);
    this.ctx?.close?.().catch?.(() => {});
    this.ctx = null;
  }
}
