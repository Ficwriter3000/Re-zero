import raw from "./story.json";

export type MeterId = "trust" | "city" | "miasma" | "control";

export interface Choice {
  label: string;
  effects: Record<MeterId, number>;
  setFlags: string[];
  clearFlags: string[];
  nextCardId: string | null;
  queueCard: { cardId: string; delay: number } | null;
  deathId: string | null;
  endingId: string | null;
  unlockAchievement: string | null;
  isLoopMemory?: boolean;
}

export interface Card {
  id: string;
  day: number;
  isHub: boolean;
  art: string;
  speaker: string;
  location: string;
  prompt: string;
  requiresFlags: string[];
  forbidsFlags: string[];
  left: Choice;
  right: Choice;
  loopOverride: { requiresMemory: string; side: "left" | "right"; choice: Choice } | null;
  routeId?: string;
  boss?: { name: string; subtitle: string; phase: number; totalPhases: number; threat: string };
}

export interface DossierSecret {
  label: string;
  text: string;
  unlockFlag: string;
}

export interface DossierEntry {
  id: string;
  name: string;
  title: string;
  art: string;
  bio: string;
  secrets: DossierSecret[];
}

export interface RouteDef {
  id: string;
  title: string;
  tone: string;
  summary: string;
  endingIds: string[];
}

export interface DeathDef {
  id: string;
  title: string;
  art: string;
  epitaph: string;
  kind: string;
  grantMemory?: string;
  hint?: string;
}

export interface EndingDef {
  id: string;
  title: string;
  art: string;
  tone: string;
  text: string;
}

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string;
  condition: {
    triggerType: string;
    count?: number;
    distinct?: boolean;
    deathId?: string;
    flag?: string;
    mode?: string;
    endingId?: string;
  };
}

export interface ModeDef {
  id: string;
  title: string;
  subtitle: string;
  blurb: string;
  startMeters: Record<MeterId, number>;
  startCardId: string;
  endings: Record<string, EndingDef>;
  routes: RouteDef[];
  cards: Card[];
  secret?: boolean;
  loopBase?: number;
}

interface StoryPack {
  meters: { id: MeterId; label: string; lowDeathId: string; highDeathId: string }[];
  badges: Record<string, { label: string; tone: string; desc: string }>;
  deaths: Record<string, DeathDef>;
  achievements: Achievement[];
  dossier: DossierEntry[];
  modes: Record<string, ModeDef>;
}

const story = raw as unknown as StoryPack & { version: number };

export const STORY_VERSION = story.version;
export const METERS = story.meters;
export const BADGES = story.badges;
export const DEATHS = story.deaths;
export const ACHIEVEMENTS = story.achievements;
export const MODES = story.modes;
export const DOSSIER = story.dossier ?? [];
export const MODE_IDS = Object.keys(MODES);
export const MAIN_MODES = MODE_IDS.filter((id) => !MODES[id]?.secret);

export interface Run {
  modeId: string;
  loop: number;
  meters: Record<MeterId, number>;
  flags: string[];
  seen: string[];
  queues: { cardId: string; delay: number }[];
  cardId: string;
  fromQueue: boolean;
  resumeId: string | null;
  phase: "play" | "death" | "ending";
  deathId: string;
  endingId: string;
  freshDeath: boolean;
  freshMemory: string;
  toast: string;
  providenceUsed: boolean;
  providenceReveal: boolean;
  shamakUsed: boolean;
  shamakArmed: boolean;
  storyVersion: number;
  trail: { art: string; label: string }[];
}

export interface Meta {
  acknowledged: boolean;
  volume: number;
  loops: Record<string, number>;
  deathEvents: number;
  deaths: string[];
  endings: string[];
  achievements: string[];
  memories: Record<string, string[]>;
  routes: Record<string, string[]>;
  cc: boolean;
  seenChoices: string[];
  seenFlags: string[];
  zeroethUnlocked: boolean;
  rain: boolean;
  voices: boolean;
  sfx: boolean;
  schemaVersion: number;
  saves: Record<string, Run | null>;
}

export const SAVE_SCHEMA = 10;

export function emptyMeta(): Meta {
  return {
    acknowledged: false,
    volume: 0.35,
    loops: {},
    deathEvents: 0,
    deaths: [],
    endings: [],
    achievements: [],
    memories: {},
    routes: {},
    cc: true,
    seenChoices: [],
    seenFlags: [],
    zeroethUnlocked: false,
    rain: false,
    voices: true,
    sfx: true,
    schemaVersion: SAVE_SCHEMA,
    saves: {},
  };
}

function modeOf(run: Run): ModeDef {
  return MODES[run.modeId] ?? MODES[MODE_IDS[0]!]!;
}

function cardsOf(run: Run): Card[] {
  return modeOf(run).cards;
}

export function cardById(run: Run, id: string): Card | undefined {
  return cardsOf(run).find((card) => card.id === id);
}

export function currentCard(run: Run): Card {
  const card = cardById(run, run.cardId);
  if (!card) throw new Error(`Unknown card ${run.cardId}`);
  return card;
}

export function migrateRun(run: Run | null | undefined, modeId: string): Run | null {
  if (!run || run.modeId !== modeId) return null;
  if (!cardById(run, run.cardId)) return null;
  return {
    ...run,
    flags: run.flags ?? [],
    seen: run.seen ?? [],
    queues: run.queues ?? [],
    trail: run.trail ?? [],
    providenceReveal: Boolean(run.providenceReveal),
    storyVersion: STORY_VERSION,
  };
}

export function migrateMeta(parsed: Partial<Meta> | null | undefined): Meta {
  const base = emptyMeta();
  if (!parsed) return base;
  const saves: Meta["saves"] = {};
  for (const id of MODE_IDS) saves[id] = migrateRun(parsed.saves?.[id] ?? null, id);
  return {
    ...base,
    ...parsed,
    loops: parsed.loops ?? {},
    deaths: parsed.deaths ?? [],
    endings: parsed.endings ?? [],
    achievements: parsed.achievements ?? [],
    memories: parsed.memories ?? {},
    routes: parsed.routes ?? {},
    cc: parsed.cc ?? true,
    seenChoices: parsed.seenChoices ?? [],
    seenFlags: parsed.seenFlags ?? [],
    zeroethUnlocked: parsed.zeroethUnlocked ?? false,
    rain: parsed.rain ?? false,
    voices: parsed.voices ?? true,
    sfx: parsed.sfx ?? true,
    schemaVersion: SAVE_SCHEMA,
    saves,
  };
}

export function savedRunIsCurrent(run: Run | null | undefined, modeId: string): run is Run {
  return migrateRun(run, modeId) !== null;
}

export function clampMeter(value: number): number {
  return clamp(value);
}

function memoriesOf(meta: Meta, modeId: string): string[] {
  return meta.memories[modeId] ?? [];
}

function has(list: string[], flag: string): boolean {
  return list.includes(flag);
}

export function eligible(card: Card, run: Run): boolean {
  if (run.seen.includes(card.id)) return false;
  if (!card.requiresFlags.every((flag) => has(run.flags, flag))) return false;
  if (card.forbidsFlags.some((flag) => has(run.flags, flag))) return false;
  return true;
}

export function resolveChoice(card: Card, side: "left" | "right", memories: string[]): Choice {
  const lore = card.loopOverride;
  if (lore && lore.side === side && memories.includes(lore.requiresMemory)) return lore.choice;
  return side === "left" ? card.left : card.right;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function meterDeath(run: Run): string {
  for (const meter of METERS) {
    const value = run.meters[meter.id];
    if (value <= 0) return meter.lowDeathId;
    if (value >= 100) return meter.highDeathId;
  }
  return "";
}

function show(run: Run, card: Card, fromQueue: boolean, resumeId: string | null): void {
  run.cardId = card.id;
  run.fromQueue = fromQueue;
  run.resumeId = resumeId;
  if (!run.seen.includes(card.id)) run.seen.push(card.id);
  run.trail = [...(run.trail ?? []), { art: card.art, label: card.speaker || card.art }].slice(-6);
}

function findFrom(run: Run, id: string): Card | null {
  const cards = cardsOf(run);
  const start = cards.findIndex((card) => card.id === id);
  if (start < 0) {
    console.error(`Unknown card ${id} in ${run.modeId}`);
    return null;
  }
  for (let i = start; i < cards.length; i++) {
    const card = cards[i];
    if (card && eligible(card, run)) return card;
  }
  const fallback = cards.find((card) => eligible(card, run)) ?? null;
  if (fallback) {
    console.warn(`No eligible card from ${id}; routing to ${fallback.id}`);
    return fallback;
  }
  console.error(`No eligible card remains after ${id} in ${run.modeId}`);
  return null;
}

function naturalNext(run: Run, card: Card, choice: Choice): string {
  if (choice.nextCardId) return choice.nextCardId;
  const cards = cardsOf(run);
  const index = cards.findIndex((item) => item.id === card.id);
  return cards[index + 1]?.id ?? cards[cards.length - 1]!.id;
}

export function startRun(modeId: string, loop: number): Run {
  const mode = MODES[modeId] ?? MODES[MODE_IDS[0]!]!;
  const run: Run = {
    modeId: mode.id,
    loop,
    meters: { ...mode.startMeters },
    flags: [],
    seen: [],
    queues: [],
    cardId: mode.startCardId,
    fromQueue: false,
    resumeId: null,
    phase: "play",
    deathId: "",
    endingId: "",
    freshDeath: false,
    freshMemory: "",
    toast: "",
    providenceUsed: false,
    providenceReveal: false,
    shamakUsed: false,
    shamakArmed: false,
    storyVersion: STORY_VERSION,
    trail: [],
  };
  const first = cardById(run, mode.startCardId) ?? mode.cards[0]!;
  show(run, first, false, null);
  return run;
}

function unlock(meta: Meta, id: string, titles: string[]): void {
  if (!id || meta.achievements.includes(id)) return;
  const ach = ACHIEVEMENTS.find((item) => item.id === id);
  if (!ach) return;
  meta.achievements.push(id);
  titles.push(ach.title);
}

function modeHasEnding(meta: Meta, modeId: string): boolean {
  const endings = MODES[modeId]?.endings ?? {};
  return Object.keys(endings).some((id) => meta.endings.includes(id));
}

export function checkAchievements(meta: Meta, run: Run | null): string[] {
  const titles: string[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (meta.achievements.includes(ach.id)) continue;
    const cond = ach.condition;
    let ok = false;
    if (cond.triggerType === "death_count") {
      ok = cond.distinct ? meta.deaths.length >= (cond.count ?? 1) : meta.deathEvents >= (cond.count ?? 1);
    } else if (cond.triggerType === "specific_death") {
      ok = Boolean(cond.deathId && meta.deaths.includes(cond.deathId));
    } else if (cond.triggerType === "flag" && run) {
      ok = Boolean(cond.flag && run.flags.includes(cond.flag) && (!cond.mode || cond.mode === run.modeId));
    } else if (cond.triggerType === "loops") {
      ok = Object.values(meta.loops).some((count) => count >= (cond.count ?? 10));
    } else if (cond.triggerType === "ending_id") {
      ok = Boolean(cond.endingId && meta.endings.includes(cond.endingId));
    } else if (cond.triggerType === "mode_complete") {
      if (cond.mode === "both" || cond.mode === "all") ok = MAIN_MODES.every((id) => modeHasEnding(meta, id));
      else if (cond.mode) ok = modeHasEnding(meta, cond.mode);
    } else if (cond.triggerType === "mode_unlock") {
      ok = meta.zeroethUnlocked;
    }
    if (ok) unlock(meta, ach.id, titles);
  }
  return titles;
}

function die(run: Run, meta: Meta, deathId: string): void {
  const death = DEATHS[deathId];
  run.phase = "death";
  run.deathId = deathId;
  run.freshDeath = !meta.deaths.includes(deathId);
  if (!meta.deaths.includes(deathId)) meta.deaths.push(deathId);
  meta.deathEvents += 1;
  const memory = death?.grantMemory;
  const known = memoriesOf(meta, run.modeId);
  if (memory && !known.includes(memory)) {
    meta.memories[run.modeId] = [...known, memory];
    run.freshMemory = memory;
  }
  const titles = checkAchievements(meta, run);
  if (titles.length) run.toast = titles.join(" · ");
}

export function swipe(run: Run, meta: Meta, side: "left" | "right"): Run["phase"] {
  if (run.phase !== "play") return run.phase;
  run.toast = "";
  run.freshDeath = false;
  run.freshMemory = "";
  const card = currentCard(run);
  const choice = resolveChoice(card, side, memoriesOf(meta, run.modeId));
  const ward = run.shamakArmed;
  run.shamakArmed = false;
  run.providenceReveal = false;
  for (const meter of METERS) {
    let delta = choice.effects[meter.id] ?? 0;
    if (ward && delta < 0) delta = Math.ceil(delta / 2);
    run.meters[meter.id] = clamp(run.meters[meter.id] + delta);
  }
  if (ward) {
    for (const meter of METERS) run.meters[meter.id] = Math.max(5, Math.min(95, run.meters[meter.id]));
  }
  for (const flag of choice.setFlags) {
    if (!run.flags.includes(flag)) run.flags.push(flag);
    if (!meta.seenFlags.includes(flag)) meta.seenFlags.push(flag);
  }
  run.flags = run.flags.filter((flag) => !choice.clearFlags.includes(flag));
  if (choice.isLoopMemory && !run.flags.includes("used_loop_memory")) run.flags.push("used_loop_memory");
  const titles = checkAchievements(meta, run);
  if (choice.unlockAchievement) unlock(meta, choice.unlockAchievement, titles);
  if (titles.length) run.toast = titles.join(" · ");
  if (choice.deathId) {
    die(run, meta, choice.deathId);
    return run.phase;
  }
  if (choice.endingId) {
    run.phase = "ending";
    run.endingId = choice.endingId;
    if (!meta.endings.includes(choice.endingId)) meta.endings.push(choice.endingId);
    if (!meta.zeroethUnlocked && MAIN_MODES.every((id) => modeHasEnding(meta, id))) meta.zeroethUnlocked = true;
    const more = checkAchievements(meta, run);
    if (more.length) run.toast = [run.toast, ...more].filter(Boolean).join(" · ");
    return run.phase;
  }
  const broken = meterDeath(run);
  if (broken) {
    die(run, meta, broken);
    return run.phase;
  }
  let nextId = naturalNext(run, card, choice);
  if (run.fromQueue && run.resumeId) {
    nextId = run.resumeId;
    run.fromQueue = false;
    run.resumeId = null;
  }
  for (const item of run.queues) item.delay -= 1;
  if (choice.queueCard) run.queues.push({ cardId: choice.queueCard.cardId, delay: choice.queueCard.delay });
  const dueAt = run.queues.findIndex((item) => item.delay <= 0);
  if (dueAt >= 0) {
    const due = run.queues.splice(dueAt, 1)[0]!;
    const queued = cardById(run, due.cardId);
    if (queued && eligible(queued, run)) {
      show(run, queued, true, nextId);
      return run.phase;
    }
  }
  const next = findFrom(run, nextId);
  if (!next) {
    run.phase = "ending";
    run.endingId = "";
    run.toast = "The path closes. No eligible card remains.";
    return run.phase;
  }
  show(run, next, false, null);
  return run.phase;
}

export function rebirth(run: Run): Run {
  const loop = run.loop + 1;
  return startRun(run.modeId, loop);
}

export function endingOf(run: Run): EndingDef | undefined {
  return modeOf(run).endings[run.endingId];
}

export function deathOf(run: Run): DeathDef | undefined {
  return DEATHS[run.deathId];
}

function choiceBreaksMeter(run: Run, choice: Choice): boolean {
  if (choice.deathId) return true;
  for (const meter of METERS) {
    const next = clamp(run.meters[meter.id] + (choice.effects[meter.id] ?? 0));
    if (next <= 0 || next >= 100) return true;
  }
  return false;
}

export function authorityCrisis(run: Run): boolean {
  if (run.phase !== "play") return false;
  const card = currentCard(run);
  if (card.boss) return true;
  return METERS.some((meter) => run.meters[meter.id] <= 20 || run.meters[meter.id] >= 80);
}

export function canUseProvidence(run: Run, _meta?: Meta): boolean {
  return !run.providenceUsed && authorityCrisis(run);
}

export function canUseShamak(run: Run, _meta?: Meta): boolean {
  return !run.shamakUsed && run.flags.includes("beatrice_with_you") && authorityCrisis(run);
}

export function choiceReveal(run: Run, choice: Choice): string {
  const bits = METERS.flatMap((meter) => {
    const delta = choice.effects[meter.id] ?? 0;
    return delta ? [`${meter.label} ${delta > 0 ? "+" : ""}${delta}`] : [];
  });
  if (choice.deathId || choiceBreaksMeter(run, choice)) bits.push("☠ LETHAL");
  if (choice.endingId) bits.push("Ending");
  return bits.join(" · ") || "No meter change";
}

export function useProvidence(run: Run, meta: Meta): boolean {
  if (!canUseProvidence(run, meta)) return false;
  run.meters.miasma = clamp(run.meters.miasma + 8);
  run.meters.control = clamp(run.meters.control - 5);
  run.providenceUsed = true;
  run.providenceReveal = true;
  run.toast = "A phantom hand claws inside your chest—blood beads at your nose as the Witch's stench spikes, and the price of both paths burns clear.";
  return true;
}

export function useShamak(run: Run, meta: Meta): boolean {
  if (!canUseShamak(run, meta)) return false;
  run.meters.trust = clamp(run.meters.trust - 5);
  run.shamakUsed = true;
  run.shamakArmed = true;
  run.toast = "'You're hopeless, Subaru—Betty's mana isn't endless, I suppose!' Dark mist swallows the blow as Beatrice sways at your side.";
  return true;
}

export function killByMeter(run: Run, meta: Meta): boolean {
  const id = meterDeath(run);
  if (!id) return false;
  die(run, meta, id);
  return true;
}

export function activeBadges(run: Run, meta: Meta): { id: string; label: string; tone: string; desc: string }[] {
  const memories = meta.memories[run.modeId] ?? [];
  const ids = [...run.flags, ...memories.filter((flag) => !run.flags.includes(flag))];
  return ids.flatMap((flag) => {
    const badge = BADGES[flag];
    return badge ? [{ id: flag, ...badge }] : [];
  });
}

export function endingsOf(modeId: string): EndingDef[] {
  return Object.values(MODES[modeId]?.endings ?? {});
}
