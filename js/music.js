(function () {
  "use strict";

  var C = window.Christmas;

  // "Jingle Bells" is in the public domain. This is a quiet, original
  // music-box arrangement built entirely from Web Audio oscillators.
  var MELODY = [
    [64, 1], [64, 1], [64, 2],
    [64, 1], [64, 1], [64, 2],
    [64, 1], [67, 1], [60, 1], [62, 1],
    [64, 4],
    [65, 1], [65, 1], [65, 2],
    [65, 1], [64, 1], [64, 1], [64, 1],
    [64, 1], [62, 1], [62, 1], [64, 1],
    [62, 2], [67, 2],
    [64, 1], [64, 1], [64, 2],
    [64, 1], [64, 1], [64, 2],
    [64, 1], [67, 1], [60, 1], [62, 1],
    [64, 4],
    [65, 1], [65, 1], [65, 2],
    [65, 1], [64, 1], [64, 1], [64, 1],
    [67, 1], [67, 1], [65, 1], [62, 1],
    [60, 4],
  ];

  var CHORDS = ["C", "C", "C", "C", "F", "C", "G", "G", "C", "C", "C", "C", "F", "C", "G", "C"];
  var CHORD_NOTES = {
    C: { pad: [48, 55, 64], bass: 36, second: 48 },
    F: { pad: [53, 57, 60], bass: 41, second: 53 },
    G: { pad: [55, 59, 62], bass: 43, second: 55 },
  };

  function MusicBox() {
    this.ctx = null;
    this.master = null;
    this.chimeBus = null;
    this.enabled = false;
    this.timer = null;
    this.cursorBeat = 0;
    this.nextBeatTime = 0;
    // Jingle Bells at a natural, lightly skipping music-box pace.
    this.tempoBpm = 132;
    this.beatSec = 60 / this.tempoBpm;
    this.totalBeats = 64;
    this.scheduledNotes = 0;
    this.events = this._buildTimeline();

    var self = this;
    document.addEventListener("visibilitychange", function () {
      if (!self.ctx || !self.enabled) return;
      if (document.hidden) {
        if (self.ctx.state === "running" && self.ctx.suspend) self.ctx.suspend().catch(function () {});
      } else if (self.ctx.resume) {
        self.ctx.resume().catch(function () {});
      }
    });
  }

  MusicBox.prototype._buildTimeline = function () {
    var events = [];
    for (var b = 0; b < this.totalBeats; b++) events.push([]);
    var beat = 0;
    for (var i = 0; i < MELODY.length; i++) {
      var note = MELODY[i];
      events[beat].push({ kind: "chime", midi: note[0], beats: note[1] });
      beat += note[1];
    }
    this.totalBeats = beat;
    for (var bar = 0; bar < CHORDS.length; bar++) {
      var chord = CHORD_NOTES[CHORDS[bar]];
      var barBeat = bar * 4;
      events[barBeat].push({ kind: "chord", chord: chord, beats: 4 });
      events[barBeat].push({ kind: "bass", midi: chord.bass, gain: 1 });
      events[barBeat + 2].push({ kind: "bass", midi: chord.second, gain: 0.62 });
    }
    return events;
  };

  MusicBox.prototype._ensureContext = function () {
    if (this.ctx) return true;
    var AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    try {
      var ctx = new AudioCtor();
      this.ctx = ctx;

      var master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.master = master;

      var dry = ctx.createGain();
      dry.gain.value = 0.92;
      dry.connect(master);

      var chimeBus = ctx.createGain();
      chimeBus.gain.value = 0.92;
      chimeBus.connect(dry);
      this.chimeBus = chimeBus;

      // A soft single-tap echo gives the little bells some air.
      var delay = ctx.createDelay(1.2);
      delay.delayTime.value = 0.315;
      var feedback = ctx.createGain();
      feedback.gain.value = 0.24;
      var wet = ctx.createGain();
      wet.gain.value = 0.25;
      chimeBus.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);

      // Gentle warm filter for pad chords.
      var padFilter = ctx.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 760;
      padFilter.Q.value = 0.45;
      padFilter.connect(master);
      this.padFilter = padFilter;

      var padBus = ctx.createGain();
      padBus.gain.value = 0.9;
      padBus.connect(padFilter);
      this.padBus = padBus;
      return true;
    } catch (error) {
      this.ctx = null;
      return false;
    }
  };

  MusicBox.prototype._chime = function (midi, when, accent, beats) {
    var ctx = this.ctx;
    var freq = 440 * Math.pow(2, (midi - 69) / 12);
    var out = ctx.createGain();
    out.connect(this.chimeBus);
    var peak = 0.15 * (accent || 1);
    // Let short notes breathe before the next bell instead of smearing every
    // note under the old two-and-a-half-second tail. Longer notes keep the
    // full ring.
    var tail = Math.min(2.45, Math.max(0.9, beats * this.beatSec * 1.7 + 0.34));
    out.gain.setValueAtTime(0.0001, when);
    out.gain.exponentialRampToValueAtTime(peak, when + 0.009);
    out.gain.exponentialRampToValueAtTime(0.0001, when + tail);

    var partials = [
      [1, 1.06],
      [2.006, 0.34],
      [3.014, 0.115],
      [5.03, 0.05],
    ];
    for (var p = 0; p < partials.length; p++) {
      var osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * partials[p][0], when);
      var g = ctx.createGain();
      g.gain.setValueAtTime(partials[p][1], when);
      osc.connect(g);
      g.connect(out);
      osc.start(when);
      osc.stop(when + tail + 0.05);
    }
    this.scheduledNotes++;
  };

  MusicBox.prototype._pad = function (chord, when, beats) {
    var ctx = this.ctx;
    var dur = beats * this.beatSec;
    for (var i = 0; i < chord.pad.length; i++) {
      var midi = chord.pad[i];
      var osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), when);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.032 : 0.021, when + 0.55);
      g.gain.setValueAtTime(i === 0 ? 0.032 : 0.021, when + Math.max(0.6, dur - 0.55));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.28);
      osc.connect(g);
      g.connect(this.padBus);
      osc.start(when);
      osc.stop(when + dur + 0.32);
    }
  };

  MusicBox.prototype._bass = function (midi, when, gain) {
    var ctx = this.ctx;
    var osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), when);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.07 * gain, when + 0.065);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.45);
    osc.connect(g);
    g.connect(this.padFilter);
    osc.start(when);
    osc.stop(when + 1.5);
  };

  MusicBox.prototype._tick = function () {
    if (!this.enabled || !this.ctx) return;
    var horizon = this.ctx.currentTime + 0.28;
    var guard = 0;
    while (this.nextBeatTime < horizon && guard < 16) {
      guard++;
      var beatInLoop = this.cursorBeat % this.totalBeats;
      var events = this.events[beatInLoop];
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        if (ev.kind === "chime") {
          this._chime(ev.midi, this.nextBeatTime, ev.beats >= 2 ? 1.0 : 0.84, ev.beats);
        } else if (ev.kind === "chord") {
          this._pad(ev.chord, this.nextBeatTime, ev.beats);
        } else if (ev.kind === "bass") {
          this._bass(ev.midi, this.nextBeatTime, ev.gain);
        }
      }
      this.cursorBeat++;
      this.nextBeatTime += this.beatSec;
    }
  };

  MusicBox.prototype.start = function () {
    if (this.enabled) return true;
    if (!this._ensureContext()) return false;
    var ctx = this.ctx;
    if (ctx.state === "suspended" && ctx.resume) {
      ctx.resume().catch(function () {});
    }
    this.enabled = true;
    this.cursorBeat = 0;
    this.nextBeatTime = ctx.currentTime + 0.12;
    var now = ctx.currentTime;
    var gain = this.master.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.exponentialRampToValueAtTime(0.78, now + 0.55);
    this._tick();
    var self = this;
    this.timer = window.setInterval(function () {
      self._tick();
    }, 64);
    return true;
  };

  MusicBox.prototype.stop = function () {
    if (!this.enabled) return;
    this.enabled = false;
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx && this.master) {
      var now = this.ctx.currentTime;
      var gain = this.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    }
  };

  MusicBox.prototype.toggle = function () {
    if (this.enabled) {
      this.stop();
      return false;
    }
    return this.start();
  };

  MusicBox.prototype.getDebugInfo = function () {
    return {
      enabled: this.enabled,
      contextState: this.ctx ? this.ctx.state : "uninitialized",
      scheduledNotes: this.scheduledNotes,
      tempoBpm: this.tempoBpm,
      beatSec: this.beatSec,
    };
  };

  C.MusicBox = MusicBox;
})();
