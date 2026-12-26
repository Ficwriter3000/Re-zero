import "./style.css";
import { ensureAudio, lineFor, playArchbishop, playArt, playDeath, playEnding, playFlip, playHeartbeat, playSwipe, setRain, toggleMute } from "./audio";
import { checkAchievements, killByMeter, MAIN_MODES, endingOf, endingsOf, useProvidence, useShamak } from "./reigns/engine";
import { preloadCards } from "./reigns/preload";
import { currentCard, emptyMeta, rebirth, startRun, swipe, type Meta, type Run } from "./reigns/engine";
import { achievementsView, deathsView, dossierView, endingsView, gameView, helpView, menuView, routesView, warnView } from "./reigns/view";

const SAVE_KEY = "shared-sorrow-story-v5";

function loadMeta(): Meta {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem("shared-sorrow-story-v3") ?? localStorage.getItem("shared-sorrow-story-v2");
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<Meta>;
    return {
      ...emptyMeta(),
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
      saves: parsed.saves ?? {},
    };
  } catch {
    return emptyMeta();
  }
}

const found = document.querySelector("#app");
if (!(found instanceof HTMLElement)) throw new Error("Missing #app");
const app: HTMLElement = found;

let meta = loadMeta();
let run: Run | null = null;
let modeId = "";
let screen: "warn" | "menu" | "deaths" | "achievements" | "endings" | "help" | "routes" | "dossier" | "game" = meta.acknowledged ? "menu" : "warn";
let rewinding = false;
let routeTab = "six-days";
let subTimer = 0;
let offlineReady = false;
let lastArchbishop = "";
let confirmNew = "";
let moreOpen = false;

function persist(): void {
  if (run && screen === "game" && modeId) meta.saves[modeId] = run;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(meta)); } catch { /* private mode or quota */ }
}

function draw(): void {
  if (!meta.zeroethUnlocked && MAIN_MODES.every((id) => endingsOf(id).some((ending) => meta.endings.includes(ending.id)))) {
    meta.zeroethUnlocked = true;
  }
  if (meta.zeroethUnlocked) checkAchievements(meta, run);
  document.body.dataset.screen = screen;
  if (screen === "warn") app.replaceChildren(warnView());
  else if (screen === "deaths") app.replaceChildren(deathsView(meta));
  else if (screen === "achievements") app.replaceChildren(achievementsView(meta));
  else if (screen === "endings") app.replaceChildren(endingsView(meta));
  else if (screen === "help") app.replaceChildren(helpView());
  else if (screen === "routes") app.replaceChildren(routesView(meta, routeTab));
  else if (screen === "dossier") app.replaceChildren(dossierView(meta));
  else if (screen === "game" && run) app.replaceChildren(gameView(run, meta, moreOpen));
  else {
    app.replaceChildren(menuView(meta, offlineReady, confirmNew));
    startEmbers();
  }
}

function startEmbers(): void {
  const canvas = app.querySelector("canvas.embers");
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const fit = () => {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
  };
  fit();
  const bits = Array.from({ length: 28 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 2,
    v: 0.0004 + Math.random() * 0.0008,
  }));
  const tick = () => {
    if (!canvas.isConnected || !ctx) return;
    if (document.hidden) {
      requestAnimationFrame(tick);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const bit of bits) {
      bit.y -= bit.v;
      if (bit.y < 0) bit.y = 1;
      ctx.fillStyle = "rgba(180, 48, 72, 0.55)";
      ctx.beginPath();
      ctx.arc(bit.x * canvas.width, bit.y * canvas.height, bit.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function begin(id: string, fresh: boolean): void {
  modeId = id;
  if (fresh || !meta.saves[id]) {
    const loop = (meta.loops[id] ?? 0) + 1;
    meta.loops[id] = loop;
    run = startRun(id, loop);
  } else {
    run = meta.saves[id];
    if (run) run.providenceReveal = Boolean(run.providenceReveal);
  }
  screen = "game";
  persist();
  draw();
  if (run?.phase === "play") {
    rememberRoute();
    ensureAudio(meta.volume);
    speak(currentCard(run).art);
  }
}

function rememberRoute(): void {
  if (!run || run.phase !== "play") return;
  const id = currentCard(run).routeId;
  if (!id || id === "prologue" || id === "hub") return;
  const list = meta.routes[run.modeId] ?? [];
  if (!list.includes(id)) meta.routes[run.modeId] = [...list, id];
}

function speak(art: string): void {
  playFlip();
  const bishops = ["capella", "capella_alt", "regulus", "regulus_alt", "sirius", "gluttony"];
  if (bishops.includes(art)) {
    if (art !== lastArchbishop) playArchbishop();
    lastArchbishop = art;
  } else lastArchbishop = "";
  playArt(art, (file) => showSubs(file));
}

function danger(before: Run, after: Run): boolean {
  return (["trust", "city", "miasma", "control"] as const).some((key) => {
    const was = before.meters[key];
    const now = after.meters[key];
    const hot = (value: number) => value <= 15 || value >= 85;
    return hot(now) && !hot(was);
  });
}

function showSubs(file: string): void {
  window.clearTimeout(subTimer);
  document.querySelector(".subs")?.replaceChildren();
  if (!meta.cc) return;
  const line = lineFor(file);
  const slot = document.querySelector(".subs");
  if (!line || !slot) return;
  const pill = document.createElement("div");
  pill.className = "sub-pill";
  const jp = document.createElement("span");
  jp.className = "jp";
  jp.textContent = line.jp;
  const en = document.createElement("span");
  en.className = "en";
  en.textContent = line.en;
  pill.append(jp, en);
  slot.setAttribute("aria-live", "polite");
  slot.append(pill);
  subTimer = window.setTimeout(() => pill.classList.add("fade"), 3200);
}

function afterSwipe(dir: "left" | "right"): void {
  if (!run || screen !== "game") return;
  ensureAudio(meta.volume);
  if (run.phase === "death") {
    buzz([30, 40, 60]);
    const next = rebirth(run);
    meta.loops[next.modeId] = next.loop;
    run = next;
    rememberRoute();
    persist();
    draw();
    speak(currentCard(run).art);
    return;
  }
  if (run.phase === "ending") return;
  const before = { ...run, meters: { ...run.meters } };
  const cardId = currentCard(run).id;
  const mark = `${run.modeId}:${cardId}:${dir}`;
  if (!meta.seenChoices.includes(mark)) meta.seenChoices.push(mark);
  const phase = swipe(run, meta, dir);
  meta.loops[run.modeId] = run.loop;
  playSwipe(dir);
  if (danger(before, run)) playHeartbeat();
  if (phase === "death") playDeath();
  else if (phase === "ending") playEnding();
  else rememberRoute();
  persist();
  if (phase === "death") {
    showRewind(() => draw());
    return;
  }
  draw();
  if (phase === "play" && run) speak(currentCard(run).art);
}

async function saveCard(current: Run): Promise<void> {
  const death = current.phase === "death";
  const title = death ? "Return by Death" : "Ending";
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = new Image();
  const artName = death ? "shadow" : (endingOf(current)?.art ?? "beatrice");
  img.src = `${import.meta.env.BASE_URL}cards/${artName}.jpg?v=5`;
  await img.decode().catch(() => {});
  ctx.fillStyle = "#09080c";
  ctx.fillRect(0, 0, 600, 800);
  if (img.width) ctx.drawImage(img, 40, 40, 520, 693);
  ctx.fillStyle = "rgba(9,8,12,0.78)";
  ctx.fillRect(40, 640, 520, 93);
  ctx.fillStyle = "#f8f5ef";
  ctx.font = "28px Fraunces, serif";
  ctx.fillText(title, 56, 690);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "shared-sorrow.png", { type: "image/png" });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: "Shared Sorrow" }).catch(() => {});
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "shared-sorrow.png";
  link.click();
  URL.revokeObjectURL(link.href);
}

function showRewind(done: () => void): void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !run) {
    done();
    return;
  }
  rewinding = true;
  const overlay = document.createElement("div");
  overlay.className = "rewind";
  const frames = (run.trail ?? []).slice(-5);
  for (const frame of frames.reverse()) {
    const img = document.createElement("img");
    img.src = `${import.meta.env.BASE_URL}cards/${frame.art}.jpg?v=5`;
    img.alt = frame.label;
    overlay.append(img);
  }
  const finish = () => {
    if (!rewinding) return;
    rewinding = false;
    overlay.remove();
    done();
  };
  overlay.addEventListener("click", finish);
  document.body.append(overlay);
  window.setTimeout(finish, 1600);
}

function afterAbilityDeath(): void {
  if (!run) return;
  playDeath();
  persist();
  showRewind(() => draw());
}

function onClick(event: Event): void {
  const hit = event.target as HTMLElement;
  if (moreOpen && !hit.closest(".more-wrap")) {
    moreOpen = false;
    if (!hit.closest("[data-act]") && !hit.dataset.backdrop) {
      draw();
      return;
    }
  }
  if (hit.dataset.backdrop) {
    screen = "menu";
    draw();
    return;
  }
  const target = hit.closest<HTMLElement>("[data-act]");
  if (!target) return;
  const act = target.dataset.act;
  if (act === "ack") {
    meta.acknowledged = true;
    screen = "menu";
    persist();
    draw();
    return;
  }
  if (act === "new" && target.dataset.mode) {
    if (meta.saves[target.dataset.mode] && confirmNew !== target.dataset.mode) {
      confirmNew = target.dataset.mode;
      draw();
      return;
    }
    confirmNew = "";
    begin(target.dataset.mode, true);
    return;
  }
  if (act === "cancel-new") {
    confirmNew = "";
    draw();
    return;
  }
  if (act === "continue" && target.dataset.mode) {
    begin(target.dataset.mode, false);
    return;
  }
  if (moreOpen && !hit.closest(".more-wrap") && act !== "more") moreOpen = false;
  if (act === "more") {
    moreOpen = !moreOpen;
    draw();
    return;
  }
  if (act === "menu") {
    moreOpen = false;
    screen = "menu";
    persist();
    draw();
    return;
  }
  if (act === "back") {
    screen = "menu";
    draw();
    return;
  }
  if (act === "providence" && run && useProvidence(run, meta)) {
    ensureAudio(meta.volume);
    playHeartbeat();
    persist();
    if (killByMeter(run, meta)) {
      afterAbilityDeath();
      return;
    }
    draw();
    return;
  }
  if (act === "shamak" && run && useShamak(run, meta)) {
    ensureAudio(meta.volume);
    playArt("beatrice");
    persist();
    if (killByMeter(run, meta)) {
      afterAbilityDeath();
      return;
    }
    draw();
    return;
  }
  if (act === "rain") {
    meta.rain = !meta.rain;
    ensureAudio(meta.volume);
    setRain(meta.rain);
    persist();
    draw();
    return;
  }
  if (act === "save-card" && run) {
    void saveCard(run);
    return;
  }
  if (act === "unlock-zero") {
    meta.zeroethUnlocked = true;
    checkAchievements(meta, run);
    persist();
    draw();
    return;
  }
  if (act === "deaths" || act === "achievements" || act === "endings" || act === "help" || act === "routes" || act === "dossier") {
    moreOpen = false;
    if (act === "routes" && screen === "game" && run) routeTab = run.modeId;
    screen = act;
    draw();
    return;
  }
  if (act === "route-tab" && target.dataset.mode) {
    routeTab = target.dataset.mode;
    screen = "routes";
    draw();
    return;
  }
  if (act === "cc") {
    meta.cc = !meta.cc;
    persist();
    draw();
    return;
  }
  if (act === "fullscreen") {
    if (!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen !== "function") return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
    return;
  }
  if (act === "mute") {
    meta.volume = toggleMute(meta.volume);
    ensureAudio(meta.volume);
    setRain(meta.rain);
    persist();
    draw();
    return;
  }
  if (act === "close-ending") {
    if (modeId) meta.saves[modeId] = null;
    run = null;
    screen = "menu";
    persist();
    draw();
    return;
  }
  if (act === "return") {
    afterSwipe("left");
    return;
  }
  if (act === "swipe") commit(target.dataset.dir === "right" ? "right" : "left");
}

app.addEventListener("click", onClick);

let pointer = -1;
let origin = 0;

let dragX = 0;
let frame = 0;
let armed = false;
let flying = false;

function buzz(pattern: number | number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* no haptics */ }
}

function paintTilt(dx: number): void {
  dragX = dx;
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const card = document.querySelector("[data-swipe-card]");
    if (!(card instanceof HTMLElement)) return;
    const rot = Math.max(-16, Math.min(16, dragX / 14));
    card.style.transform = `translate3d(${dragX}px, ${Math.abs(dragX) * 0.03}px, 0) rotate(${rot}deg)`;
    const dir = dragX > 18 ? "right" : dragX < -18 ? "left" : "";
    card.classList.toggle("show-left", dir === "left");
    card.classList.toggle("show-right", dir === "right");
    const fade = Math.min(1, Math.abs(dragX) / 110);
    card.querySelectorAll<HTMLElement>(".preview").forEach((banner) => {
      const side = banner.classList.contains("left") ? "left" : "right";
      banner.style.opacity = side === dir ? String(fade) : "0";
    });
    const crossed = Math.abs(dragX) > 80;
    if (crossed && !armed) buzz(10);
    armed = crossed;
    document.querySelectorAll(".dots").forEach((node) => {
      const dot = node as HTMLElement;
      dot.classList.toggle("on", dot.dataset.dot === dir);
    });
  });
}

function springBack(): void {
  const card = document.querySelector("[data-swipe-card]");
  if (card instanceof HTMLElement) {
    card.classList.add("spring");
    card.style.transform = "translate3d(0, 0, 0) rotate(0deg)";
    card.classList.remove("show-left", "show-right");
    card.querySelectorAll<HTMLElement>(".preview").forEach((banner) => { banner.style.opacity = "0"; });
  }
  armed = false;
}

function commit(dir: "left" | "right"): void {
  if (flying) return;
  flying = true;
  buzz(20);
  const card = document.querySelector("[data-swipe-card]");
  if (card instanceof HTMLElement) card.classList.add(dir === "left" ? "fly-left" : "fly-right");
  window.setTimeout(() => {
    flying = false;
    afterSwipe(dir);
  }, 160);
}

app.addEventListener("pointerdown", () => ensureAudio(meta.volume));
app.addEventListener("pointerup", () => ensureAudio(meta.volume));
app.addEventListener("touchend", () => ensureAudio(meta.volume));
app.addEventListener("click", () => ensureAudio(meta.volume));

app.addEventListener("pointerdown", (event) => {
  const card = (event.target as HTMLElement).closest("[data-swipe-card]");
  if (!(card instanceof HTMLElement) || screen !== "game" || run?.phase !== "play") return;
  pointer = event.pointerId;
  origin = event.clientX;
  card.setPointerCapture?.(event.pointerId);
});
app.addEventListener("pointermove", (event) => {
  if (event.pointerId !== pointer) return;
  paintTilt(event.clientX - origin);
});
app.addEventListener("pointerup", (event) => {
  if (event.pointerId !== pointer) return;
  const dx = event.clientX - origin;
  pointer = -1;
  if (Math.abs(dx) > 80) commit(dx < 0 ? "left" : "right");
  else springBack();
});
app.addEventListener("pointercancel", () => {
  pointer = -1;
  springBack();
});
app.addEventListener("pointerover", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-act="swipe"]');
  if (!button) return;
  paintTilt(button.dataset.dir === "right" ? 90 : -90);
});
app.addEventListener("pointerout", (event) => {
  const button = (event.target as HTMLElement).closest('[data-act="swipe"]');
  if (!button || pointer !== -1) return;
  paintTilt(0);
});
function toggleFullscreen(): void {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

function syncViewport(): void {
  const height = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty("--vvh", `${Math.round(height)}px`);
}
window.visualViewport?.addEventListener("resize", syncViewport);
window.addEventListener("resize", syncViewport);
document.addEventListener("fullscreenchange", () => {
  syncViewport();
  draw();
});
syncViewport();

window.addEventListener("keydown", (event) => {
  ensureAudio(meta.volume);
  if ((event.key === "f" || event.key === "F") && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    toggleFullscreen();
  }
  if (event.key === "Escape") {
    if (moreOpen) {
      moreOpen = false;
      draw();
      return;
    }
    if (screen === "game") persist();
    if (screen !== "warn") {
      screen = "menu";
      draw();
    }
    return;
  }
  if (screen === "game" && run?.phase === "death" && (event.key === "Enter" || event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    afterSwipe("left");
    return;
  }
  if (screen !== "game" || !run || run.phase !== "play") return;
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") commit("left");
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") commit("right");
});

preloadCards();
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    window.location.reload();
  });
  const markOfflineReady = async () => {
    const cache = await caches.open("shared-sorrow-v8");
    const card = await cache.match("./cards/beatrice.jpg?v=5");
    const clip = await cache.match("./audio/death_rbd.mp3?v=5");
    const shell = await cache.match("./index.html");
    const ready = Boolean(card && clip && shell);
    if (ready === offlineReady) return ready;
    offlineReady = ready;
    if (screen === "menu") draw();
    return ready;
  };
  void navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(async () => {
    if (await markOfflineReady()) return;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      if (await markOfflineReady()) return;
    }
  }).catch(() => {});
}
draw();
