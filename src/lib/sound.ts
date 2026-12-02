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
 * A sung "oooh-nooo?" built from a glottal pulse through three vowel formants. This is the
 * fallback when the device has no English voice, or the voice fails; it still reads as a person
 * leaning in with a curious call rather than a beep.
 */
function unoFallback(volume: number) {
  if (!ctx) return;
  const at = ctx.currentTime + 0.02;
  const out = ctx.createGain();
  out.gain.value = Math.min(1, volume * 1.4);
  out.connect(ctx.destination);

  // A whisper of breath under the note keeps it from sounding like a synthesizer.
  const bbuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.95), ctx.sampleRate);
  const bd = bbuf.getChannelData(0);
  for (let i = 0; i < bd.length; i++) bd[i] = (Math.random() * 2 - 1) * 0.35;
  const breath = ctx.createBufferSource();
  breath.buffer = bbuf;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1100;
  bp.Q.value = 0.8;
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.0001, at);
  bg.gain.exponentialRampToValueAtTime(0.045, at + 0.12);
  bg.gain.exponentialRampToValueAtTime(0.0001, at + 0.88);
  breath.connect(bp).connect(bg).connect(out);
  breath.start(at);
  breath.stop(at + 0.95);

  // One vowel: sawtooth glottal source, three formants, gentle vibrato, soft attack and release.
  const vowel = (start: number, dur: number, from: number, to: number, formants: [number, number, number], level: number) => {
    if (!ctx) return;
    const t = at + start;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 5.4;
    depth.gain.value = 7;
    lfo.connect(depth).connect(o.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.06);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    lp.Q.value = 0.7;
    o.connect(lp);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.035);
    env.gain.exponentialRampToValueAtTime(level * 0.75, t + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    env.connect(out);
    formants.forEach((freq, i) => {
      const band = ctx!.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.setValueAtTime(freq, t);
      // Broad formants (real ones are 50-150 Hz wide) so the pulse's harmonics actually pass.
      band.Q.value = [4, 5, 6][i];
      const g = ctx!.createGain();
      g.gain.value = [1, 0.45, 0.18][i];
      lp.connect(band).connect(g).connect(env);
    });
    o.start(t);
    o.stop(t + dur + 0.06);
  };

  vowel(0, 0.34, 168, 188, [300, 780, 2300], 0.5);
  // The second syllable lifts to the end: the rise is what makes it a question.
  vowel(0.42, 0.66, 178, 300, [420, 900, 2500], 0.55);
}

/**
 * Calls "oooh-nooo?" with the device's own voice, stretched over two syllables so it reads as a
 * curious human call. A natural/neural voice is preferred; without one, a sung formant voice is
 * synthesised instead, so the call still lands.
 */
function sayUno(volume: number) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth) return unoFallback(volume);
  const english = synth.getVoices().filter((x) => /^en(-|_)/i.test(x.lang));
  if (english.length === 0) return unoFallback(volume);

  // "Oooh" is /uː/ and "nooo" is /noʊ/: together, exactly the classic call, with the comma and
  // question mark giving the two syllables and the lift at the end.
  const u = new SpeechSynthesisUtterance("Oooh, nooo?");
  u.voice =
    english.find((x) => /natural|neural|enhanced|premium/i.test(x.name)) ??
    english.find((x) => /samantha|aria|jenny|zira|google us english|google uk english female/i.test(x.name)) ??
    english.find((x) => x.localService) ??
    english[0];
  u.lang = u.voice?.lang ?? "en-US";
  u.volume = Math.min(1, volume * 1.8);
  // A little variation between calls keeps the same voice from sounding canned on repeat.
  u.rate = 0.82 + Math.random() * 0.08;
  u.pitch = 1.02 + Math.random() * 0.1;
  // Cancelling a previous call is not a failure; anything else falls back to the synth voice.
  u.onerror = (e) => {
    if (e.error !== "canceled" && e.error !== "interrupted") unoFallback(volume);
  };
  synth.cancel();
  synth.speak(u);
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
