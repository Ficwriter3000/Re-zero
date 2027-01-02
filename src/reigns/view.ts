import {
  ACHIEVEMENTS,
  DEATHS,
  DOSSIER,
  MAIN_MODES,
  METERS,
  MODE_IDS,
  MODES,
  activeBadges,
  canUseProvidence,
  canUseShamak,
  choiceReveal,
  currentCard,
  deathOf,
  endingOf,
  endingText,
  endingsOf,
  resolveChoice,
  castStatus,
  flagNote,
  previewDelta,
  routeHint,
  routeProgress,
  whatLedHere,
  type Choice,
  type Meta,
  type Run,
} from "./engine";
import { canonLoop, cardUrl } from "./assets";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function art(name: string): string {
  return cardUrl(name);
}

function button(act: string, label: string, extra?: Record<string, string>): HTMLButtonElement {
  const node = el("button", "", label);
  node.dataset.act = act;
  if (extra) for (const [key, value] of Object.entries(extra)) node.dataset[key] = value;
  return node;
}

function soundButton(meta: Meta, iconOnly = false): HTMLButtonElement {
  const muted = meta.volume <= 0.001;
  const node = button("mute", iconOnly ? (muted ? "🔇" : "🔊") : (muted ? "🔇 Muted" : "🔊 Sound"));
  if (iconOnly) node.classList.add("icon");
  node.classList.toggle("on", !muted);
  node.setAttribute("aria-pressed", muted ? "false" : "true");
  node.setAttribute("aria-label", muted ? "Muted" : "Sound on");
  return node;
}

function tone(meter: string, value: number, delta: number): string {
  if (!delta) return "calm";
  if (meter === "miasma") return delta > 0 ? "harm" : "good";
  const next = Math.max(0, Math.min(100, value + delta));
  const before = Math.min(value, 100 - value);
  const after = Math.min(next, 100 - next);
  return after < before ? "harm" : "good";
}

function dots(delta: number): { text: string; big: boolean } {
  const count = Math.min(3, Math.ceil(Math.abs(delta) / 5));
  return { text: count ? "●".repeat(count) : "", big: Math.abs(delta) >= 10 };
}

const METER_ICON: Record<string, string> = { trust: "♥", city: "⌂", miasma: "☠", control: "◆" };

function meterRow(run: Run, left: Choice, right: Choice): HTMLElement {
  const row = el("div", "meters");
  for (const meter of METERS) {
    const node = el("div", "meter");
    node.dataset.meter = meter.id;
    const value = run.meters[meter.id];
    const critical = value <= 20 || value >= 80;
    node.classList.toggle("critical", critical);
    node.setAttribute("role", "progressbar");
    node.setAttribute("aria-valuemin", "0");
    node.setAttribute("aria-valuemax", "100");
    node.setAttribute("aria-valuenow", String(value));
    node.setAttribute("aria-label", `${meter.label} ${value}`);
    const label = el("span", "meter-label");
    label.append(el("span", "meter-icon", METER_ICON[meter.id] ?? "•"), document.createTextNode(meter.label));
    node.append(label);
    const bar = el("span", "bar");
    const fill = el("span", "fill");
    fill.style.width = `${value}%`;
    bar.append(fill);
    node.append(bar, el("b", "", String(value)));
    const rightDelta = previewDelta(run, meter.id, right.effects[meter.id] ?? 0);
    const leftDelta = previewDelta(run, meter.id, left.effects[meter.id] ?? 0);
    const upDots = dots(rightDelta);
    const downDots = dots(leftDelta);
    const up = el("i", `dots ${tone(meter.id, value, rightDelta)}${upDots.big ? " big" : ""}`, upDots.text);
    const down = el("i", `dots ${tone(meter.id, value, leftDelta)}${downDots.big ? " big" : ""}`, downDots.text);
    up.dataset.dot = "right";
    down.dataset.dot = "left";
    node.append(down, up);
    row.append(node);
  }
  return row;
}

function picture(name: string, alt: string): HTMLElement {
  const wrap = el("div", "card");
  const img = document.createElement("img");
  img.src = art(name);
  img.alt = alt;
  img.draggable = false;
  img.loading = "eager";
  img.decoding = "sync";
  wrap.append(img);
  return wrap;
}

function choiceButton(dir: "left" | "right", choice: Choice, seen: boolean, reveal = ""): HTMLButtonElement {
  const node = button("swipe", seen ? `✓ ${choice.label}` : choice.label, { dir });
  node.className = `choice ${dir}${choice.isLoopMemory ? " lore" : ""}${seen ? " seen" : ""}`;
  if (reveal) node.append(el("small", "choice-reveal", reveal));
  return node;
}

const EXPAND = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`;
const COMPRESS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>`;

export function fullscreenButton(): HTMLButtonElement | null {
  if (!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen !== "function") return null;
  const on = Boolean(document.fullscreenElement);
  const node = button("fullscreen", on ? "🡼" : "⛶");
  node.className = "icon";
  node.setAttribute("aria-label", on ? "Exit fullscreen" : "Fullscreen");
  node.innerHTML = on ? COMPRESS : EXPAND;
  return node;
}

function toggleRow(act: string, label: string, on: boolean): HTMLButtonElement {
  const node = button(act, label);
  node.setAttribute("role", "menuitem");
  node.append(el("span", `pill ${on ? "on" : ""}`, on ? "On" : "Off"));
  return node;
}

function moreMenu(meta: Meta, open: boolean): HTMLElement {
  const wrap = el("div", "more-wrap");
  const more = button("more", "⋯");
  more.className = "icon";
  more.setAttribute("aria-label", "More");
  more.setAttribute("aria-expanded", open ? "true" : "false");
  more.classList.toggle("on", open);
  wrap.append(more);
  if (!open) return wrap;
  const sheet = el("div", "sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", "More");
  sheet.dataset.backdrop = "sheet";
  const panel = el("div", "sheet-panel");
  panel.setAttribute("role", "menu");
  const close = button("more", "Close");
  panel.append(
    button("routes", "Routes"),
    toggleRow("cc", "Subtitles (CC)", meta.cc),
    toggleRow("voices", "Voices", meta.voices),
    toggleRow("sfx", "Sound Effects", meta.sfx),
    toggleRow("rain", "Rain", meta.rain),
    button("dossier", "Dossier"),
    button("achievements", "Achievements"),
    button("export-save", "Export Save"),
    button("import-save", "Import Save"),
    button("credits", "Credits"),
    close,
  );
  sheet.append(panel);
  wrap.append(sheet);
  return wrap;
}

function toast(text: string): HTMLElement | null {
  if (!text) return null;
  return el("div", text.length > 42 ? "toast react" : "toast", text);
}

function recapBlock(run: Run): HTMLElement {
  const box = el("details", "recap");
  box.append(el("summary", "", "What led here"));
  const list = el("ol", "recap-list");
  const lines = whatLedHere(run);
  if (!lines.length) list.append(el("li", "", "This loop turned before a clear choice was kept."));
  for (const line of lines) list.append(el("li", "", line));
  box.append(list);
  const cast = castStatus(run);
  if (cast.length) box.append(el("p", "cast", cast.join(" ")));
  return box;
}

function notebookSheet(run: Run, meta: Meta): HTMLElement {
  const sheet = el("div", "sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", "Notebook");
  sheet.dataset.backdrop = "notebook";
  const panel = el("div", "sheet-panel");
  panel.append(el("h2", "sheet-title", "Notebook"));
  const badges = activeBadges(run, meta);
  if (!badges.length) panel.append(el("p", "", "No statuses are marked on this loop."));
  for (const badge of badges) {
    const row = el("article", "note");
    row.append(el("strong", `badge ${badge.tone}`, badge.label), el("p", "", flagNote(badge.id)));
    panel.append(row);
  }
  panel.append(button("notebook", "Close"));
  sheet.append(panel);
  return sheet;
}

export function gameView(run: Run, meta: Meta, moreOpen = false, notebookOpen = false, dangerTip = false): HTMLElement {
  const stage = el("div", "table");
  stage.dataset.mood = moodFor(run);
  const top = el("header", "top");
  const menu = button("menu", "Menu");
  menu.classList.add("menu-btn");
  const actions = el("div", "top-actions");
  actions.append(soundButton(meta, true));
  const fs = fullscreenButton();
  if (fs) actions.append(fs);
  actions.append(moreMenu(meta, moreOpen));
  const toll = Math.max(0, (meta.loops[run.modeId] ?? run.loop) - 1);
  top.append(menu, el("span", "loop", `Loop ${canonLoop(run.modeId, run.loop, MODES[run.modeId]?.loopBase ?? 1)} · Toll ${toll}`), actions);
  stage.append(top);
  const note = toast(run.toast);
  if (note && run.phase !== "ending") {
    if (note.classList.contains("react") || run.phase === "death") note.classList.add("inline");
    stage.append(note);
  }
  if (run.toast.length > 42) stage.classList.add("ability-hit");

  if (run.phase === "death") {
    stage.classList.add("death");
    const death = deathOf(run);
    const lines = [death ? `${death.title}. ${death.epitaph}` : "The hour takes you."];
    if (run.freshDeath) lines.push("A new death is kept in the collection.");
    if (death?.hint) lines.push(death.hint);
    else if (run.freshMemory) lines.push(`What you learned: ${memoryHint(run.freshMemory)}`);
    stage.append(el("p", "prompt", lines.join(" ")));
    const deathCard = picture(death?.art ?? "shadow", death?.title ?? "Return");
    deathCard.classList.add("portrait");
    stage.append(deathCard);
    stage.append(recapBlock(run));
    const controls = el("div", "choices single");
    controls.append(button("return", "Return by Death"), button("save-card", "Save Card"));
    stage.append(controls);
    return stage;
  }

  if (run.phase === "ending") {
    stage.classList.add("epilogue");
    const ending = endingOf(run);
    const mode = MODES[run.modeId];
    stage.append(el("p", "where", mode?.title ?? "Priestella"));
    stage.append(el("h2", "ending-title", ending?.title ?? "The hour closes"));
    const endingCard = picture(ending?.art ?? "shadow", ending?.title ?? "Ending");
    endingCard.classList.add("portrait");
    stage.append(endingCard);
    stage.append(recapBlock(run));
    const copy = el("div", "epilogue-copy");
    const paragraphs = endingText(run).split(/\n\n+/).filter(Boolean);
    for (const paragraph of paragraphs) copy.append(el("p", "", paragraph));
    stage.append(copy);
    if (run.toast) stage.append(el("p", "unlocks", `Unlocked: ${run.toast}`));
    const controls = el("div", "choices single");
    controls.append(button("routes", "Route Map"), button("save-card", "Save Card"), button("close-ending", "Close the book"));
    stage.append(controls);
    return stage;
  }

  const card = currentCard(run);
  const memories = meta.memories[run.modeId] ?? [];
  const left = resolveChoice(card, "left", memories);
  const right = resolveChoice(card, "right", memories);
  stage.append(meterRow(run, left, right));
  if (dangerTip) {
    const tip = el("div", "danger-tip");
    tip.append(el("p", "", "A meter in the red zone can break the loop. Ease it back before it hits 0 or 100."));
    tip.append(button("dismiss-danger", "Got it"));
    stage.append(tip);
  }
  const badges = activeBadges(run, meta);
  if (badges.length) {
    const row = el("div", "badges");
    for (const badge of badges) {
      const pill = button("notebook", badge.label);
      pill.className = `badge ${badge.tone}`;
      pill.title = badge.desc;
      pill.setAttribute("aria-label", `${badge.label}. Open notebook`);
      row.append(pill);
    }
    stage.append(row);
  }
  const where = el("p", "where", `Day ${card.day}  ·  ${card.location}`);
  if (card.isHub) where.append(el("span", "hub", "Crossroads"));
  stage.append(where);
  if (card.echo) stage.append(el("p", "echo", card.echo));
  const prompt = el("p", "prompt", card.prompt);
  prompt.setAttribute("aria-live", "polite");
  stage.append(prompt);
  if (card.boss) {
    const boss = el("div", "boss");
    boss.append(el("strong", "", card.boss.name));
    boss.append(el("span", "", `Phase ${card.boss.phase}/${card.boss.totalPhases} · ${card.boss.threat}`));
    const meter = el("div", "boss-meter");
    for (let i = 1; i <= card.boss.totalPhases; i++) meter.append(el("i", i <= card.boss.phase ? "lit" : ""));
    boss.append(meter);
    stage.append(boss);
  }
  const showProvidence = canUseProvidence(run, meta);
  const showShamak = canUseShamak(run, meta);
  if (showProvidence || showShamak) {
    const abilities = el("div", "abilities");
    if (showProvidence) abilities.append(button("providence", "Invisible Providence"));
    if (showShamak) abilities.append(button("shamak", "Beatrice's Shamak"));
    stage.append(abilities);
  }
  if (run.shamakArmed) stage.classList.add("warded");
  const deck = el("div", "deck card-stage");
  const back = el("div", "stack");
  back.innerHTML = `<svg viewBox="0 0 120 160" aria-hidden="true"><rect x="8" y="8" width="104" height="144" rx="10" fill="none" stroke="rgba(212,175,55,0.55)" stroke-width="1.2"/><rect x="14" y="14" width="92" height="132" rx="8" fill="none" stroke="rgba(212,175,55,0.28)" stroke-width="0.8"/><polygon points="60,46 78,80 60,114 42,80" fill="none" stroke="#c9a227" stroke-width="1.4"/><polygon points="60,58 70,80 60,102 50,80" fill="rgba(140,28,48,0.85)"/><circle cx="60" cy="80" r="3.2" fill="#e6c48a"/></svg>`;
  deck.append(back);
  const tilt = picture(card.art, card.speaker);
  tilt.classList.add("deal");
  tilt.dataset.swipeCard = card.id;
  const preview = (side: "left" | "right", choice: Choice) => {
    const node = el("div", `preview stamp ${side}${choice.isLoopMemory ? " lore" : ""}`, choice.label);
    tilt.append(node);
  };
  preview("left", left);
  preview("right", right);
  deck.append(tilt);
  deck.append(el("div", "subs"));
  stage.append(deck);
  const controls = el("div", "choices");
  const seen = meta.seenChoices ?? [];
  const reveal = Boolean(run.providenceReveal);
  if (reveal) stage.classList.add("revealed");
  controls.append(
    choiceButton("left", left, seen.includes(`${run.modeId}:${card.id}:left`), reveal ? choiceReveal(run, left) : ""),
    choiceButton("right", right, seen.includes(`${run.modeId}:${card.id}:right`), reveal ? choiceReveal(run, right) : ""),
  );
  stage.append(controls);
  if (notebookOpen) stage.append(notebookSheet(run, meta));
  return stage;
}

const ENDING_TOTAL = () => MODE_IDS.reduce((sum, id) => sum + endingsOf(id).length, 0);

function moodFor(run: Run): string {
  const artName = run.phase === "play" ? currentCard(run).art : "";
  if (artName === "emilia" || artName === "emilia_alt") return "ice";
  if (run.meters.miasma >= 65 || artName === "shadow" || artName === "dragon_blood" || artName === "capella_alt") return "miasma";
  if (artName === "chapel" || artName === "tower") return "ember";
  if (artName === "reinhard" || artName === "priscilla" || artName === "crusch" || artName === "anastasia") return "gold";
  if (artName === "satella" || artName === "beatrice_alt") return "miasma";
  if (artName === "felt") return "ember";
  if (artName === "flooded_square") return "ice";
  return "night";
}

const MODE_ART: Record<string, string> = {
  "six-days": "subaru",
  "dark-strategist": "anastasia",
  "archbishop-pride": "capella",
  "zeroeth-loop": "satella",
};

export function menuView(meta: Meta, offlineReady = false, confirmNew = ""): HTMLElement {
  const screen = el("div", "title menu");
  const embers = document.createElement("canvas");
  embers.className = "embers";
  screen.append(embers);
  const head = el("header", "menu-head");
  head.append(el("p", "kicker", "Priestella"));
  const fs = fullscreenButton();
  if (fs) head.append(fs);
  screen.append(head);
  screen.append(el("h1", "", "Shared Sorrow"));
  screen.append(el("p", "lede", "Four campaigns. One city. The bell remembers."));
  const summary = el("div", "summary");
  summary.append(
    el("span", "", `Endings ${meta.endings.length}/${ENDING_TOTAL()}`),
    el("span", "", `Deaths ${meta.deaths.length}/${Object.keys(DEATHS).length}`),
    el("span", "", `Achievements ${meta.achievements.length}/${ACHIEVEMENTS.length}`),
  );
  screen.append(summary);
  const modes = el("div", "modes");
  const cleared = MAIN_MODES.filter((id) => endingsOf(id).some((ending) => meta.endings.includes(ending.id))).length;
  const zeroOpen = meta.zeroethUnlocked || cleared >= MAIN_MODES.length;
  for (const id of MODE_IDS) {
    const mode = MODES[id]!;
    const card = el("article", `mode ${id}`);
    const portrait = document.createElement("img");
    portrait.className = "mode-thumb";
    portrait.src = art(MODE_ART[id] ?? "subaru");
    portrait.alt = "";
    card.append(portrait);
    card.append(el("p", "kicker", mode.subtitle));
    card.append(el("h2", "", mode.title));
    card.append(el("p", "", mode.blurb));
    const found = endingsOf(id).filter((ending) => meta.endings.includes(ending.id)).length;
    const loops = meta.loops[id] ?? 0;
    card.append(el("p", "stats", `Endings ${found}/${endingsOf(id).length}  ·  Loops ${loops}  ·  Toll ${Math.max(0, loops - 1)}`));
    const actions = el("div", "mode-actions");
    if (mode.secret && !zeroOpen) {
      card.append(el("p", "stats", `${cleared}/${MAIN_MODES.length} campaigns cleared`));
      const skip = button("unlock-zero", "Skip Unlock");
      skip.classList.add("skip-unlock");
      actions.append(skip);
    } else {
      if (meta.saves[id]) actions.append(button("continue", "Continue", { mode: id }));
      if (confirmNew === id) {
        actions.append(button("new", "Confirm new loop", { mode: id }), button("cancel-new", "Keep run"));
      } else actions.append(button("new", meta.saves[id] ? "New Loop" : "Begin", { mode: id }));
    }
    card.append(actions);
    if (mode.secret && !zeroOpen) card.append(el("p", "skip-note", "Optional shortcut — normally unlocked after completing the 3 main routes"));
    modes.append(card);
  }
  screen.append(modes);
  const links = el("div", "menu-bar");
  links.append(
    button("deaths", "Deaths"),
    button("endings", "Endings"),
    button("achievements", "Achievements"),
    button("routes", "Route Map"),
    button("dossier", "Dossier"),
    soundButton(meta),
    button("help", "Help"),
    button("credits", "Credits"),
    button("export-save", "Export Save"),
    button("import-save", "Import Save"),
  );
  screen.append(links);
  if (offlineReady) screen.append(el("p", "offline", "Offline Ready ✓"));
  return screen;
}

function modal(title: string, body: HTMLElement): HTMLElement {
  const overlay = el("div", "modal");
  overlay.dataset.backdrop = "1";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", title);
  overlay.tabIndex = -1;
  const head = el("header", "modal-head");
  const close = button("back", "✕");
  close.setAttribute("aria-label", "Close");
  head.append(el("h2", "", title), close);
  const scroll = el("div", "modal-body");
  scroll.append(body);
  const foot = el("footer", "modal-foot");
  foot.append(button("back", "Back to Menu"));
  overlay.append(head, scroll, foot);
  return overlay;
}

export function creditsView(): HTMLElement {
  const body = el("div", "help-copy");
  body.append(
    el("p", "", "VOICEVOX: Japanese voice lines were generated with VOICEVOX. Follow the VOICEVOX terms for each speaker credit when redistributing those clips."),
    el("p", "", "Shared Sorrow is an unofficial adult fan project. It is not affiliated with, endorsed by, or sponsored by the creators of Re:Zero − Starting Life in Another World."),
    el("p", "", "Card art, story, and interface are original to this fan project. Character names and the world of Lugunica belong to their respective rights holders."),
    el("p", "", "The Return-by-Death loop sting is an original synthesized effect made for this project: a stopped heartbeat, a reversed chime, and a rewinding tick. It is not taken from the anime soundtrack."),
  );
  return modal("Credits", body);
}

export function helpView(): HTMLElement {
  const body = el("div", "help-copy");
  body.append(
    el("p", "", "Swipe the card, or tap Left and Right. A and D also choose."),
    el("p", "", "Meters break at 0 or 100. A death returns you to the start of the loop, and some deaths leave a memory."),
    el("p", "", "Invisible Providence and Beatrice's Shamak appear only when a card turns dangerous. Each can be spent once a loop, and each takes a price."),
    el("p", "", "Tap a status badge to open the Notebook. The More menu holds Routes, subtitles, and rain. F toggles fullscreen. Escape returns to the menu."),
  );
  return modal("Help", body);
}

export function warnView(): HTMLElement {
  const screen = el("div", "title");
  screen.append(el("p", "lede", "An unofficial adult fan story. Themes include violence, captivity, mind control, and body horror."));
  screen.append(button("ack", "I understand"));
  return screen;
}

export function deathsView(meta: Meta): HTMLElement {
  const grid = el("div", "grid");
  for (const death of Object.values(DEATHS)) {
    const known = meta.deaths.includes(death.id);
    const cell = el("article", known ? "cell" : "cell locked");
    if (known) {
      const img = document.createElement("img");
      img.src = art(death.art);
      img.alt = death.title;
      cell.append(img, el("h3", "", death.title), el("p", "", death.epitaph));
    } else {
      cell.append(el("div", "silhouette"), el("h3", "", "Unknown"), el("p", "", "A death you have not earned."));
    }
    grid.append(cell);
  }
  return modal(`Death Collection  ${meta.deaths.length} / ${Object.keys(DEATHS).length}`, grid);
}

export function achievementsView(meta: Meta): HTMLElement {
  const list = el("div", "ach-list");
  for (const ach of ACHIEVEMENTS) {
    const known = meta.achievements.includes(ach.id);
    const row = el("article", known ? "ach" : "ach locked");
    const img = document.createElement("img");
    img.src = art(ach.icon);
    img.alt = "";
    row.append(img, el("div", "ach-copy"));
    row.querySelector(".ach-copy")!.append(el("h3", "", known ? ach.title : "Locked"), el("p", "", known ? ach.desc : "Still ahead of this loop."));
    list.append(row);
  }
  return modal(`Achievements  ${meta.achievements.length} / ${ACHIEVEMENTS.length}`, list);
}

export function endingsView(meta: Meta): HTMLElement {
  const body = el("div", "");
  for (const id of MODE_IDS) {
    const mode = MODES[id]!;
    body.append(el("h3", "group", mode.title));
    const grid = el("div", "grid endings");
    for (const ending of endingsOf(id)) {
      const known = meta.endings.includes(ending.id);
      const cell = el("article", known ? "cell" : "cell locked");
      if (known) {
        const img = document.createElement("img");
        img.src = art(ending.art);
        img.alt = ending.title;
        cell.append(img, el("h3", "", ending.title), el("p", "", ending.text));
      } else {
        cell.append(el("div", "silhouette"), el("h3", "", "A closed hour"));
      }
      grid.append(cell);
    }
    body.append(grid);
  }
  return modal(`Endings  ${meta.endings.length} / ${ENDING_TOTAL()}`, body);
}

export function routesView(meta: Meta, tab: string, run: Run | null = null): HTMLElement {
  const modeId = MODES[tab] ? tab : MODE_IDS[0]!;
  const mode = MODES[modeId]!;
  const body = el("div", "route-map");
  const tabs = el("div", "route-tabs");
  for (const id of MODE_IDS) {
    const tabButton = button("route-tab", MODES[id]!.title, { mode: id });
    if (id === modeId) tabButton.classList.add("on");
    tabs.append(tabButton);
  }
  body.append(tabs);
  const tree = el("div", "route-tree");
  const hub = el("div", "route-node hub-node");
  hub.append(el("strong", "", "Prologue / Hub"), el("span", "", mode.title));
  if (run && run.modeId === modeId && run.phase === "play") {
    const progress = routeProgress(run);
    if (progress) hub.append(el("span", "route-progress", `${progress.title}: scene ${progress.seen} of ${progress.total}`));
    else hub.append(el("span", "route-progress", "Still on the prologue or hub."));
  }
  tree.append(hub);
  const known = meta.routes[modeId] ?? [];
  for (const route of mode.routes ?? []) {
    const found = known.includes(route.id);
    const node = el("article", found ? "route-node" : "route-node locked");
    node.append(el("span", `tone ${route.tone}`, route.tone));
    if (found) {
      node.append(el("h3", "", route.title), el("p", "", route.summary));
      const chips = el("div", "chips");
      for (const endingId of route.endingIds) {
        const ending = mode.endings[endingId];
        const open = meta.endings.includes(endingId);
        chips.append(el("span", open ? "chip got" : "chip", `${open ? "✓" : "?"} ${ending?.title ?? endingId}`));
      }
      node.append(chips);
    } else {
      node.append(el("h3", "", "??? — Undiscovered Path"), el("p", "route-hint", routeHint(route.id)));
    }
    tree.append(node);
  }
  body.append(tree);
  return modal("Route Map", body);
}

function memoryHint(flag: string): string {
  for (const entry of DOSSIER) {
    const secret = entry.secrets.find((item) => item.unlockFlag === flag);
    if (secret) return secret.text;
  }
  return "A later loop can spend this memory.";
}

function secretOpen(meta: Meta, flag: string): boolean {
  if (meta.deaths.includes(flag) || meta.endings.includes(flag) || meta.seenFlags.includes(flag) || meta.achievements.includes(flag)) return true;
  return Object.values(meta.memories).some((list) => list.includes(flag));
}

export function dossierView(meta: Meta): HTMLElement {
  const body = el("div", "dossier");
  let open = 0;
  const total = DOSSIER.reduce((sum, entry) => sum + entry.secrets.length, 0);
  for (const entry of DOSSIER) {
    const card = el("article", "dossier-card");
    const img = document.createElement("img");
    img.src = art(entry.art);
    img.alt = entry.name;
    card.append(img, el("h3", "", entry.name), el("p", "kicker", entry.title), el("p", "", entry.bio));
    for (const secret of entry.secrets) {
      const known = secretOpen(meta, secret.unlockFlag);
      if (known) open += 1;
      const row = el("p", known ? "secret" : "secret locked", known ? `${secret.label}: ${secret.text}` : `${secret.label}: sealed`);
      card.append(row);
    }
    body.append(card);
  }
  const memories = el("div", "memory-list");
  memories.append(el("h3", "group", "Loop Memories"));
  const seen = new Set(Object.values(meta.memories).flat());
  const notes = new Map<string, string>();
  for (const entry of DOSSIER) for (const secret of entry.secrets) if (secret.unlockFlag.startsWith("mem_")) notes.set(secret.unlockFlag, secret.text);
  if (!seen.size) memories.append(el("p", "", "No loop memories yet."));
  for (const flag of seen) memories.append(el("p", "secret", `${flag}: ${notes.get(flag) ?? "A lesson the next loop can use."}`));
  body.append(memories);
  return modal(`Dossier  ${open} / ${total} Secrets`, body);
}
