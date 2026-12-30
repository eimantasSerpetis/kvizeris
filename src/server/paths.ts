import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Both src/server/paths.ts and dist/server/paths.js sit two levels below the project root.
export function projectRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}
