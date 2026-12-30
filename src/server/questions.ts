import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface QuestionPack {
  schemaVersion: number;
  pack: string;
  categories: Record<string, string>;
  questions: unknown[];
}

export function loadQuestionPacks(questionsDir: string): QuestionPack[] {
  const files = readdirSync(questionsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();

  return files.map((file) => {
    const contents = readFileSync(path.join(questionsDir, file), 'utf8');
    return JSON.parse(contents) as QuestionPack;
  });
}

export function loadQuestionCount(questionsDir: string): number {
  return loadQuestionPacks(questionsDir).reduce((total, pack) => total + pack.questions.length, 0);
}
