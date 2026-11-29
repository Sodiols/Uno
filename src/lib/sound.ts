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

/** Speaks "UNO!" with the browser's built-in voice; no audio file involved. */
function sayUno(volume: number) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance("Oo-no!");
  const voices = window.speechSynthesis.getVoices();
  u.voice = voices.find((x) => /^en(-|_)/i.test(x.lang) && /female|zira|samantha|google us/i.test(x.name)) ?? voices.find((x) => /^en/i.test(x.lang)) ?? null;
  u.volume = Math.min(1, volume * 1.6);
  u.rate = 1.15;
  u.pitch = 1.25;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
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
      tone(523, 0, 0.1, "square", a * 0.35);
      tone(784, 0.09, 0.18, "square", a * 0.35);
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
