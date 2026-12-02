"use client";
import { useSettings } from "@/stores/settings";

/**
 * Sound effects synthesised with Web Audio: no audio files, nothing licensed.
 * The context is created on first use, which only happens after a user gesture.
 */
export type SoundName = "play" | "draw" | "click" | "turn" | "uno" | "penalty" | "challenge" | "round" | "match";

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number, slideTo?: number) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

function noise(start: number, dur: number, gain: number) {
  if (!ctx) return;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 2400;
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + start);
}

/**
 * A sung "uuunoooo?" built from a glottal pulse shaped by vowel formants: the fallback when the
 * device has no English voice, or the voice fails. Three things make it read as a person rather
 * than a beep: a soft glottal source instead of a buzzy saw, formants that glide through the "n",
 * and a pitch that rises at the end, which is what makes the call sound curious.
 */
function unoFallback(volume: number) {
  if (!ctx) return;
  const ac = ctx;
  const t = ac.currentTime + 0.03;

  const out = ac.createGain();
  out.gain.value = Math.min(1, volume * 1.5);
  // Roll off the fizzy top end so the pulse sounds like a throat, not a synth lead.
  const roll = ac.createBiquadFilter();
  roll.type = "lowpass";
  roll.frequency.value = 4200;
  roll.Q.value = 0.5;
  out.connect(roll).connect(ac.destination);

  // Glottal pulse: harmonics that fall away quickly, the spectral shape of a relaxed voice.
  const HARMONICS = 30;
  const real = new Float32Array(HARMONICS + 1);
  const imag = new Float32Array(HARMONICS + 1);
  for (let n = 1; n <= HARMONICS; n++) imag[n] = 1 / Math.pow(n, 1.25);
  const osc = ac.createOscillator();
  osc.setPeriodicWave(ac.createPeriodicWave(real, imag));
  osc.frequency.setValueAtTime(176, t);
  osc.frequency.linearRampToValueAtTime(170, t + 0.42); // the "uuu" settles
  osc.frequency.setValueAtTime(171, t + 0.5);
  osc.frequency.linearRampToValueAtTime(176, t + 0.64);
  osc.frequency.linearRampToValueAtTime(248, t + 1.2); // the lift that makes it a question

  const lfo = ac.createOscillator();
  const depth = ac.createGain();
  lfo.frequency.setValueAtTime(5.1, t);
  lfo.frequency.linearRampToValueAtTime(6.3, t + 1.2);
  depth.gain.value = 7; // cents, just enough to stop it sounding held
  lfo.connect(depth).connect(osc.detune);

  // Amplitude: open on "uuu", close for the "n", swell on "nooo", release.
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(0.5, t + 0.07);
  amp.gain.exponentialRampToValueAtTime(0.44, t + 0.38);
  amp.gain.exponentialRampToValueAtTime(0.13, t + 0.49); // the nasal murmur
  amp.gain.exponentialRampToValueAtTime(0.6, t + 0.64);
  amp.gain.exponentialRampToValueAtTime(0.5, t + 1.05);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
  amp.connect(out);

  // Vowel formants glide along the phrase: /uː/ → nasal /n/ → /oʊ/ rising to the end.
  const shape: { time: number; f: [number, number, number] }[] = [
    { time: t, f: [330, 760, 2350] },
    { time: t + 0.42, f: [300, 700, 2260] },
    { time: t + 0.5, f: [270, 1080, 2500] },
    { time: t + 0.64, f: [440, 900, 2420] },
    { time: t + 1.1, f: [350, 760, 2300] },
  ];
  [9, 12, 16].forEach((q, i) => {
    const band = ac.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = q;
    const level = ac.createGain();
    level.gain.value = [1, 0.5, 0.2][i];
    shape.forEach(({ time, f }) => band.frequency.setValueAtTime(f[i], time));
    osc.connect(band).connect(level).connect(amp);
  });

  // A whisper of breath under the first syllable; voices breathe, oscillators do not.
  const bbuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 1.3), ac.sampleRate);
  const bd = bbuf.getChannelData(0);
  for (let i = 0; i < bd.length; i++) bd[i] = (Math.random() * 2 - 1) * 0.35;
  const breath = ac.createBufferSource();
  breath.buffer = bbuf;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1400;
  bp.Q.value = 0.8;
  const bg = ac.createGain();
  bg.gain.setValueAtTime(0.0001, t);
  bg.gain.exponentialRampToValueAtTime(0.05, t + 0.1);
  bg.gain.exponentialRampToValueAtTime(0.028, t + 0.45);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
  breath.connect(bp).connect(bg).connect(out);

  osc.start(t);
  osc.stop(t + 1.36);
  lfo.start(t);
  lfo.stop(t + 1.36);
  breath.start(t);
  breath.stop(t + 1.3);
}

/** The voice picked for the call, cached because the list rarely changes mid-session. */
let unoVoice: SpeechSynthesisVoice | null = null;
/** Bumped per call so a superseded utterance never reaches the queue. */
let unoCall = 0;
/** Chrome can collect an utterance that no longer has references; keep the last one alive. */
let unoUtterance: SpeechSynthesisUtterance | null = null;

function pickUnoVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((x) => /^en(-|_)/i.test(x.lang));
  return (
    english.find((x) => /natural|neural|enhanced|premium/i.test(x.name)) ??
    english.find((x) => /samantha|aria|jenny|zira|google us english|google uk english female/i.test(x.name)) ??
    english.find((x) => x.localService) ??
    english[0] ??
    null
  );
}

function speakUno(synth: SpeechSynthesis, voices: SpeechSynthesisVoice[], volume: number) {
  if (!unoVoice || !voices.includes(unoVoice)) unoVoice = pickUnoVoice(voices);
  if (!unoVoice) return unoFallback(volume);

  // "Ooh" is /uː/ and "nooo" is the stretched /noʊ/; together that is the classic call.
  const u = new SpeechSynthesisUtterance("Ooh nooo?");
  u.voice = unoVoice;
  u.lang = unoVoice.lang;
  u.volume = Math.min(1, volume * 1.8);
  // A little variation between calls keeps the same voice from sounding canned on repeat.
  u.rate = 0.86 + Math.random() * 0.08;
  u.pitch = 1.04 + Math.random() * 0.1;
  // Cancelling a previous call is not a failure; anything else falls back to the synth voice.
  u.onerror = (e) => {
    if (e.error !== "canceled" && e.error !== "interrupted") unoFallback(volume);
  };
  u.onend = () => {
    if (unoUtterance === u) unoUtterance = null;
  };

  const call = ++unoCall;
  unoUtterance = u;
  // Chrome silently drops an utterance queued in the same task as cancel(), so let the queue
  // settle first; with nothing playing we speak straight away to stay inside the user gesture.
  if (synth.speaking || synth.pending) {
    synth.cancel();
    window.setTimeout(() => {
      if (call === unoCall) synth.speak(u);
    }, 40);
  } else {
    synth.speak(u);
  }
}

/**
 * Calls "ooh-nooo?" with the device's own voice, stretched over two syllables so it reads as a
 * curious human call. A natural/neural voice is preferred; without one, the sung formant voice is
 * used instead, so the call still lands.
 */
function sayUno(volume: number) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth) return unoFallback(volume);

  // Chrome fills the voice list asynchronously: on the very first call it is still empty, which
  // used to send every early call to the synth voice. Wait for the list, then fall back for real.
  const ready = (voices: SpeechSynthesisVoice[]) => {
    if (voices.length > 0) speakUno(synth, voices, volume);
    else unoFallback(volume);
  };
  const voices = synth.getVoices();
  if (voices.length > 0) return ready(voices);

  let settled = false;
  const once = () => {
    if (settled) return;
    settled = true;
    synth.removeEventListener("voiceschanged", once);
    ready(synth.getVoices());
  };
  synth.addEventListener("voiceschanged", once);
  window.setTimeout(once, 700);
}

export function playSound(name: SoundName) {
  if (typeof window === "undefined") return;
  const s = useSettings.getState();
  const v = s.muted ? 0 : s.masterVolume * s.sfxVolume;
  if (v <= 0.001) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    return;
  }
  const a = 0.25 * v;
  switch (name) {
    case "play":
      noise(0, 0.07, a * 1.4);
      tone(520, 0, 0.08, "triangle", a * 0.5);
      break;
    case "draw":
      noise(0, 0.12, a);
      break;
    case "click":
      tone(880, 0, 0.04, "square", a * 0.25);
      break;
    case "turn":
      tone(660, 0, 0.12, "sine", a * 0.6);
      tone(990, 0.1, 0.16, "sine", a * 0.6);
      break;
    case "uno":
      // The voice carries the call; no chime on top to make it sound like a machine.
      sayUno(v);
      break;
    case "penalty":
      tone(300, 0, 0.3, "sawtooth", a * 0.35, 150);
      break;
    case "challenge":
      tone(440, 0, 0.12, "triangle", a * 0.6);
      tone(554, 0.12, 0.12, "triangle", a * 0.6);
      tone(659, 0.24, 0.2, "triangle", a * 0.6);
      break;
    case "round":
      [523, 659, 784].forEach((f, i) => tone(f, i * 0.1, 0.22, "triangle", a * 0.6));
      break;
    case "match":
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.35, "triangle", a * 0.7));
      break;
  }
}
