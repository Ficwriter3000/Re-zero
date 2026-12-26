import { ASSET_VERSION } from "../version";
import { CARD_ARTS } from "./cards";

export { ASSET_VERSION, CARD_ARTS };

export function cardUrl(name: string): string {
  return `${import.meta.env.BASE_URL}cards/${name}.jpg?v=${ASSET_VERSION}`;
}

export function audioUrl(file: string): string {
  return `${import.meta.env.BASE_URL}audio/${file}?v=${ASSET_VERSION}`;
}

export function canonLoop(_modeId: string, loop: number, loopBase = 1): number {
  return loopBase + Math.max(0, loop - 1);
}
