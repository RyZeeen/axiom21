/** Sons synthétisés en WebAudio (aucun fichier audio à héberger). */
(function () {
  'use strict';
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noise(dur, { freq = 2500, q = 0.8, gain = 0.4, type = 'bandpass', delay = 0 } = {}) {
    const c = ensure();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(master);
    src.start(c.currentTime + delay);
  }

  function tone(freq, dur, { type = 'sine', gain = 0.2, delay = 0, slide = 0 } = {}) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  const FX = {
    deal: () => noise(0.12, { freq: 3200, q: 0.6, gain: 0.35 }),
    flip: () => { noise(0.05, { freq: 1800, gain: 0.3 }); noise(0.07, { freq: 2600, gain: 0.25, delay: 0.08 }); },
    chip: () => { tone(2900, 0.06, { gain: 0.08, type: 'triangle' }); tone(3600, 0.05, { gain: 0.06, type: 'triangle', delay: 0.035 }); noise(0.03, { freq: 5000, gain: 0.12, delay: 0.01 }); },
    click: () => tone(1400, 0.03, { gain: 0.05, type: 'square' }),
    turn: () => { tone(880, 0.14, { gain: 0.09 }); tone(1320, 0.18, { gain: 0.07, delay: 0.09 }); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { gain: 0.12, type: 'triangle', delay: i * 0.08 })),
    blackjack: () => {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.28, { gain: 0.13, type: 'triangle', delay: i * 0.07 }));
      for (let i = 0; i < 6; i++) tone(2000 + Math.random() * 2000, 0.08, { gain: 0.04, delay: 0.35 + i * 0.05 });
    },
    lose: () => { tone(330, 0.25, { gain: 0.1, type: 'sawtooth', slide: 0.8 }); tone(247, 0.35, { gain: 0.08, type: 'sawtooth', slide: 0.7, delay: 0.18 }); },
    push: () => { tone(600, 0.12, { gain: 0.08 }); tone(600, 0.12, { gain: 0.08, delay: 0.16 }); },
    bust: () => noise(0.35, { freq: 300, q: 0.5, gain: 0.35, type: 'lowpass' }),
    shuffle: () => { for (let i = 0; i < 14; i++) noise(0.05, { freq: 2500 + Math.random() * 1500, gain: 0.18, delay: i * 0.045 }); },
    error: () => tone(200, 0.15, { gain: 0.08, type: 'square' }),
    tick: () => { tone(2400 + Math.random() * 600, 0.018, { gain: 0.05, type: 'square' }); noise(0.015, { freq: 4000, gain: 0.08 }); }
  };

  window.Sound = {
    play(name) {
      if (!enabled || !FX[name]) return;
      try { FX[name](); } catch (_) { /* audio indisponible */ }
    },
    unlock() { try { ensure(); } catch (_) {} },
    set enabled(v) { enabled = !!v; },
    get enabled() { return enabled; }
  };
})();
