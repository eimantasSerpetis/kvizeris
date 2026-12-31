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

export interface UsageInfo {
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  cost: number | null;
  cost_details?: Record<string, unknown>;
}

export interface LogRecord {
  timestamp: string;
  baseUrl: string | null;
  model: string | null;
  pack: string | null;
  category: string | null;
  requested: { count: number | null; type: string | null; difficulty: string | null };
  durationMs: number;
  messages: { system: string | null; user: string | null };
  replyText: string | null;
  usage: UsageInfo | null;
  kept: number;
  dropped: number;
  drops: Array<{ index: number; reason: string }>;
  packQuestionCount: number | null;
  error: string | null;
}

export interface LogRecordInput {
  timestamp?: string;
  baseUrl: string;
  model: string;
  pack: string;
  category: string;
  requested?: { count?: number | null; type?: string | null; difficulty?: string | null };
  durationMs?: number;
  messages?: { system?: string | null; user?: string | null };
  replyText?: string | null;
  usage?: unknown;
  kept?: number;
  dropped?: Array<{ index: number; id?: string | null; reason: string }> | number;
  drops?: Array<{ index: number; reason: string }>;
  packQuestionCount?: number | null;
  error?: string | null;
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
  logPath?: string | null;
}

export interface GenerateResult {
  kept: number;
  dropped: DroppedQuestion[];
  packPath: string;
  packQuestionCount: number | null;
  usage: UsageInfo | null;
  logRecord: LogRecord | null;
  logPath: string;
}

export interface RunAiOptions {
  fetchImpl?: typeof fetch;
  logPath?: string | null;
  env?: Record<string, string | undefined> | null;
}

export const projectRoot: string;
export const questionsDir: string;
export const schemaPath: string;
export const logsDir: string;
export const defaultLogPath: string;
export const DEFAULT_BASE_URL: string;
export const DEFAULT_MODEL: string;
export const COMMONS_API_URL: string;
export const COMMONS_USER_AGENT: string;
export const COMMONS_THUMB_WIDTH: number;
export const DEFAULT_BUDGET_USD: number;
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
export function writePackAtomic(resolvedPath: string, content: string): void;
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
export function isOpenRouterBaseUrl(baseUrl: string): boolean;
export function buildLogRecord(input: LogRecordInput): LogRecord;
export function formatUsageSummary(usage: UsageInfo | null | undefined): string;
export function appendLog(record: LogRecord, logPath?: string): void;
export function readCumulativeCost(logPath?: string): number;
/**
 * B049: throws before any request when `count` is outside 1..50 or `type`/`difficulty` is
 * not one of the schema enums, the same bounds `runAi` enforces for the CLI.
 */
export function generateAndAppend(options: GenerateOptions): Promise<GenerateResult>;
export function runAi(argv: string[], options?: RunAiOptions): Promise<number>;

export interface CommonsImageEntry {
  title: string;
  image: string;
  descriptionUrl: string;
  artist: string;
  license: string;
}

export interface ImageDroppedQuestion {
  index: number;
  id: string | null;
  title: string | null;
  reason: string;
}

export interface ImagePromptInput {
  schema: unknown;
  existingIds?: string[];
  existingPrompts?: string[];
  category: string;
  categoryLabel?: string | null;
  mode?: 'classic' | 'fibbage';
  difficulty?: string | null;
  image: CommonsImageEntry;
  pack?: string | null;
}

export interface ImageAssembleOptions {
  image: CommonsImageEntry;
  category: string;
  difficulty?: string | null;
  mode?: 'classic' | 'fibbage';
}

export interface BudgetGateResult {
  allowed: boolean;
  remaining: number;
  message: string | null;
}

export interface BudgetGateInput {
  cumulativeCost?: number;
  budget?: number;
  reserve?: number;
}

export interface ImageGenerateOptions {
  packSlug: string;
  category: string;
  categoryLabel?: string | null;
  count: number;
  mode?: 'classic' | 'fibbage';
  difficulty?: string | null;
  budget?: number;
  packPath?: string | null;
  schema?: unknown;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  logPath?: string | null;
  sleepImpl?: (ms: number) => Promise<void>;
}

export interface ImageGenerateResult {
  kept: number;
  dropped: ImageDroppedQuestion[];
  packPath: string;
  packQuestionCount: number | null;
  calls: Array<{ title: string | null; usage: UsageInfo | null }>;
  usage: UsageInfo | null;
  budgetMessage: string | null;
  logPath: string;
}

export interface RunImageOptions {
  fetchImpl?: typeof fetch;
  logPath?: string | null;
  env?: Record<string, string | undefined> | null;
  packPath?: string | null;
  sleepImpl?: (ms: number) => Promise<void>;
}

export function stripHtml(value: unknown): string;
export function isAllowedImageUrl(value: unknown): boolean;
export function buildCommonsSearchUrl(
  query: string,
  options?: { limit?: number; width?: number },
): string;
export function parseCommonsImage(page: unknown): CommonsImageEntry;
export function parseCommonsSearch(payload: unknown): CommonsImageEntry[];
export function imageCandidateProblems(entry: unknown): string[];
export function parseRetryAfter(value: unknown, now?: number): number;
export function checkBudget(input?: BudgetGateInput): BudgetGateResult;
export function buildImagePrompt(input: ImagePromptInput): PromptMessages;
export function assembleImageQuestion(
  candidate: unknown,
  options: ImageAssembleOptions,
): QuestionRecord;
export function imageQuestionProblems(
  question: unknown,
  options?: { mode?: 'classic' | 'fibbage'; categories?: Record<string, string> | null },
): string[];
export function generateImageQuestions(
  options: ImageGenerateOptions,
): Promise<ImageGenerateResult>;
export function runImage(argv: string[], options?: RunImageOptions): Promise<number>;
export function parseArgs(argv: string[]): {
  flags: Record<string, string | true>;
  positionals: string[];
};
