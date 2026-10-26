/**
 * Small UI sounds made with the Web Audio API (no audio files), plus a short vibration on Android.
 * One shared AudioContext, created on the first user interaction, so nothing can play before it.
 * Nothing plays while the tab is hidden or when the user has turned Sounds off on the Profile page.
 */
type Sound = "click" | "clink" | "chime";

const KEY = "fairsplit_sounds"; // "off" disables; anything else (or nothing) means on
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export function soundsEnabled() {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setSoundsEnabled(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* storage unavailable */ }
}

function ensureContext() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume().catch(() => {}); return; }
  const AC = window.AudioContext ?? (window as any).webkitAudioContext;
  if (!AC) return;
  try { ctx = new AC(); } catch { ctx = null; }
}

const vibrate = (ms: number) => {
  try { if (/Android/i.test(navigator.userAgent)) navigator.vibrate?.(ms); } catch { /* not supported */ }
};

/** A gain envelope: 1-2 ms linear attack to `peak`, then exponential decay to silence by `end`. */
function envelope(c: AudioContext, start: number, peak: number, attack: number, end: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(peak, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + end);
  g.connect(c.destination);
  return g;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, peak: number, type: OscillatorType = "sine") {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  o.connect(envelope(c, start, peak, 0.004, dur));
  o.start(start);
  o.stop(start + dur + 0.02);
}

/** ~25 ms: a high-passed burst of white noise layered with a fast-falling 2.4 kHz blip, pitch varied ±5%. */
function click(c: AudioContext) {
  const t = c.currentTime + 0.001;
  const pitch = 1 + (Math.random() * 2 - 1) * 0.05;
  if (!noise) {
    noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.03), c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = pitch;
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 3500 * pitch;
  src.connect(hp).connect(envelope(c, t, 0.08, 0.001, 0.018));
  src.start(t);
  src.stop(t + 0.03);

  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(2400 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(900 * pitch, t + 0.02);
  o.connect(envelope(c, t, 0.06, 0.0015, 0.025));
  o.start(t);
  o.stop(t + 0.035);
}

/** Payment confirmed: two short bright tones, ~120 ms. */
function clink(c: AudioContext) {
  const t = c.currentTime + 0.005;
  tone(c, 2093, t, 0.06, 0.06, "triangle");
  tone(c, 2637, t + 0.05, 0.07, 0.05, "triangle");
}

/** Group fully settled: a soft two-note rise, ~250 ms. */
function chime(c: AudioContext) {
  const t = c.currentTime + 0.005;
  tone(c, 659.25, t, 0.14, 0.05);
  tone(c, 987.77, t + 0.1, 0.15, 0.05);
}

export function play(sound: Sound) {
  if (!ctx || !soundsEnabled() || document.hidden) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  try {
    if (sound === "click") click(ctx); else if (sound === "clink") clink(ctx); else chime(ctx);
  } catch { /* audio graph unavailable */ }
  vibrate(sound === "click" ? 8 : 15);
}

/**
 * One delegated listener: any element with data-sound="click" ticks on pointerdown (not when disabled).
 * The first pointer or key press also creates the AudioContext.
 */
export function initFeedback() {
  const first = () => ensureContext();
  document.addEventListener("keydown", first, { capture: true, passive: true });
  // On touch screens audio is only unlocked once the finger lifts, so resume there too.
  document.addEventListener("pointerup", first, { capture: true, passive: true });
  document.addEventListener("pointerdown", e => {
    ensureContext();
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-sound="click"]');
    if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
    play("click");
  }, { capture: true, passive: true });
}
