import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { AnySchema } from 'ajv';
import { describe, expect, it } from 'vitest';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(path.join(projectRoot, relativePath), 'utf8')) as T;
}

const schema = readJson<AnySchema>('schemas/question-pack.v1.schema.json');
const seedPack = readJson<unknown>('tests/fixtures/questions/lt-basics.json');

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
  return ajv.compile(schema);
}

describe('question pack schema', () => {
  it('accepts the seed pack', () => {
    const validate = createValidator();
    expect(validate(seedPack), JSON.stringify(validate.errors)).toBe(true);
  });

  it('rejects a pack with a question missing answers', () => {
    const validate = createValidator();
    const broken = structuredClone(seedPack) as {
      questions: Array<Record<string, unknown>>;
    };
    delete broken.questions[0]!.answers;
    expect(validate(broken)).toBe(false);
    expect(
      validate.errors?.some(
        (error) => error.keyword === 'required' && error.params.missingProperty === 'answers',
      ),
    ).toBe(true);
  });
});
