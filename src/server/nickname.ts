import { NICKNAME_MAX_LENGTH } from '../shared/protocol.js';

// Control characters are never part of a nickname: reject instead of stripping.
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/;

/**
 * Applies the S03 nickname rule: reject control characters, trim, collapse inner
 * whitespace to single spaces, and require 1-20 characters afterwards.
 * Returns null when the input is not a usable nickname.
 */
export function normalizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (CONTROL_CHARACTERS.test(raw)) return null;

  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (collapsed.length === 0) return null;
  if ([...collapsed].length > NICKNAME_MAX_LENGTH) return null;
  return collapsed;
}

/** Case-insensitive comparison key for uniqueness inside a room. */
export function nicknameKey(nickname: string): string {
  return nickname.toLowerCase();
}
