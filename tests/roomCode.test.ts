import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
} from '../src/server/roomCode.js';

describe('generateRoomCode', () => {
  it('draws 1000 codes of length 4 using only the unambiguous alphabet', () => {
    // The literal alphabet from S02 has 32 characters (24 letters + 8 digits).
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
    for (let draw = 0; draw < 1000; draw += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      for (const character of code) {
        expect(ROOM_CODE_ALPHABET).toContain(character);
      }
    }
  });

  it('has at most one repeat in 200 draws', () => {
    // With 32^4 = 1,048,576 codes, a single collision in 200 draws has a ~1.9% chance,
    // so requiring zero repeats would be flaky. Allowing one repeat keeps the sample
    // meaningful while pushing the failure chance to roughly 1 in 5000.
    const codes = new Set<string>();
    for (let draw = 0; draw < 200; draw += 1) {
      codes.add(generateRoomCode());
    }
    expect(codes.size).toBeGreaterThanOrEqual(199);
  });
});
