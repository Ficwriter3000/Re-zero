import { CARD_ARTS, cardUrl } from "./assets";

const ARTS = CARD_ARTS;

const held = new Map<string, HTMLImageElement>();

export function preloadCards(): void {
  for (const name of ARTS) {
    if (held.has(name)) continue;
    const img = new Image();
    img.decoding = "sync";
    img.src = cardUrl(name);
    held.set(name, img);
    void img.decode?.().catch(() => {});
  }
}
