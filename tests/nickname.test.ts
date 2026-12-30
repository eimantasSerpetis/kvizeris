import { describe, expect, it } from 'vitest';
import { nicknameKey, normalizeNickname } from '../src/server/nickname.js';

describe('normalizeNickname', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeNickname('  Jonas   Jonaitis  ')).toBe('Jonas Jonaitis');
    expect(normalizeNickname('Jonas')).toBe('Jonas');
  });

  it('accepts a name of exactly 20 characters and rejects 21', () => {
    expect(normalizeNickname('a'.repeat(20))).toBe('a'.repeat(20));
    expect(normalizeNickname('a'.repeat(21))).toBeNull();
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(normalizeNickname('')).toBeNull();
    expect(normalizeNickname('    ')).toBeNull();
  });

  it('rejects control characters instead of stripping them', () => {
    expect(normalizeNickname('Jonas\u0000')).toBeNull();
    expect(normalizeNickname('Jonas\nJonaitis')).toBeNull();
    expect(normalizeNickname('Jonas\u007fas')).toBeNull();
    expect(normalizeNickname('Jonas\u0085as')).toBeNull();
  });

  it('rejects values that are not strings', () => {
    expect(normalizeNickname(42)).toBeNull();
    expect(normalizeNickname(null)).toBeNull();
    expect(normalizeNickname(undefined)).toBeNull();
    expect(normalizeNickname({ name: 'Jonas' })).toBeNull();
  });

  it('compares names case-insensitively', () => {
    expect(nicknameKey('Jonas')).toBe(nicknameKey('jonas'));
    expect(nicknameKey('Jonas')).toBe(nicknameKey('JONAS'));
  });

  it('keeps Lithuanian letters intact', () => {
    expect(normalizeNickname('Ąžuolas')).toBe('Ąžuolas');
  });
});
