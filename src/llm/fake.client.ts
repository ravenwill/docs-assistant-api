import { setTimeout as sleep } from 'node:timers/promises';
import { tokenize } from '../retrieval/tokenizer.js';
import {
  LlmError,
  type LlmChunk,
  type LlmClient,
  type LlmRequest,
  type StopReason,
} from './llm.port.js';
import { NO_ANSWER_SENTINEL, QUESTION_MARKER } from './prompt-builder.js';

interface ParsedDocument {
  index: number;
  heading: string;
  text: string;
}

const DOCUMENT =
  /<document index="(\d+)" source="[^"]*" heading="([^"]*)">\n([\s\S]*?)\n<\/document>/g;

export function parseDocuments(prompt: string): ParsedDocument[] {
  return [...prompt.matchAll(DOCUMENT)].map((m) => ({
    index: Number(m[1]),
    heading: m[2] ?? '',
    text: m[3] ?? '',
  }));
}

export function extractQuestion(prompt: string): string {
  const at = prompt.lastIndexOf(QUESTION_MARKER);
  return at === -1 ? prompt : prompt.slice(at + QUESTION_MARKER.length);
}

/** Plain sentence from a document, skipping code fences and headings, for the canned answer. */
function leadSentence(text: string): string {
  const prose = text
    .split('\n')
    .filter((line) => !/^\s*(```|~~~|#|\||>|\/\/)/.test(line) && line.trim() !== '')
    .join(' ')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = /^(.{40,260}?[.!?])(\s|$)/.exec(prose)?.[1] ?? prose.slice(0, 200);
  return sentence.trim();
}

/**
 * Deterministic stand-in for Claude, used when no API key is set and in every test.
 *
 * It does not understand anything. It emulates the observable behaviour the pipeline must handle:
 * - a canned, cited answer assembled from the first sentences of the top documents;
 * - the `[[NO_ANSWER]]` refusal when too many question terms are missing from the documents
 *   (a crude lexical stand-in for the model's "the sources do not cover this" judgement);
 * - failure and slow-response modes, switched by markers in the question, so e2e tests can drive
 *   every branch of the pipeline: [[fake:overloaded]], [[fake:timeout]], [[fake:upstream]],
 *   [[fake:midstream-error]], [[fake:slow]], [[fake:truncate]], [[fake:bad-citation]],
 *   [[fake:no-answer]], [[fake:uncited]].
 */
export class FakeLlmClient implements LlmClient {
  readonly mode = 'fake' as const;

  constructor(
    readonly model: string,
    private readonly delayMs = 0,
  ) {}

  async *stream(request: LlmRequest): AsyncGenerator<LlmChunk> {
    const prompt = request.messages.at(-1)?.content ?? '';
    const question = extractQuestion(prompt);
    const docs = parseDocuments(prompt);

    if (question.includes('[[fake:overloaded]]')) throw new LlmError('overloaded', { status: 529 });
    if (question.includes('[[fake:timeout]]')) throw new LlmError('timeout');
    if (question.includes('[[fake:upstream]]')) throw new LlmError('upstream', { status: 500 });
    if (question.includes('[[fake:slow]]'))
      await sleep(60_000, undefined, { signal: request.signal });

    const { text, stopReason } = this.compose(question, docs);
    const pieces = text.match(/[\s\S]{1,24}/g) ?? [];
    for (const [i, piece] of pieces.entries()) {
      if (request.signal.aborted) throw request.signal.reason ?? new Error('aborted');
      if (this.delayMs > 0) await sleep(this.delayMs, undefined, { signal: request.signal });
      yield { type: 'text', text: piece };
      if (question.includes('[[fake:midstream-error]]') && i === 0) {
        throw new LlmError('upstream', { status: 500 });
      }
    }
    yield {
      type: 'end',
      stopReason,
      usage: {
        inputTokens: Math.ceil((request.system.length + prompt.length) / 4),
        outputTokens: Math.ceil(text.length / 4),
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
      },
    };
  }

  private compose(
    question: string,
    docs: ParsedDocument[],
  ): { text: string; stopReason: StopReason } {
    if (
      question.includes('[[fake:no-answer]]') ||
      docs.length === 0 ||
      !this.covers(question, docs)
    ) {
      return { text: NO_ANSWER_SENTINEL, stopReason: 'end_turn' };
    }
    const lead = docs.slice(0, 2);
    const parts = lead.map((d) => `${leadSentence(d.text)} [${d.index}]`);
    if (question.includes('[[fake:bad-citation]]'))
      parts.push('This claim cites a missing document [9].');
    if (question.includes('[[fake:uncited]]'))
      return { text: leadSentence(docs[0]?.text ?? ''), stopReason: 'end_turn' };
    const body = `Based on the documentation:\n\n${parts.join('\n\n')}`;
    return question.includes('[[fake:truncate]]')
      ? { text: body.slice(0, 60), stopReason: 'max_tokens' }
      : { text: body, stopReason: 'end_turn' };
  }

  /** True when at most one question term is missing and at least 40% of the terms are covered. */
  private covers(question: string, docs: ParsedDocument[]): boolean {
    const wanted = [...new Set(tokenize(question.replace(/\[\[fake:[a-z-]+\]\]/g, '')))];
    if (wanted.length === 0) return false;
    const available = new Set(docs.flatMap((d) => tokenize(`${d.heading} ${d.text}`)));
    const missing = wanted.filter((t) => !available.has(t)).length;
    return missing < 2 && (wanted.length - missing) / wanted.length >= 0.4;
  }
}
