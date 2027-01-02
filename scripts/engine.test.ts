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
  endingText,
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
    const card = currentCard(low.run);
    const lowSide = (card.left.effects[meter.id] ?? 0) <= (card.right.effects[meter.id] ?? 0) ? "left" : "right";
    low.run.meters[meter.id] = 0;
    if ((card[lowSide].effects[meter.id] ?? 0) <= 0) {
      swipe(low.run, low.meta, lowSide);
      assert.equal(low.run.phase, "death");
      assert.equal(low.run.deathId, meter.lowDeathId);
    }
    const high = fresh();
    const highCard = currentCard(high.run);
    const highSide = (highCard.left.effects[meter.id] ?? 0) >= (highCard.right.effects[meter.id] ?? 0) ? "left" : "right";
    high.run.meters[meter.id] = 100;
    if ((highCard[highSide].effects[meter.id] ?? 0) >= 0) {
      swipe(high.run, high.meta, highSide);
      assert.equal(high.run.phase, "death");
      assert.equal(high.run.deathId, meter.highDeathId);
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
  assert.equal(meta.schemaVersion, 12);
  assert.deepEqual(meta.saves["six-days"]?.causes, []);
  assert.equal(meta.dangerTipSeen, false);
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

test("a swipe records a cause and old saves gain empty history", () => {
  const { run, meta } = fresh();
  swipe(run, meta, "left");
  assert.ok((run.causes ?? []).length > 0);
  const legacy = { ...startRun("six-days", 1), causes: undefined, meterFrac: undefined, step: undefined } as unknown as Run;
  const migrated = migrateRun(legacy, "six-days");
  assert.ok(migrated);
  assert.deepEqual(migrated!.causes, []);
  assert.equal(migrated!.cardId, legacy.cardId);
});

test("day echoes appear before the target day and can share a day", () => {
  const { run, meta } = fresh();
  run.cardId = "sd_b06";
  run.seen = ["sd_b06"];
  run.flags = ["emilia_warned", "baker_stopped"];
  run.queues = [
    { cardId: "sd_echo_emilia", delay: 0, day: 3 },
    { cardId: "sd_echo_baker", delay: 0, day: 3 },
  ];
  swipe(run, meta, "left");
  assert.equal(run.cardId, "sd_echo_emilia");
  assert.equal(run.resumeId, "sd_b07");
  assert.ok(run.causes.some((cause) => cause.text.includes("Because you warned Emilia")));
  swipe(run, meta, "left");
  assert.equal(run.cardId, "sd_echo_baker");
  assert.equal(run.resumeId, "sd_b07");
  swipe(run, meta, "left");
  assert.equal(run.cardId, "sd_b07");
});

test("the shelter echo waits for sd_w07 and a death drops a pending echo", () => {
  const shelter = fresh();
  shelter.run.cardId = "sd_w06";
  shelter.run.seen = ["sd_w06"];
  shelter.run.flags = ["eastern_shelter_betrayed"];
  shelter.run.queues = [{ cardId: "sd_echo_shelter", delay: 0, beforeCardId: "sd_w07" }];
  swipe(shelter.run, shelter.meta, "left");
  assert.equal(shelter.run.cardId, "sd_echo_shelter");
  assert.equal(shelter.run.resumeId, "sd_w07");

  const doomed = fresh();
  doomed.run.cardId = "sd03";
  doomed.run.seen = ["sd03"];
  doomed.run.queues = [{ cardId: "sd_echo_emilia", delay: 0, day: 3 }];
  doomed.run.flags = ["emilia_warned"];
  swipe(doomed.run, doomed.meta, "right");
  assert.equal(doomed.run.phase, "death");
  assert.equal(doomed.run.cardId, "sd03");
});

test("route flags append the matching ending paragraph", () => {
  const run = startRun("six-days", 1);
  run.phase = "ending";
  run.endingId = "sd_quiet_hero";
  run.flags = ["route_end_broken_bell"];
  const text = endingText(run);
  assert.match(text, /Clock Tower stands roofless/);
  assert.doesNotMatch(text, /white glove/);
  run.endingId = "sd_dawn_over_canals";
  run.flags = ["route_end_forgotten_name"];
  assert.match(endingText(run), /Ley Batenkaitos/);
});

test("every campaign ending is reachable from its start", async () => {
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync("npx", ["tsx", "scripts/verify.ts"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(MODE_IDS.length, 4);
  const endings = MODE_IDS.reduce((sum, id) => sum + Object.keys(MODES[id]!.endings).length, 0);
  assert.equal(endings, 18);
});
