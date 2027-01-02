import "./style.css";
import { ensureAudio, lineFor, playArchbishop, playArt, playDeath, playEnding, playFlip, playHeartbeat, playLoop, playSwipe, setChannels, setRain, toggleMute, type VoiceMood } from "./audio";
import { checkAchievements, killByMeter, MAIN_MODES, MODE_IDS, STORY_VERSION, endingOf, deathOf, endingsOf, migrateMeta, migrateRun, useProvidence, useShamak } from "./reigns/engine";
import { preloadCards } from "./reigns/preload";
import { currentCard, emptyMeta, rebirth, startRun, swipe, type Meta, type Run } from "./reigns/engine";
import { achievementsView, creditsView, deathsView, dossierView, endingsView, gameView, helpView, menuView, routesView, warnView } from "./reigns/view";
import { CARD_ARTS, cardUrl, audioUrl } from "./reigns/assets";
import { CACHE_VERSION } from "./version";

const SAVE_KEY = "shared-sorrow-story-v5";

function loadRun(modeId: string, saved: Run | null | undefined): Run | null {
  return migrateRun(saved, modeId);
}

function loadMeta(): Meta {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return emptyMeta();
    return migrateMeta(JSON.parse(raw) as Partial<Meta>);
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
let screen: "warn" | "menu" | "deaths" | "achievements" | "endings" | "help" | "credits" | "routes" | "dossier" | "game" = meta.acknowledged ? "menu" : "warn";
let rewinding = false;
let routeTab = MODE_IDS[0] ?? "";
let subTimer = 0;
let offlineReady = false;
let lastArchbishop = "";
let confirmNew = "";
let moreOpen = false;
let notebookOpen = false;
let dangerTipOpen = false;
let overlayReturn: "menu" | "game" = "menu";

function persist(): void {
  if (run && screen === "game" && modeId) {
    run.storyVersion = STORY_VERSION;
    meta.saves[modeId] = run;
  }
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
  else if (screen === "credits") app.replaceChildren(creditsView());
  else if (screen === "routes") app.replaceChildren(routesView(meta, routeTab, run));
  else if (screen === "dossier") app.replaceChildren(dossierView(meta));
  else if (screen === "game" && run) app.replaceChildren(gameView(run, meta, moreOpen, notebookOpen, dangerTipOpen));
  else {
    app.replaceChildren(menuView(meta, offlineReady, confirmNew));
    if (saveNote) app.querySelector(".menu")?.append(elNote(saveNote));
    startEmbers();
  }
  focusDialog();
}

function elNote(text: string): HTMLElement {
  const note = document.createElement("p");
  note.className = "save-note";
  note.textContent = text;
  return note;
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
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
    run = loadRun(id, meta.saves[id]);
    if (!run) {
      meta.saves[id] = null;
      screen = "menu";
      persist();
      draw();
      return;
    }
  }
  screen = "game";
  notebookOpen = false;
  dangerTipOpen = Boolean(run && run.phase === "play" && !meta.dangerTipSeen && inDanger(run));
  persist();
  draw();
  setChannels(meta.voices, meta.sfx);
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

function voiceMood(): VoiceMood {
  if (!run || run.phase !== "play") return "calm";
  const card = currentCard(run);
  const critical = Object.values(run.meters).some((value) => value <= 20 || value >= 80);
  if (card.boss) return "boss";
  if (run.meters.miasma >= 65) return "grim";
  if (critical || card.day >= 4) return "tense";
  return "calm";
}

function speak(art: string): void {
  playFlip();
  if (run?.phase === "play" && currentCard(run).echo) return;
  const bishops = ["capella", "capella_alt", "regulus", "regulus_alt", "sirius", "gluttony"];
  if (bishops.includes(art)) {
    if (art !== lastArchbishop) playArchbishop();
    lastArchbishop = art;
  } else lastArchbishop = "";
  playArt(art, (file, seconds) => showSubs(file, seconds), voiceMood());
}

function inDanger(current: Run): boolean {
  return (["trust", "city", "miasma", "control"] as const).some((key) => current.meters[key] <= 20 || current.meters[key] >= 80);
}

function enteredDanger(before: Run, after: Run): boolean {
  return (["trust", "city", "miasma", "control"] as const).some((key) => {
    const hot = (value: number) => value <= 20 || value >= 80;
    return hot(after.meters[key]) && !hot(before.meters[key]);
  });
}

function danger(before: Run, after: Run): boolean {
  return (["trust", "city", "miasma", "control"] as const).some((key) => {
    const was = before.meters[key];
    const now = after.meters[key];
    const hot = (value: number) => value <= 15 || value >= 85;
    return hot(now) && !hot(was);
  });
}

function dismissSubs(): void {
  window.clearTimeout(subTimer);
  document.querySelector(".subs")?.replaceChildren();
}

function showSubs(file: string, seconds = 2.8): void {
  dismissSubs();
  if (!meta.cc) return;
  const line = lineFor(file);
  const slot = document.querySelector(".subs");
  if (!line || !slot) return;
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "sub-pill";
  pill.setAttribute("aria-label", "Dismiss subtitle");
  const jp = document.createElement("span");
  jp.className = "jp";
  jp.textContent = line.jp;
  const en = document.createElement("span");
  en.className = "en";
  en.textContent = line.en;
  pill.append(jp, en);
  pill.addEventListener("click", (event) => {
    event.stopPropagation();
    dismissSubs();
  });
  slot.setAttribute("aria-live", "polite");
  slot.append(pill);
  const hold = Math.max(1600, Math.round(seconds * 1000));
  subTimer = window.setTimeout(() => pill.classList.add("fade"), hold);
}

function afterSwipe(dir: "left" | "right"): void {
  if (!run || screen !== "game") return;
  ensureAudio(meta.volume);
  if (run.phase === "death") {
    buzz([30, 40, 60]);
    playLoop();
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
  let phase: Run["phase"];
  try {
    phase = swipe(run, meta, dir);
  } catch {
    meta.saves[run.modeId] = null;
    run = null;
    screen = "menu";
    persist();
    draw();
    return;
  }
  meta.loops[run.modeId] = run.loop;
  playSwipe(dir);
  if (danger(before, run)) playHeartbeat();
  if (phase === "play" && enteredDanger(before, run)) {
    buzz(12);
    if (!meta.dangerTipSeen) dangerTipOpen = true;
  }
  if (phase === "death") {
    playDeath();
    buzz([12, 40, 12]);
  }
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

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number): void {
  const words = text.split(/\s+/);
  let line = "";
  let row = 0;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y + row * lineHeight);
      line = word;
      row += 1;
      if (row >= maxLines) return;
    } else line = next;
  }
  if (row < maxLines && line) ctx.fillText(line, x, y + row * lineHeight);
}

async function saveCard(current: Run): Promise<void> {
  const death = current.phase === "death";
  const deathInfo = death ? deathOf(current) : undefined;
  const ending = death ? undefined : endingOf(current);
  const title = death ? (deathInfo?.title ?? "Return by Death") : (ending?.title ?? "Ending");
  const detail = death ? (deathInfo?.epitaph ?? "") : "";
  await Promise.all([
    document.fonts.load("600 28px Fraunces"),
    document.fonts.load("400 16px Outfit"),
  ]);
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = new Image();
  const artName = death ? (deathInfo?.art ?? "shadow") : (ending?.art ?? "beatrice");
  img.src = cardUrl(artName);
  await img.decode().catch(() => {});
  ctx.fillStyle = "#09080c";
  ctx.fillRect(0, 0, 600, 800);
  if (img.width) ctx.drawImage(img, 40, 40, 520, 693);
  ctx.fillStyle = "rgba(9,8,12,0.78)";
  ctx.fillRect(40, 600, 520, 133);
  ctx.fillStyle = "#f8f5ef";
  ctx.font = "600 28px Fraunces, serif";
  wrapText(ctx, title, 56, 636, 488, 32, 2);
  if (detail) {
    ctx.fillStyle = "#e6c48a";
    ctx.font = "400 16px Outfit, sans-serif";
    wrapText(ctx, detail, 56, 700, 488, 20, 2);
  }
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
    img.src = cardUrl(frame.art);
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

let saveNote = "";
let restoreFocus: HTMLElement | null = null;

function exportSave(): void {
  const payload = JSON.stringify({ schemaVersion: 12, meta }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "shared-sorrow-save.json";
  link.click();
  URL.revokeObjectURL(link.href);
  saveNote = "Save exported.";
  if (screen === "menu") draw();
}

function importSave(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      try {
        const parsed = JSON.parse(text) as { meta?: Partial<Meta> } & Partial<Meta>;
        const source = parsed.meta ?? parsed;
        if (!source || typeof source !== "object" || !("endings" in source || "saves" in source || "deaths" in source)) {
          throw new Error("bad save");
        }
        meta = migrateMeta(source);
        setChannels(meta.voices, meta.sfx);
        setRain(meta.rain);
        saveNote = "Save imported.";
        screen = "menu";
        persist();
        draw();
      } catch {
        saveNote = "Import failed. That file is not a Shared Sorrow save.";
        screen = "menu";
        draw();
      }
    });
  });
  input.click();
}

function dialogRoot(): HTMLElement | null {
  const node = document.querySelector<HTMLElement>('[aria-modal="true"]');
  return node;
}

function focusDialog(): void {
  const dialog = dialogRoot();
  if (!dialog) {
    restoreFocus?.focus();
    restoreFocus = null;
    return;
  }
  if (!restoreFocus && document.activeElement instanceof HTMLElement) restoreFocus = document.activeElement;
  const first = dialog.querySelector<HTMLElement>("button, [href], input, [tabindex]:not([tabindex='-1'])");
  (first ?? dialog).focus();
}

function trapTab(event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const dialog = dialogRoot();
  if (!dialog) return;
  const items = [...dialog.querySelectorAll<HTMLElement>("button, [href], input, [tabindex]:not([tabindex='-1'])")].filter((node) => !node.hasAttribute("disabled"));
  if (!items.length) return;
  const first = items[0]!;
  const last = items[items.length - 1]!;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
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
  if (hit.dataset.backdrop === "sheet") {
    moreOpen = false;
    draw();
    return;
  }
  if (hit.dataset.backdrop === "notebook") {
    notebookOpen = false;
    draw();
    return;
  }
  if (hit.dataset.backdrop) {
    screen = overlayReturn === "game" && run ? "game" : "menu";
    overlayReturn = "menu";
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
    screen = overlayReturn === "game" && run ? "game" : "menu";
    overlayReturn = "menu";
    draw();
    return;
  }
  if (act === "notebook") {
    notebookOpen = !notebookOpen;
    moreOpen = false;
    draw();
    return;
  }
  if (act === "dismiss-danger") {
    dangerTipOpen = false;
    meta.dangerTipSeen = true;
    persist();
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
  if (act === "voices" || act === "sfx") {
    if (act === "voices") meta.voices = !meta.voices;
    else meta.sfx = !meta.sfx;
    setChannels(meta.voices, meta.sfx);
    persist();
    draw();
    return;
  }
  if (act === "export-save") {
    exportSave();
    return;
  }
  if (act === "import-save") {
    importSave();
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
  if (act === "deaths" || act === "achievements" || act === "endings" || act === "help" || act === "credits" || act === "routes" || act === "dossier") {
    moreOpen = false;
    notebookOpen = false;
    overlayReturn = screen === "game" && run ? "game" : "menu";
    if (act === "routes" && run) routeTab = run.modeId;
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
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
    if (crossed && !armed) buzz(12);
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
  buzz(12);
  const card = document.querySelector("[data-swipe-card]");
  if (card instanceof HTMLElement) card.classList.add(dir === "left" ? "fly-left" : "fly-right");
  window.setTimeout(() => {
    flying = false;
    afterSwipe(dir);
  }, 160);
}

function unlockAudio(): void {
  ensureAudio(meta.volume);
}
for (const eventName of ["pointerdown", "pointerup", "touchend", "click"] as const) {
  app.addEventListener(eventName, unlockAudio);
}

app.addEventListener("pointerdown", (event) => {
  if ((event.target as HTMLElement).closest(".sub-pill")) return;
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
  const fullscreen = Boolean(document.fullscreenElement) || window.matchMedia("(display-mode: fullscreen)").matches;
  document.documentElement.dataset.display = fullscreen ? "fullscreen" : "browser";
}
window.visualViewport?.addEventListener("resize", syncViewport);
window.addEventListener("resize", syncViewport);
document.addEventListener("fullscreenchange", () => {
  syncViewport();
  draw();
});
syncViewport();

window.addEventListener("keydown", (event) => {
  trapTab(event);
  ensureAudio(meta.volume);
  if ((event.key === "f" || event.key === "F") && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    toggleFullscreen();
  }
  if (event.key === "Escape") {
    if (moreOpen || notebookOpen) {
      moreOpen = false;
      notebookOpen = false;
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

setChannels(meta.voices !== false, meta.sfx !== false);
preloadCards();
function showUpdateToast(): void {
  if (document.querySelector(".update-toast")) return;
  const toast = document.createElement("button");
  toast.type = "button";
  toast.className = "toast update-toast";
  toast.textContent = "Update ready — tap to reload";
  toast.addEventListener("click", () => window.location.reload());
  document.body.append(toast);
}

async function checkRemoteVersion(): Promise<void> {
  try {
    const response = await fetch(`./version.json?ts=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) return;
    const remote = await response.json() as { cacheVersion?: string };
    if (remote.cacheVersion && remote.cacheVersion !== CACHE_VERSION) showUpdateToast();
  } catch {
    /* offline or blocked */
  }
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    try {
      if (sessionStorage.getItem("shared-sorrow-sw-reload") === CACHE_VERSION) return;
      sessionStorage.setItem("shared-sorrow-sw-reload", CACHE_VERSION);
    } catch { /* private mode */ }
    reloading = true;
    window.location.reload();
  });
  const mediaUrls = async () => {
    const manifest = await fetch(audioUrl("manifest.json")).then((res) => res.json()) as { voices: Record<string, string[]>; sfx: Record<string, string> };
    const clips = [...new Set([...Object.values(manifest.voices).flat(), ...Object.values(manifest.sfx)])];
    return [...CARD_ARTS.map((name) => cardUrl(name)), ...clips.map((file) => audioUrl(file))];
  };
  const markOfflineReady = async () => {
    const cache = await caches.open(CACHE_VERSION);
    const urls = await mediaUrls();
    const hits = await Promise.all(urls.map((url) => cache.match(url)));
    const ready = hits.every(Boolean) && hits.length === urls.length && urls.length > 0;
    if (ready === offlineReady) return ready;
    offlineReady = ready;
    if (screen === "menu") draw();
    return ready;
  };
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type !== "OFFLINE_READY") return;
    const ready = event.data.total > 0 && event.data.cached === event.data.total;
    if (ready === offlineReady) return;
    offlineReady = ready;
    if (screen === "menu") draw();
  });
  void navigator.serviceWorker.register(`./sw.js?v=${CACHE_VERSION}`, { updateViaCache: "none" }).then((registration) => {
    const refresh = () => { void registration.update(); void checkRemoteVersion(); };
    refresh();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refresh();
    });
    return navigator.serviceWorker.ready;
  }).then(async () => {
    navigator.serviceWorker.controller?.postMessage({ type: "CHECK_OFFLINE" });
    if (await markOfflineReady()) return;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      if (await markOfflineReady()) return;
    }
  }).catch(() => {});
}
draw();
