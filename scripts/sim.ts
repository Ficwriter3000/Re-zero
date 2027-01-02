import {
  DEATHS,
  MODE_IDS,
  MODES,
  currentCard,
  emptyMeta,
  resolveChoice,
  startRun,
  swipe,
  type Run,
} from "../src/reigns/engine";

const RUNS = Number(process.env.SIM_RUNS ?? 400);
const MAX_STEPS = 240;

function cloneRun(run: Run): Run {
  return structuredClone(run);
}

function snapshot(run: Run): string {
  return JSON.stringify({
    meters: run.meters,
    flags: [...run.flags].sort(),
    queues: run.queues,
    cardId: run.cardId,
    phase: run.phase,
    deathId: run.deathId,
    endingId: run.endingId,
  });
}

function pickSide(run: Run, memories: string[], rng: () => number): "left" | "right" {
  const card = currentCard(run);
  const left = resolveChoice(card, "left", memories);
  const right = resolveChoice(card, "right", memories);
  const safe: ("left" | "right")[] = [];
  if (!left.deathId) safe.push("left");
  if (!right.deathId) safe.push("right");
  const pool = safe.length ? safe : (["left", "right"] as const);
  return pool[Math.floor(rng() * pool.length)]!;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function reconverges(run: Run, memories: string[]): boolean {
  const left = cloneRun(run);
  const right = cloneRun(run);
  const leftMeta = emptyMeta();
  const rightMeta = emptyMeta();
  leftMeta.memories[run.modeId] = [...memories];
  rightMeta.memories[run.modeId] = [...memories];
  swipe(left, leftMeta, "left");
  swipe(right, rightMeta, "right");
  return snapshot(left) === snapshot(right);
}

function deathKind(run: Run): "meter" | "story" | "other" {
  if (run.phase !== "death") return "other";
  const kind = DEATHS[run.deathId]?.kind;
  if (kind === "meter") return "meter";
  if (kind === "story") return "story";
  return "other";
}

function simulateCampaign(modeId: string, seed: number) {
  const rng = mulberry32(seed);
  let meterDeaths = 0;
  let storyDeaths = 0;
  let unfinished = 0;
  const endings = new Map<string, number>();
  let choices = 0;
  let reconvergent = 0;

  for (let i = 0; i < RUNS; i++) {
    const run = startRun(modeId, 1);
    const meta = emptyMeta();
    let steps = 0;
    while (run.phase === "play" && steps < MAX_STEPS) {
      const memories = meta.memories[modeId] ?? [];
      choices += 1;
      if (reconverges(run, memories)) reconvergent += 1;
      swipe(run, meta, pickSide(run, memories, rng));
      steps += 1;
    }
    if (run.phase === "death") {
      const kind = deathKind(run);
      if (kind === "meter") meterDeaths += 1;
      else if (kind === "story") storyDeaths += 1;
      else unfinished += 1;
    } else if (run.phase === "ending") {
      const id = run.endingId || "(none)";
      endings.set(id, (endings.get(id) ?? 0) + 1);
    } else unfinished += 1;
  }

  return { meterDeaths, storyDeaths, unfinished, endings, choices, reconvergent };
}

function pct(n: number, d: number): string {
  return `${((100 * n) / d).toFixed(1)}%`;
}

console.log(`Shared Sorrow sim  ${RUNS} runs/campaign  avoid story-death choices, else random`);
for (const [index, modeId] of MODE_IDS.entries()) {
  const result = simulateCampaign(modeId, 1000 + index * 97);
  const title = MODES[modeId]?.title ?? modeId;
  const endingBits = [...result.endings.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => `${id} ${count}`)
    .join(", ") || "none";
  console.log(
    `${title}: meter ${result.meterDeaths}/${RUNS} (${pct(result.meterDeaths, RUNS)})  story ${result.storyDeaths}/${RUNS} (${pct(result.storyDeaths, RUNS)})  unfinished ${result.unfinished}  reconverge ${pct(result.reconvergent, result.choices)}  endings ${endingBits}`,
  );
}
