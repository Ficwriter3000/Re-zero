import { audioUrl } from "./reigns/assets";

export type VoiceMood = "calm" | "tense" | "boss" | "grim";

interface Manifest {
  voices: Record<string, string[]>;
  lines: Record<string, { jp: string; en: string }>;
  moods?: Record<string, VoiceMood>;
  sfx: {
    death_rbd: string;
    swipe_left: string;
    swipe_right: string;
    ending_chime: string;
    archbishop_sting: string;
    danger_heartbeat: string;
    card_flip: string;
    rain_ambience: string;
    loop_rbd: string;
  };
}

type Channel = "voice" | "sfx" | "fx" | "sting" | "heart" | "rain";

let manifest: Manifest | null = null;
let manifestPending = false;
const pending: (() => void)[] = [];
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let rainOn = false;
let voicesOn = true;
let sfxOn = true;
let hardwareUnlocked = false;
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
const nodes: Partial<Record<Channel, AudioBufferSourceNode>> = {};
const lastClip: Record<string, string> = {};
const fallback: Partial<Record<Channel, HTMLAudioElement>> = {};

function url(file: string): string {
  return audioUrl(file);
}

function loadManifest(): void {
  if (manifest || manifestPending) return;
  manifestPending = true;
  void fetch(url("manifest.json"))
    .then((res) => {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then((data: Manifest) => {
      manifest = data;
      manifestPending = false;
      const jobs = pending.splice(0, pending.length);
      for (const job of jobs) job();
      if (ctx) prewarm();
    })
    .catch(() => {
      manifest = null;
      manifestPending = false;
    });
}

loadManifest();

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);
  return ctx;
}

function unlockHardware(audio: AudioContext): void {
  if (hardwareUnlocked) return;
  const buffer = audio.createBuffer(1, 1, 22050);
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(audio.destination);
  source.start(0);
  hardwareUnlocked = true;
}

export function ensureAudio(volume: number): void {
  muted = volume <= 0.001;
  const audio = context();
  if (!audio || !master) {
    syncRain();
    return;
  }
  master.gain.value = muted ? 0 : 1;
  if (audio.state === "suspended") void audio.resume();
  unlockHardware(audio);
  loadManifest();
  if (muted) stop("rain");
  else syncRain();
  prewarm();
}

let remembered = 1;

export function toggleMute(current: number): number {
  if (current > 0.001) {
    remembered = current;
    ensureAudio(0);
    return 0;
  }
  const next = remembered > 0.001 ? remembered : 1;
  ensureAudio(next);
  playSfx("swipe_right");
  return next;
}

function whenReady(fn: () => void): void {
  if (manifest) fn();
  else {
    pending.push(fn);
    loadManifest();
  }
}

function prewarm(): void {
  if (!manifest || !ctx) return;
  for (const file of [manifest.sfx.swipe_left, manifest.sfx.swipe_right, manifest.sfx.card_flip, manifest.sfx.danger_heartbeat]) {
    void load(file);
  }
}

async function load(file: string): Promise<AudioBuffer | null> {
  const hit = buffers.get(file);
  if (hit) return hit;
  const existing = loading.get(file);
  if (existing) return existing;
  const audio = context();
  if (!audio) return null;
  const job = fetch(url(file))
    .then((res) => {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.arrayBuffer();
    })
    .then((data) => audio.decodeAudioData(data.slice(0)))
    .then((buffer) => {
      buffers.set(file, buffer);
      return buffer;
    })
    .catch(() => {
      loading.delete(file);
      return null;
    });
  loading.set(file, job);
  return job;
}

function stop(channel: Channel): void {
  const node = nodes[channel];
  if (node) {
    try { node.stop(); } catch { /* already stopped */ }
    nodes[channel] = undefined;
  }
  fallback[channel]?.pause();
}

function playFallback(channel: Channel, file: string, gain: number, loop: boolean): void {
  const node = fallback[channel] ?? new Audio();
  fallback[channel] = node;
  node.loop = loop;
  node.volume = gain;
  node.src = url(file);
  void node.play().catch(() => {});
}

function play(channel: Channel, file: string, gain: number, loop = false): void {
  if (muted || !channelOpen(channel)) return;
  const audio = context();
  if (!audio || !master) {
    playFallback(channel, file, gain, loop);
    return;
  }
  void (async () => {
    const buffer = await load(file);
    if (muted) return;
    if (!buffer || !ctx || !master) {
      playFallback(channel, file, gain, loop);
      return;
    }
    if (channel === "rain" && !rainOn) return;
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch { /* a later gesture can resume */ }
    }
    if (ctx.state !== "running") {
      playFallback(channel, file, gain, loop);
      return;
    }
    stop(channel);
    const source = ctx.createBufferSource();
    const level = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    level.gain.value = gain;
    source.connect(level);
    level.connect(master);
    source.start();
    nodes[channel] = source;
  })();
}

function syncRain(): void {
  if (!rainOn || muted) {
    stop("rain");
    return;
  }
  whenReady(() => {
    if (!manifest || !rainOn || muted) return;
    play("rain", manifest.sfx.rain_ambience, 0.28, true);
  });
}

export function setRain(on: boolean): void {
  rainOn = on;
  syncRain();
}

export function setChannels(voices: boolean, sfx: boolean): void {
  voicesOn = voices;
  sfxOn = sfx;
}

function channelOpen(channel: Channel): boolean {
  if (channel === "voice") return voicesOn;
  if (channel === "rain") return true;
  return sfxOn;
}

export function playFlip(): void {
  if (muted) return;
  whenReady(() => {
    if (manifest) play("fx", manifest.sfx.card_flip, 0.8);
  });
}

export function playArchbishop(): void {
  if (muted) return;
  whenReady(() => {
    if (manifest) play("sting", manifest.sfx.archbishop_sting, 0.55);
  });
}

export function playHeartbeat(): void {
  if (muted) return;
  whenReady(() => {
    if (manifest) play("heart", manifest.sfx.danger_heartbeat, 0.42);
  });
}

export function lineFor(file: string): { jp: string; en: string } | null {
  return manifest?.lines[file] ?? null;
}

const MOOD_FALLBACK: Record<VoiceMood, VoiceMood[]> = {
  calm: ["calm", "tense", "grim", "boss"],
  tense: ["tense", "grim", "calm", "boss"],
  grim: ["grim", "tense", "boss", "calm"],
  boss: ["boss", "grim", "tense", "calm"],
};

export function clipSeconds(file: string): number {
  return buffers.get(file)?.duration ?? 2.8;
}

export function playArt(art: string, onClip?: (file: string, seconds: number) => void, mood?: VoiceMood): void {
  if (muted || !voicesOn) return;
  whenReady(() => {
    if (!manifest) return;
    const clips = manifest.voices[art] ?? [];
    if (!clips.length) return;
    const previous = lastClip[art];
    const open = clips.length > 1 ? clips.filter((clip) => clip !== previous) : clips;
    let pool = open;
    if (mood && manifest.moods) {
      for (const want of MOOD_FALLBACK[mood]) {
        const matched = open.filter((clip) => manifest?.moods?.[clip] === want);
        if (matched.length) {
          pool = matched;
          break;
        }
      }
    }
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? clips[0]!;
    lastClip[art] = pick;
    play("voice", pick, 1);
    onClip?.(pick, clipSeconds(pick));
  });
}

export function playSwipe(dir: "left" | "right"): void {
  if (muted) return;
  whenReady(() => {
    if (!manifest) return;
    play("sfx", dir === "left" ? manifest.sfx.swipe_left : manifest.sfx.swipe_right, 1);
  });
}

export function playDeath(): void {
  stop("voice");
  if (muted) return;
  whenReady(() => {
    if (manifest) play("sting", manifest.sfx.death_rbd, 1);
  });
}

export function playLoop(): void {
  stop("voice");
  if (muted) return;
  whenReady(() => {
    if (manifest?.sfx.loop_rbd) play("sting", manifest.sfx.loop_rbd, 1);
  });
}

export function playEnding(): void {
  stop("voice");
  if (muted) return;
  whenReady(() => {
    if (manifest) play("sting", manifest.sfx.ending_chime, 1);
  });
}

function playSfx(which: "swipe_right"): void {
  whenReady(() => {
    if (!manifest || muted) return;
    play("sfx", manifest.sfx[which], 1);
  });
}
