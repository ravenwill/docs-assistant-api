import { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { AppError, type ErrorDetail } from './errors.js';

function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, part) => {
    if (typeof part === 'number') return `${acc}[${part}]`;
    const name = String(part);
    return acc === '' ? name : `${acc}.${name}`;
  }, '');
}

/** Builds a display-safe sentence. It never echoes the offending value. */
function describeIssue(issue: z.core.$ZodIssue): string {
  const target = formatPath(issue.path) || 'body';
  switch (issue.code) {
    case 'too_big':
      return issue.origin === 'string'
        ? `${target} must be at most ${String(issue.maximum)} characters.`
        : `${target} must contain at most ${String(issue.maximum)} items.`;
    case 'too_small':
      return issue.origin === 'string'
        ? `${target} must be at least ${String(issue.minimum)} character${issue.minimum === 1 ? '' : 's'}.`
        : `${target} must contain at least ${String(issue.minimum)} item${issue.minimum === 1 ? '' : 's'}.`;
    case 'invalid_type':
      return `${target} has the wrong type (expected ${issue.expected}).`;
    case 'unrecognized_keys':
      return `${target} contains fields that are not allowed.`;
    case 'invalid_value':
      return `${target} has a value that is not allowed.`;
    default:
      return `${target} is not valid.`;
  }
}

export function toErrorDetails(issues: readonly z.core.$ZodIssue[]): ErrorDetail[] {
  return issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    issue: issue.code,
  }));
}

export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const first = result.error.issues[0];
    throw new AppError('invalid_request', first ? describeIssue(first) : undefined, {
      details: toErrorDetails(result.error.issues),
    });
  }
}
