import { existsSync, readdirSync, readFileSync } from "node:fs";
import { ACHIEVEMENTS, DEATHS, DOSSIER, MODE_IDS, MODES } from "../src/reigns/engine";

const story = JSON.parse(readFileSync("public/story.json", "utf8")) as {
  version: number;
  modes: Record<string, { cards: { id: string; art: string; left: Choice; right: Choice; loopOverride: { choice: Choice } | null }[]; endings: Record<string, unknown> }>;
  deaths: Record<string, unknown>;
};
type Choice = { nextCardId: string | null; queueCard: { cardId: string } | null; deathId: string | null; endingId: string | null };

if (story.version !== 5) throw new Error("story version");
const manifest = JSON.parse(readFileSync("public/audio/manifest.json", "utf8")) as { voices: Record<string, string[]>; sfx: Record<string, string>; lines: Record<string, unknown> };
for (const file of [...Object.values(manifest.voices).flat(), ...Object.values(manifest.sfx)]) {
  if (!existsSync(`public/audio/${file}`)) throw new Error(`missing audio ${file}`);
}
for (const file of Object.keys(manifest.lines)) {
  if (!existsSync(`public/audio/${file}`)) throw new Error(`missing line audio ${file}`);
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
    if (choice.endingId) {
      if (!endings.has(choice.endingId)) throw new Error(`${cardId} ending ${choice.endingId}`);
      reached.add(choice.endingId);
    }
  };
  for (const card of mode.cards) {
    if (!existsSync(`public/cards/${card.art}.jpg`)) throw new Error(card.art);
    if (!manifest.voices[card.art]?.length) throw new Error(`voice ${card.art}`);
    walk(card.left, card.id);
    walk(card.right, card.id);
    if (card.loopOverride) walk(card.loopOverride.choice, card.id);
  }
  for (const endingId of endings) if (!reached.has(endingId)) throw new Error(`unreachable ${endingId}`);
}

if (!ACHIEVEMENTS.length || !DOSSIER.length) throw new Error("empty tables");
if (readdirSync("public/cards").filter((name) => name.endsWith(".jpg")).length !== 34) throw new Error("card files");
console.log(`ok ${MODE_IDS.length} modes, graph and audio files check out`);
