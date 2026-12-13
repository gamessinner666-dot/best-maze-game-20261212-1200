// Procedural WebAudio Foley Synthesizer for HEDGECRAFT (zero external audio files).
// Produces crisp limestone footsteps, brass shears snip, cedar plank thud, crystal prism chime,
// acoustic kite breeze, briar rustle, and a celebratory Belvedere carillon.

export function createAudioSynth() {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function playTone(freq, dur, type = 'sine', gainVal = 0.08, endFreq = null, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoise(dur, filterFreq, gainVal = 0.06, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq, now);
    flt.Q.setValueAtTime(1.8, now);
    const g = ac.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(ac.destination);
    src.start(now);
  }

  return {
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    step() {
      playNoise(0.045, 760, 0.032);
      playTone(170, 0.045, 'triangle', 0.03, 115);
    },
    bump() {
      playTone(115, 0.09, 'sine', 0.055, 72);
    },
    shears() {
      playNoise(0.11, 2800, 0.06);
      playTone(920, 0.07, 'triangle', 0.05, 420);
      playTone(1380, 0.06, 'sine', 0.035, 780, 0.04);
    },
    plank() {
      playTone(155, 0.14, 'triangle', 0.09, 82);
      playNoise(0.09, 520, 0.05, 0.02);
    },
    prism() {
      playTone(660, 0.32, 'sine', 0.06);
      playTone(990, 0.36, 'sine', 0.045, null, 0.06);
      playTone(1320, 0.42, 'sine', 0.035, null, 0.12);
    },
    kite() {
      playNoise(0.24, 1500, 0.045);
      playTone(520, 0.25, 'sine', 0.04, 780);
    },
    briar() {
      playNoise(0.18, 1900, 0.07);
      playTone(230, 0.2, 'sawtooth', 0.045, 130);
    },
    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => playTone(f, 0.55, 'triangle', 0.065, null, i * 0.085));
    },
  };
}
