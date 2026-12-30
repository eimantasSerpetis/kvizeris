import { PLAYER_HUES, type PlayerShape } from '../shared/protocol.js';

// Five hues x three shapes = 15 distinct identities, one per player number (R5 section 6).
export const PLAYER_SHAPES: readonly PlayerShape[] = ['circle', 'square', 'triangle'];

export interface PlayerIdentity {
  color: string;
  shape: PlayerShape;
}

export function identityForNumber(number: number): PlayerIdentity {
  const offset = Math.max(0, number - 1);
  return {
    color: PLAYER_HUES[offset % PLAYER_HUES.length],
    shape: PLAYER_SHAPES[Math.floor(offset / PLAYER_HUES.length) % PLAYER_SHAPES.length],
  };
}
