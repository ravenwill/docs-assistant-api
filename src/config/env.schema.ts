import { z } from 'zod';
import { Secret } from './secret.js';

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const nonNegativeNumber = (fallback: number) => z.coerce.number().min(0).default(fallback);

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const corsOrigins = z
  .string()
  .default('http://localhost:4200')
  .transform((value, ctx) => {
    const origins = value
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o.length > 0);
    if (origins.length === 0 || origins.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        message: 'must be an explicit list of origins; "*" is refused',
      });
      return z.NEVER;
    }
    for (const origin of origins) {
      try {
        const url = new URL(origin);
        if (url.origin !== origin) throw new Error('not an origin');
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'every entry must be an origin like https://example.com',
        });
        return z.NEVER;
      }
    }
    return origins;
  });

const trustProxy = z
  .string()
  .default('false')
  .transform((value, ctx): number | false => {
    if (value === 'false') return false;
    if (/^\d+$/.test(value)) return Number(value);
    ctx.addIssue({ code: 'custom', message: 'must be "false" or a hop count such as 1' });
    return z.NEVER;
  });

export const envSchema = z
  .object({
    ANTHROPIC_API_KEY: z
      .string()
      .min(1)
      .transform((v) => new Secret(v))
      .optional(),
    LLM_MODE: z.enum(['live', 'fake']).optional(),
    CLAUDE_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
    CLAUDE_JUDGE_MODEL: z.string().min(1).optional(),
    CLAUDE_MAX_OUTPUT_TOKENS: positiveInt(1024),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    CORS_ORIGIN: corsOrigins,
    TRUST_PROXY: trustProxy,
    RATE_LIMIT_CHAT_PER_MINUTE: positiveInt(10),
    RATE_LIMIT_GLOBAL_PER_MINUTE: positiveInt(60),
    DAILY_BUDGET_USD: nonNegativeNumber(5),
    CORPUS_DIR: z.string().min(1).default('./corpus'),
    RETRIEVAL_TOP_K: positiveInt(6),
    // Calibrated with `npm run eval:retrieval` (see evals/results/retrieval-latest.md).
    RETRIEVAL_MIN_SCORE: nonNegativeNumber(4),
    CHUNK_MAX_CHARS: positiveInt(1500),
    MAX_MESSAGES: positiveInt(10),
    MAX_MESSAGE_CHARS: positiveInt(2000),
    MAX_QUESTION_CHARS: positiveInt(500),
    REQUEST_TIMEOUT_MS: positiveInt(60000),
    FIRST_TOKEN_TIMEOUT_MS: positiveInt(15000),
    ANTHROPIC_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    PRICING_FILE: z.string().min(1).default('./pricing.json'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    USAGE_LOG_FILE: z.string().default('./data/usage.jsonl'),
    LOG_QUESTION_TEXT: booleanString,
    FAKE_LLM_DELAY_MS: z.coerce.number().int().min(0).default(0),
    HEARTBEAT_MS: positiveInt(15000),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_MODE === 'live' && env.ANTHROPIC_API_KEY === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANTHROPIC_API_KEY'],
        message: 'is required when LLM_MODE=live (or use LLM_MODE=fake to run without a key)',
      });
    }
  })
  .transform((env) => ({
    ...env,
    // A key switches the app to the real client; without one it runs the fake client and says so.
    llmMode: env.LLM_MODE ?? (env.ANTHROPIC_API_KEY === undefined ? 'fake' : 'live'),
    CLAUDE_JUDGE_MODEL: env.CLAUDE_JUDGE_MODEL ?? env.CLAUDE_MODEL,
  }));

export type AppConfig = z.output<typeof envSchema>;

export class ConfigValidationError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigValidationError';
  }
}

/** Validates the environment once at startup. Messages name variables, never their values. */
export function parseEnv(env: NodeJS.ProcessEnv): AppConfig {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value.trim() !== '') cleaned[key] = value.trim();
  }
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join('.') || '(env)'}: ${issue.message}`,
    );
    throw new ConfigValidationError(issues);
  }
  return result.data;
}
