/** A, B, C... label for an answer tile: the letter is the non-colour cue of the tile. */
export function choiceLetter(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}
