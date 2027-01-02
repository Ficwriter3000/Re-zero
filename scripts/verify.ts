import { existsSync, readdirSync, readFileSync } from "node:fs";
import { ACHIEVEMENTS, BADGES, DEATHS, DOSSIER, MODE_IDS, MODES } from "../src/reigns/engine";
import { CARD_ARTS } from "../src/reigns/cards";

type Choice = {
  label: string;
  nextCardId: string | null;
  queueCard: { cardId: string; delay: number; day?: number; beforeCardId?: string } | null;
  deathId: string | null;
  endingId: string | null;
  setFlags?: string[];
  clearFlags?: string[];
};
type Card = {
  id: string;
  art: string;
  prompt: string;
  requiresFlags: string[];
  forbidsFlags: string[];
  left: Choice;
  right: Choice;
  loopOverride: { requiresMemory: string; choice: Choice } | null;
  day: number;
  echo?: string;
};

const publicStory = readFileSync("public/story.json", "utf8");
const srcStory = readFileSync("src/reigns/story.json", "utf8");
if (publicStory !== srcStory) throw new Error("story files differ");

const story = JSON.parse(publicStory) as {
  version: number;
  badges: Record<string, unknown>;
  deaths: Record<string, { grantMemory?: string }>;
  modes: Record<string, { cards: Card[]; endings: Record<string, unknown> }>;
};
if (!story.version) throw new Error("story version");

const manifest = JSON.parse(readFileSync("public/audio/manifest.json", "utf8")) as {
  voices: Record<string, string[]>;
  sfx: Record<string, string>;
  lines: Record<string, { jp?: string; en?: string }>;
};
const voiceFiles = [...new Set(Object.values(manifest.voices).flat())];
for (const file of [...voiceFiles, ...Object.values(manifest.sfx)]) {
  if (!existsSync(`public/audio/${file}`)) throw new Error(`missing audio ${file}`);
}
for (const file of voiceFiles) {
  const line = manifest.lines[file];
  if (!line?.jp?.trim() || !line?.en?.trim()) throw new Error(`missing subtitle ${file}`);
}

const diskCards = readdirSync("public/cards").filter((name) => name.endsWith(".jpg")).map((name) => name.replace(/\.jpg$/, ""));
for (const art of CARD_ARTS) {
  if (!existsSync(`public/cards/${art}.jpg`)) throw new Error(`missing card ${art}`);
}
for (const art of diskCards) {
  if (!CARD_ARTS.includes(art as typeof CARD_ARTS[number])) throw new Error(`unlisted card ${art}`);
}

const sw = readFileSync("public/sw.js", "utf8");
const swCards = [...sw.matchAll(/__CARD_ARTS__/g)];
if (!swCards.length) throw new Error("sw.js missing card injection point");
if (!sw.includes("version.json") || !sw.includes("no-store")) throw new Error("sw.js must bypass cache for updates");
const versions = JSON.parse(readFileSync("version.json", "utf8")) as { cacheVersion?: string };
if (versions.cacheVersion !== "shared-sorrow-v12") throw new Error("cache version");
for (const art of ["number_184", "kiritaka", "weeping_baker", "changed_watchman", "watch_captain", "watch_commander", "garrison_commander", "city_watch", "wounded_cultist", "spared_cultist", "cult_messenger", "cult_vanguard", "tower_guard", "shelter_crowd", "refugee_crowd", "panicking_crowd", "silent_crowd"]) {
  if (!existsSync(`public/cards/${art}.jpg`)) throw new Error(`missing new portrait ${art}`);
}
for (const art of CARD_ARTS) {
  if (!existsSync(`public/cards/${art}.jpg`)) throw new Error(`sw card ${art}`);
}

const fonts = readFileSync("public/fonts/fonts.css", "utf8");
for (const match of fonts.matchAll(/url\(([^)]+)\)/g)) {
  const file = match[1]!.replace(/['"]/g, "");
  if (!existsSync(`public/fonts/${file.replace(/^\.\//, "")}`)) throw new Error(`missing font ${file}`);
}
const webmanifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as { icons: { src: string }[] };
for (const icon of webmanifest.icons) {
  const file = icon.src.replace(/^\.\//, "");
  if (!existsSync(`public/${file}`)) throw new Error(`missing icon ${file}`);
}

const memories = new Set<string>();
for (const death of Object.values(story.deaths)) {
  if (death.grantMemory) memories.add(death.grantMemory);
}

function eligibleCard(card: Card, flags: Set<string>, seen: Set<string>): boolean {
  if (card.echo) return false;
  if (seen.has(card.id)) return false;
  if (!card.requiresFlags.every((flag) => flags.has(flag))) return false;
  if (card.forbidsFlags.some((flag) => flags.has(flag))) return false;
  return true;
}

function reachEndings(modeId: string): Set<string> {
  const mode = story.modes[modeId]!;
  const byId = new Map(mode.cards.map((card) => [card.id, card]));
  const start = MODES[modeId]!.startCardId;
  const reached = new Set<string>();
  const queue: { cardId: string; flags: string[]; seen: string[]; pending: { cardId: string; delay: number; day?: number; beforeCardId?: string }[]; resume: string | null }[] = [
    { cardId: start, flags: [], seen: [start], pending: [], resume: null },
  ];
  const visited = new Set<string>();
  while (queue.length) {
    const state = queue.shift()!;
    const key = `${state.cardId}|${state.flags.slice().sort().join(",")}|${state.seen.join(",")}|${state.pending.map((item) => `${item.cardId}:${item.delay}`).join(",")}|${state.resume ?? ""}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (visited.size > 250000) throw new Error(`${modeId} reachability search overflow`);
    const card = byId.get(state.cardId);
    if (!card) throw new Error(`${modeId} missing ${state.cardId}`);
    const choices = [card.left, card.right];
    if (card.loopOverride && memories.has(card.loopOverride.requiresMemory)) choices.push(card.loopOverride.choice);
    for (const choice of choices) {
      if (choice.endingId) {
        reached.add(choice.endingId);
        continue;
      }
      if (choice.deathId) continue;
      const flags = new Set(state.flags);
      for (const flag of choice.setFlags ?? []) flags.add(flag);
      for (const flag of choice.clearFlags ?? []) flags.delete(flag);
      const pending = state.pending.map((item) => item.day || item.beforeCardId ? { ...item } : { ...item, delay: item.delay - 1 });
      if (choice.queueCard) pending.push({ ...choice.queueCard });
      let nextId = choice.nextCardId;
      if (state.resume) nextId = state.resume;
      if (!nextId) {
        const index = mode.cards.findIndex((item) => item.id === card.id);
        nextId = mode.cards[index + 1]?.id ?? mode.cards[mode.cards.length - 1]!.id;
      }
      const due = pending.findIndex((item) => !item.day && !item.beforeCardId && item.delay <= 0);
      let resume = state.resume && !choice.nextCardId ? null : state.resume;
      if (state.resume) resume = null;
      let showId = nextId;
      let fromQueue = false;
      if (due >= 0) {
        const item = pending.splice(due, 1)[0]!;
        const queued = byId.get(item.cardId);
        if (queued && eligibleCard(queued, flags, new Set(state.seen))) {
          showId = queued.id;
          fromQueue = true;
          resume = nextId;
        }
      }
      if (!fromQueue) {
        const startIndex = mode.cards.findIndex((item) => item.id === showId);
        if (startIndex < 0) throw new Error(`${modeId} unknown next ${showId}`);
        const found = mode.cards.slice(startIndex).find((item) => eligibleCard(item, flags, new Set(state.seen)))
          ?? mode.cards.find((item) => eligibleCard(item, flags, new Set(state.seen)));
        if (!found) continue;
        showId = found.id;
      }
      const upcoming = byId.get(showId);
      const echoAt = upcoming ? pending.findIndex((item) => item.beforeCardId ? upcoming.id === item.beforeCardId : Boolean(item.day && upcoming.day >= item.day)) : -1;
      if (echoAt >= 0) {
        const item = pending.splice(echoAt, 1)[0]!;
        const echo = byId.get(item.cardId);
        if (echo?.echo && !state.seen.includes(echo.id) && echo.requiresFlags.every((flag) => flags.has(flag))) {
          resume = showId;
          showId = echo.id;
          fromQueue = true;
        }
      }
      const seen = state.seen.includes(showId) ? state.seen : [...state.seen, showId];
      queue.push({ cardId: showId, flags: [...flags], seen, pending, resume });
    }
  }
  return reached;
}

for (const id of MODE_IDS) {
  const mode = MODES[id]!;
  const raw = story.modes[id]!;
  const ids = new Set(mode.cards.map((card) => card.id));
  const endings = new Set(Object.keys(mode.endings));
  const settable = new Set<string>();
  const walk = (choice: Choice, cardId: string) => {
    if (choice.nextCardId && !ids.has(choice.nextCardId)) throw new Error(`${cardId} next ${choice.nextCardId}`);
    if (choice.queueCard && !ids.has(choice.queueCard.cardId)) throw new Error(`${cardId} queue ${choice.queueCard.cardId}`);
    if (choice.queueCard && choice.nextCardId && !ids.has(choice.nextCardId)) throw new Error(`${cardId} queue resume ${choice.nextCardId}`);
    if (choice.deathId && !DEATHS[choice.deathId]) throw new Error(`${cardId} death ${choice.deathId}`);
    for (const flag of choice.setFlags ?? []) settable.add(flag);
    if (choice.endingId && !endings.has(choice.endingId)) throw new Error(`${cardId} ending ${choice.endingId}`);
  };
  for (const card of raw.cards) {
    if (card.prompt.length > 250) throw new Error(`prompt ${card.id} ${card.prompt.length}`);
    if (!existsSync(`public/cards/${card.art}.jpg`)) throw new Error(card.art);
    if (!manifest.voices[card.art]?.length) throw new Error(`voice ${card.art}`);
    for (const flag of card.requiresFlags) {
      if (card.forbidsFlags.includes(flag)) throw new Error(`${card.id} requires and forbids ${flag}`);
    }
    if (card.loopOverride && !memories.has(card.loopOverride.requiresMemory)) {
      throw new Error(`${card.id} memory ${card.loopOverride.requiresMemory} is never granted`);
    }
    walk(card.left, card.id);
    walk(card.right, card.id);
    if (card.loopOverride) walk(card.loopOverride.choice, card.id);
  }
  for (const card of raw.cards) {
    for (const flag of card.requiresFlags) {
      if (!settable.has(flag)) throw new Error(`${id} required flag never set in this campaign: ${flag}`);
    }
  }
  const reached = reachEndings(id);
  for (const endingId of endings) {
    if (!reached.has(endingId)) throw new Error(`unreachable ending ${endingId}`);
  }
}
for (const flag of Object.keys(BADGES)) {
  if (flag.startsWith("mem_") && ![...Object.values(story.deaths)].some((death) => death.grantMemory === flag)) {
    throw new Error(`memory never granted ${flag}`);
  }
}

const six = story.modes["six-days"]!;
const sixById = new Map(six.cards.map((card) => [card.id, card]));
for (const id of ["sd_echo_emilia", "sd_echo_vials", "sd_echo_shelter", "sd_echo_baker"]) {
  const card = sixById.get(id);
  if (!card?.echo) throw new Error(`missing echo card ${id}`);
}
if (sixById.get("sd03")?.left.queueCard?.cardId !== "sd_echo_emilia") throw new Error("sd03 echo hook");
if (sixById.get("sd04")?.right.queueCard?.day !== 4) throw new Error("sd04 echo schedule");
if (sixById.get("sd_w02")?.left.queueCard?.beforeCardId !== "sd_w07") throw new Error("shelter echo schedule");
if (sixById.get("sd_b02")?.left.queueCard?.day !== 3) throw new Error("baker echo schedule");
for (const [cardId, flag] of [["sd_h14", "route_end_heros_burden"], ["sd_g11", "route_end_forgotten_name"], ["sd_b14", "route_end_broken_bell"], ["sd_k11", "route_end_broken_contract"]] as const) {
  const card = sixById.get(cardId);
  if (!card?.left.setFlags?.includes(flag) || !card.right.setFlags?.includes(flag)) throw new Error(`${cardId} route flag`);
}
const dawn = six.endings.sd_dawn_over_canals as { epilogues?: { flag: string }[] };
const quiet = six.endings.sd_quiet_hero as { epilogues?: { flag: string }[] };
if (dawn.epilogues?.length !== 2 || quiet.epilogues?.length !== 4) throw new Error("route epilogues");

if (!ACHIEVEMENTS.length || !DOSSIER.length) throw new Error("empty tables");
if (!existsSync("public/audio/loop_rbd.mp3")) throw new Error("missing loop sting");
const danglers = new Set(["to", "of", "the", "a", "and", "which", "through", "for", "with", "his", "her", "their", "buy", "feels"]);
const review: string[] = [];
for (const mode of Object.values(story.modes)) {
  for (const card of mode.cards) {
    const labels = [card.left.label, card.right.label, card.loopOverride?.choice.label].filter(Boolean) as string[];
    for (const label of labels) {
      const last = label.trim().split(/\s+/).pop()?.replace(/[.,!?;:'"]+$/g, "").toLowerCase() ?? "";
      if (danglers.has(last)) review.push(`${card.id}: dangling "${label}"`);
      if (/\b(Emilias|Beatrices|Capellas|Sirius|Regulus|Juliuss|Wilhelms|Theresias|Anastasias|Ottos|Greed)\b/.test(label) && !label.includes("'")) {
        if (/Emilias|Beatrices|Capellas|Juliuss|Wilhelms|Theresias|Anastasias|Ottos/.test(label)) review.push(`${card.id}: missing apostrophe "${label}"`);
      }
    }
  }
}
if (review.length) {
  console.log("label review:");
  for (const line of review) console.log(`- ${line}`);
}
console.log(`ok ${MODE_IDS.length} modes, graph, badges, fonts, and audio files check out`);
