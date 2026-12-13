// WebAudio synth: every sound is generated, no audio files. A soft plucked-string
// loop under battle, and short cues for moves, hits, crits, misses, heals and wins.
let ctx = null;
let muted = false;
let musicTimer = null;
let musicStep = 0;

function ensureContext() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo, delay) {
  if (muted || !ensureContext()) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain || 0.12, t0);
  amp.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, gain, filterFreq) {
  if (muted || !ensureContext()) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = filterFreq || 900;
  const amp = ctx.createGain(); amp.gain.value = gain || 0.16;
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start();
}

export const soundCues = {
  select: () => tone(660, 0.09, 'triangle', 0.07),
  moveStep: () => noiseBurst(0.05, 0.035, 500),
  swing: () => noiseBurst(0.14, 0.09, 2400),
  bowShot: () => { tone(1180, 0.16, 'sawtooth', 0.045, 420); noiseBurst(0.1, 0.05, 3000); },
  hit: () => { noiseBurst(0.16, 0.2, 700); tone(150, 0.18, 'square', 0.1, 70); },
  crit: () => { noiseBurst(0.22, 0.26, 1100); tone(880, 0.24, 'square', 0.12, 220); tone(1320, 0.3, 'triangle', 0.1, 660, 0.05); },
  miss: () => tone(520, 0.18, 'sine', 0.07, 240),
  death: () => { tone(320, 0.5, 'triangle', 0.13, 60); noiseBurst(0.4, 0.12, 400); },
  heal: () => { tone(523, 0.22, 'sine', 0.09); tone(659, 0.26, 'sine', 0.09, null, 0.1); tone(784, 0.34, 'sine', 0.09, null, 0.2); },
  shield: () => { tone(392, 0.2, 'triangle', 0.1); tone(587, 0.28, 'triangle', 0.1, null, 0.09); },
  fireball: () => { noiseBurst(0.55, 0.28, 500); tone(110, 0.55, 'sawtooth', 0.12, 45); },
  poison: () => tone(740, 0.3, 'sine', 0.08, 370),
  levelUp: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.11, null, i * 0.11)),
  victory: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.42, 'triangle', 0.12, null, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'triangle', 0.11, null, i * 0.18)),
  turnBanner: () => tone(440, 0.14, 'triangle', 0.06),
};

const MUSIC_LINE = [262, 330, 392, 330, 294, 370, 440, 370, 262, 330, 392, 494, 440, 392, 330, 294];
export function startBattleMusic() {
  if (musicTimer) return;
  musicTimer = setInterval(() => {
    if (muted || !ctx) return;
    const note = MUSIC_LINE[musicStep % MUSIC_LINE.length];
    tone(note, 0.85, 'triangle', 0.028);
    if (musicStep % 4 === 0) tone(note / 2, 1.7, 'sine', 0.035);
    musicStep++;
  }, 620);
}
export function setMuted(value) { muted = value; return muted; }
export function isMuted() { return muted; }
export function unlockAudio() { ensureContext(); startBattleMusic(); }
