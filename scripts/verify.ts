import { existsSync, readdirSync, readFileSync } from "node:fs";
import { ACHIEVEMENTS, BADGES, DEATHS, DOSSIER, MODE_IDS, MODES } from "../src/reigns/engine";
import { CARD_ARTS } from "../src/reigns/cards";

type Choice = {
  nextCardId: string | null;
  queueCard: { cardId: string } | null;
  deathId: string | null;
  endingId: string | null;
  setFlags?: string[];
};
type Card = {
  id: string;
  art: string;
  prompt: string;
  requiresFlags: string[];
  left: Choice;
  right: Choice;
  loopOverride: { requiresMemory: string; choice: Choice } | null;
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

const settable = new Set<string>();
const memories = new Set<string>();
for (const death of Object.values(story.deaths)) {
  if (death.grantMemory) memories.add(death.grantMemory);
}
for (const id of MODE_IDS) {
  const mode = MODES[id]!;
  const ids = new Set(mode.cards.map((card) => card.id));
  const endings = new Set(Object.keys(mode.endings));
  const reached = new Set<string>();
  const walk = (choice: Choice, cardId: string) => {
    if (choice.nextCardId && !ids.has(choice.nextCardId)) throw new Error(`${cardId} next ${choice.nextCardId}`);
    if (choice.queueCard && !ids.has(choice.queueCard.cardId)) throw new Error(`${cardId} queue ${choice.queueCard.cardId}`);
    if (choice.deathId && !DEATHS[choice.deathId]) throw new Error(`${cardId} death ${choice.deathId}`);
    for (const flag of choice.setFlags ?? []) settable.add(flag);
    if (choice.endingId) {
      if (!endings.has(choice.endingId)) throw new Error(`${cardId} ending ${choice.endingId}`);
      reached.add(choice.endingId);
    }
  };
  for (const card of mode.cards) {
    if (card.prompt.length > 250) throw new Error(`prompt ${card.id} ${card.prompt.length}`);
    if (!existsSync(`public/cards/${card.art}.jpg`)) throw new Error(card.art);
    if (!manifest.voices[card.art]?.length) throw new Error(`voice ${card.art}`);
    walk(card.left, card.id);
    walk(card.right, card.id);
    if (card.loopOverride) {
      memories.add(card.loopOverride.requiresMemory);
      walk(card.loopOverride.choice, card.id);
    }
  }
  for (const endingId of endings) if (!reached.has(endingId)) throw new Error(`unreachable ${endingId}`);
}

for (const mode of Object.values(story.modes)) {
  for (const card of mode.cards) {
    for (const flag of card.requiresFlags) {
      if (!settable.has(flag)) throw new Error(`required flag never set: ${flag}`);
    }
  }
}
for (const flag of Object.keys(BADGES)) {
  if (flag.startsWith("mem_") && ![...Object.values(story.deaths)].some((death) => death.grantMemory === flag)) {
    throw new Error(`memory never granted ${flag}`);
  }
}

if (!ACHIEVEMENTS.length || !DOSSIER.length) throw new Error("empty tables");
console.log(`ok ${MODE_IDS.length} modes, graph, badges, fonts, and audio files check out`);
