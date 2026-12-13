// Tiny WebAudio synth — no audio files, everything is an oscillator blip.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'square', gain = 0.05, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch (e) { /* audio is decoration; never break the game for it */ }
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.04); },
  move() { tone(220, 0.12, 'sine', 0.035, 330); },
  shoot() { tone(900, 0.16, 'sawtooth', 0.05, 140); },
  hit() { tone(180, 0.2, 'square', 0.07, 70); tone(1200, 0.08, 'triangle', 0.03, 700, 0.02); },
  miss() { tone(1400, 0.18, 'sine', 0.035, 500); },
  heal() { tone(523, 0.16, 'sine', 0.05); tone(784, 0.22, 'sine', 0.05, null, 0.1); },
  death() { tone(320, 0.45, 'sawtooth', 0.06, 45); },
  turn() { tone(440, 0.12, 'triangle', 0.045); tone(587, 0.16, 'triangle', 0.045, null, 0.1); },
  enemyTurn() { tone(196, 0.2, 'triangle', 0.055); tone(147, 0.28, 'triangle', 0.055, null, 0.12); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.06, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.06, null, i * 0.17)); },
};
