// Type declarations for scripts/questions.mjs so tests can import it under `npm run typecheck`.

export interface QuestionRecord {
  id: string;
  category: string;
  difficulty: 'easy' | 'medium' | 'hard';
  type: 'multiple_choice' | 'true_false' | 'fibbage' | 'image' | 'audio';
  prompt: string;
  answers: string[];
  choices?: string[];
  media?: { image?: string; alt?: string; audio?: string };
  source?: { text: string; url?: string; license?: string };
  [key: string]: unknown;
}

export interface QuestionPackFile {
  schemaVersion: number;
  pack: string;
  categories: Record<string, string>;
  questions: QuestionRecord[];
}

export interface ValidationResult {
  ok: boolean;
  problems: string[];
}

export interface DroppedQuestion {
  index: number;
  id: string | null;
  reason: string;
}

export interface PromptInput {
  schema: unknown;
  existingIds?: string[];
  existingPrompts?: string[];
  category: string;
  categoryLabel?: string | null;
  count: number;
  type?: string | null;
  difficulty?: string | null;
  pack?: string | null;
}

export interface PromptMessages {
  system: string;
  user: string;
}

export interface FilterOptions {
  existingIds?: string[];
  existingPrompts?: string[];
  categories?: Record<string, string> | null;
}

export interface MergeOptions {
  slug: string;
  category: string;
  label?: string | null;
  questions: QuestionRecord[];
}

export interface GenerateOptions {
  packSlug: string;
  category: string;
  categoryLabel?: string | null;
  count: number;
  type?: string | null;
  difficulty?: string | null;
  packPath?: string | null;
  schema?: unknown;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

export interface GenerateResult {
  kept: number;
  dropped: DroppedQuestion[];
  packPath: string;
}

export const projectRoot: string;
export const questionsDir: string;
export const schemaPath: string;
export const DEFAULT_BASE_URL: string;
export const DEFAULT_MODEL: string;
export const TONE_RULES: string[];
export const USAGE: string;

export function formatFieldPath(instancePath: string): string;
export function questionCrossFieldProblems(
  question: unknown,
  categories?: Record<string, string> | null,
  index?: number | null,
): string[];
export function validateQuestion(
  question: unknown,
  categories?: Record<string, string> | null,
  index?: number | null,
): string[];
export function validatePack(pack: unknown, schema?: unknown): ValidationResult;
export function buildPrompt(input: PromptInput): PromptMessages;
export function parseResponse(text: string): unknown[];
export function filterAndDedupe(
  candidates: unknown[],
  options?: FilterOptions,
): { kept: QuestionRecord[]; dropped: DroppedQuestion[] };
export function deriveLabel(slug: string): string;
export function mergePack(
  existingPack: QuestionPackFile | null,
  options: MergeOptions,
): QuestionPackFile;
export function parseEnvFile(text: string): Record<string, string>;
export function loadEnvFile(filePath?: string): Record<string, string>;
export function resolveLlmConfig(env?: NodeJS.ProcessEnv): {
  apiKey: string;
  baseUrl: string;
  model: string;
};
export function generateAndAppend(options: GenerateOptions): Promise<GenerateResult>;
export function parseArgs(argv: string[]): {
  flags: Record<string, string | true>;
  positionals: string[];
};
