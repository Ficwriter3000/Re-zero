import raw from "./story.json";

export type MeterId = "trust" | "city" | "miasma" | "control";

export interface Choice {
  label: string;
  effects: Record<MeterId, number>;
  setFlags: string[];
  clearFlags: string[];
  nextCardId: string | null;
  queueCard: { cardId: string; delay: number; day?: number; beforeCardId?: string } | null;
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
  echo?: string;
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
  epilogues?: { flag: string; text: string }[];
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
  queues: { cardId: string; delay: number; day?: number; beforeCardId?: string }[];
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
  causes: Cause[];
  meterFrac: Record<MeterId, number>;
  step: number;
}

export interface Cause {
  step: number;
  weight: number;
  text: string;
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
  dangerTipSeen: boolean;
}

export const SAVE_SCHEMA = 12;

export const METER_SCALE: Record<string, number> = {
  "six-days": 0.85,
  "dark-strategist": 0.66,
  "archbishop-pride": 0.62,
  "zeroeth-loop": 0.98,
};

const ROUTE_HINTS: Record<string, string> = {
  "broken-bell": "Opens if you leave the hub toward the Clock Tower.",
  "witchs-bargain": "Opens if you leave the hub toward City Hall.",
  "forgotten-name": "A later split on the tower road, down into the canals.",
  "broken-contract": "A later split on the City Hall road, away from the crypt.",
  "heros-burden": "Reached by breaking off from the tower or City Hall and running.",
  "iron-tyrant": "Opens if you seize the watch and the watergates.",
  "sword-saints-hunt": "A later split if you abandon the tower or bolt from a trap.",
  "contract-54": "Opens from the Cult road if you walk into the chapel.",
  "silent-council": "Opens from the Cult road if you enter the Guild Hall.",
  "ash-throne": "Opens on the Emilia road if you burn the city to the waterline.",
  "bride-of-cult": "Opens on the Emilia road if you lock her in the tower.",
  "reinhards-ruin": "Opens on the hero road if you spring the shelter traps.",
  "garden-of-blood": "Opens on the hero road if you drain the chalice.",
  "break-garden": "Opens if you refuse her hand at the last hub.",
  "throne-of-envy": "Opens if you take her hand at the last hub.",
  "final-morning": "A later split on the Garden road, if the camps unite.",
};

const CAST_NOTES: { flag: string; text: string }[] = [
  { flag: "beatrice_broken", text: "Beatrice's contract is broken." },
  { flag: "beatrice_drained", text: "Beatrice is drained." },
  { flag: "beatrice_with_you", text: "Beatrice is with you." },
  { flag: "emilia_captive", text: "Emilia is held captive." },
  { flag: "emilia_warned", text: "Emilia was warned." },
  { flag: "garfiel_with_you", text: "Garfiel is with you." },
  { flag: "julius_saved", text: "Julius was saved." },
  { flag: "wilhelm_spared", text: "Wilhelm was spared." },
];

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
    dangerTipSeen: false,
  };
}

function emptyFrac(): Record<MeterId, number> {
  return { trust: 0, city: 0, miasma: 0, control: 0 };
}

export function flagNote(flag: string): string {
  return BADGES[flag]?.desc ?? `${flag.replaceAll("_", " ")} is marked on this loop.`;
}

export function routeHint(routeId: string): string {
  return ROUTE_HINTS[routeId] ?? "A later choice at a crossroads opens this path.";
}

export function previewDelta(run: Run, meter: MeterId, delta: number): number {
  if (!delta) return 0;
  const scale = METER_SCALE[run.modeId] ?? 1;
  const frac = (run.meterFrac?.[meter] ?? 0) + delta * scale;
  return frac > 0 ? Math.floor(frac + 1e-9) : Math.ceil(frac - 1e-9);
}

function applyScaled(run: Run, meter: MeterId, delta: number): number {
  if (!delta) return 0;
  if (!run.meterFrac) run.meterFrac = emptyFrac();
  const scale = METER_SCALE[run.modeId] ?? 1;
  run.meterFrac[meter] = (run.meterFrac[meter] ?? 0) + delta * scale;
  const applied = run.meterFrac[meter] > 0 ? Math.floor(run.meterFrac[meter] + 1e-9) : Math.ceil(run.meterFrac[meter] - 1e-9);
  run.meterFrac[meter] -= applied;
  return applied;
}

function noteCause(run: Run, weight: number, text: string): void {
  if (!run.causes) run.causes = [];
  run.causes.push({ step: run.step ?? 0, weight, text });
  if (run.causes.length > 24) run.causes = run.causes.slice(-24);
}

export function whatLedHere(run: Run): string[] {
  const causes = [...(run.causes ?? [])];
  const ranked = causes.sort((a, b) => b.weight - a.weight || b.step - a.step).slice(0, 5);
  const picked = ranked.sort((a, b) => a.step - b.step);
  const lines = picked.map((cause) => cause.text);
  if (lines.length >= 3) return lines.slice(0, 5);
  return lines;
}

export function castStatus(run: Run): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const note of CAST_NOTES) {
    if (!run.flags.includes(note.flag)) continue;
    if (note.flag === "beatrice_with_you" && (run.flags.includes("beatrice_broken") || run.flags.includes("beatrice_drained"))) continue;
    if (seen.has(note.text)) continue;
    seen.add(note.text);
    lines.push(note.text);
  }
  return lines;
}

export function routeProgress(run: Run): { title: string; seen: number; total: number } | null {
  const card = cardById(run, run.cardId);
  const routeId = card?.routeId;
  if (!routeId || routeId === "prologue" || routeId === "hub") return null;
  const mode = modeOf(run);
  const route = mode.routes.find((item) => item.id === routeId);
  const cards = mode.cards.filter((item) => item.routeId === routeId);
  const seen = cards.filter((item) => run.seen.includes(item.id)).length;
  return { title: route?.title ?? routeId, seen, total: cards.length };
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
    causes: run.causes ?? [],
    meterFrac: { ...emptyFrac(), ...(run.meterFrac ?? {}) },
    step: run.step ?? 0,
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
    dangerTipSeen: parsed.dangerTipSeen ?? false,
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
  if (card.echo) return false;
  if (run.seen.includes(card.id)) return false;
  if (!card.requiresFlags.every((flag) => has(run.flags, flag))) return false;
  if (card.forbidsFlags.some((flag) => has(run.flags, flag))) return false;
  return true;
}

function echoReady(card: Card, run: Run): boolean {
  if (!card.echo || run.seen.includes(card.id)) return false;
  if (!card.requiresFlags.every((flag) => has(run.flags, flag))) return false;
  if (card.forbidsFlags.some((flag) => has(run.flags, flag))) return false;
  return true;
}

function takeDueEcho(run: Run, upcoming: Card): Card | null {
  const at = run.queues.findIndex((item) => {
    if (item.beforeCardId) return upcoming.id === item.beforeCardId;
    if (item.day) return upcoming.day >= item.day;
    return false;
  });
  if (at < 0) return null;
  const due = run.queues.splice(at, 1)[0]!;
  const card = cardById(run, due.cardId);
  if (!card || !echoReady(card, run)) return null;
  return card;
}

function showUpcoming(run: Run, upcoming: Card, fromQueue: boolean, resumeId: string | null): void {
  const echo = takeDueEcho(run, upcoming);
  if (echo) {
    if (echo.echo) noteCause(run, 4, echo.echo);
    show(run, echo, true, upcoming.id);
    return;
  }
  show(run, upcoming, fromQueue, resumeId);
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
    causes: [],
    meterFrac: emptyFrac(),
    step: 0,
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
  run.step = (run.step ?? 0) + 1;
  const beforeMeters = { ...run.meters };
  for (const meter of METERS) {
    let delta = choice.effects[meter.id] ?? 0;
    if (ward && delta < 0) delta = Math.ceil(delta / 2);
    const applied = applyScaled(run, meter.id, delta);
    run.meters[meter.id] = clamp(run.meters[meter.id] + applied);
  }
  if (ward) {
    for (const meter of METERS) run.meters[meter.id] = Math.max(5, Math.min(95, run.meters[meter.id]));
  }
  noteCause(run, 1, `You chose “${choice.label}”.`);
  for (const meter of METERS) {
    const swing = run.meters[meter.id] - beforeMeters[meter.id];
    const now = run.meters[meter.id];
    const entered = (now <= 20 || now >= 80) && beforeMeters[meter.id] > 20 && beforeMeters[meter.id] < 80;
    if (Math.abs(swing) >= 4 || entered) {
      const dir = swing > 0 ? "rose" : "fell";
      noteCause(run, entered ? 5 : 4, `${meter.label} ${dir} sharply after you chose “${choice.label}”.`);
    }
  }
  for (const flag of choice.setFlags) {
    if (!run.flags.includes(flag)) run.flags.push(flag);
    if (!meta.seenFlags.includes(flag)) meta.seenFlags.push(flag);
    if (!flag.startsWith("route_end_")) {
      const label = BADGES[flag]?.label ?? flag.replaceAll("_", " ");
      noteCause(run, 3, `You chose “${choice.label}”, and ${label} took hold.`);
    }
  }
  run.flags = run.flags.filter((flag) => !choice.clearFlags.includes(flag));
  if (choice.queueCard) noteCause(run, 3, `You chose “${choice.label}”, and that choice set a later scene in motion.`);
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
  for (const item of run.queues) {
    if (!item.day && !item.beforeCardId) item.delay -= 1;
  }
  if (choice.queueCard) {
    run.queues.push({
      cardId: choice.queueCard.cardId,
      delay: choice.queueCard.delay,
      day: choice.queueCard.day,
      beforeCardId: choice.queueCard.beforeCardId,
    });
  }
  const dueAt = run.queues.findIndex((item) => !item.day && !item.beforeCardId && item.delay <= 0);
  if (dueAt >= 0) {
    const due = run.queues.splice(dueAt, 1)[0]!;
    const queued = cardById(run, due.cardId);
    if (queued && eligible(queued, run)) {
      showUpcoming(run, queued, true, nextId);
      markRouteSplit(run, card, choice);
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
  showUpcoming(run, next, false, null);
  markRouteSplit(run, card, choice);
  return run.phase;
}

function markRouteSplit(run: Run, from: Card, choice: Choice): void {
  const next = cardById(run, run.cardId);
  const routeId = next?.routeId;
  if (!routeId || routeId === from.routeId || routeId === "prologue" || routeId === "hub") return;
  const route = modeOf(run).routes.find((item) => item.id === routeId);
  if (!route) return;
  noteCause(run, 5, `The path split toward ${route.title} after you chose “${choice.label}”.`);
  if (!run.toast) run.toast = `The path splits: ${route.title}`;
}

export function rebirth(run: Run): Run {
  const loop = run.loop + 1;
  return startRun(run.modeId, loop);
}

export function endingOf(run: Run): EndingDef | undefined {
  return modeOf(run).endings[run.endingId];
}

export function endingText(run: Run): string {
  const ending = endingOf(run);
  if (!ending) return "";
  const extra = ending.epilogues?.find((item) => run.flags.includes(item.flag));
  return extra ? `${ending.text}\n\n${extra.text}` : ending.text;
}

export function deathOf(run: Run): DeathDef | undefined {
  return DEATHS[run.deathId];
}

function choiceBreaksMeter(run: Run, choice: Choice): boolean {
  if (choice.deathId) return true;
  for (const meter of METERS) {
    const next = clamp(run.meters[meter.id] + previewDelta(run, meter.id, choice.effects[meter.id] ?? 0));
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
    const delta = previewDelta(run, meter.id, choice.effects[meter.id] ?? 0);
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
