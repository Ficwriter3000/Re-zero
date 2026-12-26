export const ASSET_VERSION = "5";

export const CARD_ARTS = [
  "al", "anastasia", "beast", "beatrice", "beatrice_alt", "canal", "capella", "capella_alt",
  "chains", "chapel", "citizen", "crusch", "cultist", "dragon_blood", "emilia", "emilia_alt",
  "felt", "flooded_square", "garfiel", "gluttony", "gospel", "guard", "julius", "otto",
  "priscilla", "regulus", "regulus_alt", "reinhard", "satella", "shadow", "sirius", "subaru",
  "tower", "wilhelm",
] as const;

export function cardUrl(name: string): string {
  return `${import.meta.env.BASE_URL}cards/${name}.jpg?v=${ASSET_VERSION}`;
}

export function audioUrl(file: string): string {
  return `${import.meta.env.BASE_URL}audio/${file}?v=${ASSET_VERSION}`;
}

export const LOOP_BASE: Record<string, number> = {
  "six-days": 1,
  "dark-strategist": 42,
  "archbishop-pride": 108,
  "zeroeth-loop": 0,
};

export function canonLoop(modeId: string, loop: number): number {
  return (LOOP_BASE[modeId] ?? 1) + Math.max(0, loop - 1);
}
