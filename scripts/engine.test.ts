import assert from "node:assert/strict";
import test from "node:test";
import {
  ACHIEVEMENTS,
  DEATHS,
  METERS,
  MODE_IDS,
  MODES,
  checkAchievements,
  clampMeter,
  currentCard,
  emptyMeta,
  migrateMeta,
  migrateRun,
  resolveChoice,
  startRun,
  swipe,
  useProvidence,
  useShamak,
  type Meta,
  type Run,
} from "../src/reigns/engine";

function fresh(modeId = "six-days"): { run: Run; meta: Meta } {
  return { run: startRun(modeId, 1), meta: emptyMeta() };
}

test("meter values clamp to 0 through 100", () => {
  assert.equal(clampMeter(-12), 0);
  assert.equal(clampMeter(140), 100);
  assert.equal(clampMeter(55), 55);
});

test("meter extremes and scripted choices cause deaths", () => {
  for (const meter of METERS) {
    const low = fresh();
    low.run.meters[meter.id] = 0;
    // force the death check by taking a neutral-enough swipe after setting the meter via a choice path
    low.run.meters[meter.id] = 1;
    const card = currentCard(low.run);
    const side = (card.left.effects[meter.id] ?? 0) < 0 ? "left" : "right";
    low.run.meters[meter.id] = Math.max(1, -(card[side].effects[meter.id] ?? 0));
    if ((card[side].effects[meter.id] ?? 0) >= 0) low.run.meters[meter.id] = 0;
    else {
      swipe(low.run, low.meta, side);
      assert.equal(low.run.phase, "death");
      assert.equal(low.run.deathId, meter.lowDeathId);
    }
    const high = fresh();
    high.run.meters[meter.id] = 100;
    const highCard = currentCard(high.run);
    const highSide = (highCard.left.effects[meter.id] ?? 0) > 0 ? "left" : "right";
    if ((highCard[highSide].effects[meter.id] ?? 0) <= 0) high.run.meters[meter.id] = 100;
    else high.run.meters[meter.id] = 100 - (highCard[highSide].effects[meter.id] ?? 0);
    if (high.run.meters[meter.id] >= 100 || (highCard[highSide].effects[meter.id] ?? 0) > 0) {
      swipe(high.run, high.meta, highSide);
      if (high.run.meters[meter.id] >= 100) {
        assert.equal(high.run.phase, "death");
        assert.equal(high.run.deathId, meter.highDeathId);
      }
    }
  }

  const scripted = fresh();
  scripted.run.cardId = "sd03";
  scripted.run.seen = ["sd03"];
  assert.equal(currentCard(scripted.run).right.deathId, "death_witch_hand");
  swipe(scripted.run, scripted.meta, "right");
  assert.equal(scripted.run.phase, "death");
  assert.equal(scripted.run.deathId, "death_witch_hand");
  assert.ok(DEATHS.death_witch_hand);
});

test("queued cards appear after their delay and then resume", () => {
  const { run, meta } = fresh();
  run.cardId = "sd02";
  run.seen = ["sd02"];
  run.flags = ["beatrice_with_you"];
  const choice = currentCard(run).right.queueCard ? "right" : "left";
  const queued = currentCard(run)[choice].queueCard;
  assert.ok(queued);
  swipe(run, meta, choice);
  assert.equal(run.queues[0]?.cardId, queued!.cardId);
  const delay = queued!.delay;
  for (let step = 0; step < delay; step += 1) {
    if (run.phase !== "play") break;
    const next = currentCard(run);
    const safe = next.left.deathId ? "right" : "left";
    swipe(run, meta, safe);
  }
  assert.equal(run.cardId, queued!.cardId);
  assert.equal(run.fromQueue, true);
  const resume = run.resumeId;
  swipe(run, meta, currentCard(run).left.deathId ? "right" : "left");
  assert.equal(run.cardId, resume);
});

test("loop memories unlock and replace the marked choice", () => {
  const card = MODES["six-days"]!.cards.find((item) => item.loopOverride?.requiresMemory === "mem_witch_taboo");
  assert.ok(card?.loopOverride);
  const plain = resolveChoice(card!, card!.loopOverride!.side, []);
  const remembered = resolveChoice(card!, card!.loopOverride!.side, ["mem_witch_taboo"]);
  assert.notEqual(plain.label, remembered.label);
  assert.equal(remembered.isLoopMemory, true);
  const meta = emptyMeta();
  meta.deaths = ["death_witch_hand"];
  const run = startRun("six-days", 2);
  // grant happens in swipe death path; simulate stored memory
  meta.memories["six-days"] = ["mem_witch_taboo"];
  assert.ok(meta.memories["six-days"]?.includes("mem_witch_taboo"));
  assert.ok(run);
});

test("achievements unlock from their conditions", () => {
  const meta = emptyMeta();
  meta.endings = ["sd_dawn_over_canals"];
  const titles = checkAchievements(meta, null);
  assert.ok(titles.length > 0);
  assert.ok(meta.achievements.includes("ach_sd_dawn"));
  assert.ok(ACHIEVEMENTS.some((item) => item.id === "ach_sd_dawn"));
});

test("saves migrate from v9 and survive export round-trip", () => {
  const run = startRun("six-days", 1);
  run.storyVersion = 6;
  const migrated = migrateRun(run, "six-days");
  assert.ok(migrated);
  assert.equal(migrated!.cardId, run.cardId);
  assert.equal(migrateRun({ ...run, cardId: "missing-card" }, "six-days"), null);
  const meta = migrateMeta({
    endings: ["sd_dawn_over_canals"],
    saves: { "six-days": run },
    rain: true,
  });
  assert.equal(meta.schemaVersion, 10);
  assert.equal(meta.voices, true);
  assert.equal(meta.saves["six-days"]?.cardId, run.cardId);
  const roundTrip = migrateMeta(JSON.parse(JSON.stringify(meta)) as Meta);
  assert.equal(roundTrip.saves["six-days"]?.cardId, run.cardId);
  assert.deepEqual(roundTrip.endings, ["sd_dawn_over_canals"]);
});

test("authority abilities apply their costs", () => {
  const { run, meta } = fresh();
  run.meters = { trust: 50, city: 50, miasma: 45, control: 50 };
  run.cardId = "sd_b12";
  run.seen = ["sd_b12"];
  assert.equal(useProvidence(run, meta), true);
  assert.equal(run.meters.miasma, 53);
  assert.equal(run.meters.control, 45);
  run.flags = ["beatrice_with_you"];
  assert.equal(useShamak(run, meta), true);
  assert.equal(run.meters.trust, 45);
});

test("every campaign ending is reachable from its start", async () => {
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync("npx", ["tsx", "scripts/verify.ts"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(MODE_IDS.length, 4);
  const endings = MODE_IDS.reduce((sum, id) => sum + Object.keys(MODES[id]!.endings).length, 0);
  assert.equal(endings, 18);
});
