import { readFileSync } from 'node:fs';
import { assertContractStream, parseSse } from '../../test/helpers/sse.js';
import { errorPayloadSchema, isValidEventSequence } from './sse-events.js';

const read = (name: string): string =>
  readFileSync(new URL(`../../contract-fixtures/${name}`, import.meta.url), 'utf8');

describe('contract fixtures (copied from API-CONTRACT.md)', () => {
  it.each(['answer.sse', 'refusal.sse', 'error.sse'])(
    '%s matches the event schemas and order',
    (file) => {
      assertContractStream(parseSse(read(file)));
    },
  );

  it('rate-limited.json is a valid error envelope', () => {
    const body = JSON.parse(read('rate-limited.json')) as unknown;
    expect(errorPayloadSchema.safeParse(body).success).toBe(true);
  });

  it('rejects orderings the contract forbids', () => {
    expect(isValidEventSequence(['meta', 'delta', 'usage', 'done'])).toBe(true);
    expect(isValidEventSequence(['meta', 'usage', 'done'])).toBe(false);
    expect(isValidEventSequence(['meta', 'delta', 'citation', 'delta', 'usage', 'done'])).toBe(
      false,
    );
    expect(isValidEventSequence(['meta', 'delta', 'error', 'done'])).toBe(false);
    expect(isValidEventSequence(['delta', 'usage', 'done'])).toBe(false);
  });
});
