import { z } from 'zod';

export const CHAT_LIMITS = {
  maxMessages: 10,
  maxMessageChars: 2000,
  maxQuestionChars: 500,
} as const;

export function buildChatRequestSchema(limits: {
  maxMessages: number;
  maxMessageChars: number;
  maxQuestionChars: number;
}) {
  const message = z
    .strictObject({
      role: z.enum(['user', 'assistant']),
      content: z
        .string()
        .trim()
        .min(1)
        .max(limits.maxMessageChars)
        .refine((value) => !value.includes('\u0000'), {
          message: 'must not contain NUL characters',
        }),
    })
    // SPEC AC-1.5: a user question is capped at maxQuestionChars; assistant turns echoed back as
    // history may be longer (up to maxMessageChars).
    .superRefine((value, ctx) => {
      if (value.role === 'user' && value.content.length > limits.maxQuestionChars) {
        ctx.addIssue({
          code: 'too_big',
          origin: 'string',
          maximum: limits.maxQuestionChars,
          inclusive: true,
          path: ['content'],
        });
      }
    });

  return z.strictObject({
    messages: z
      .array(message)
      .min(1)
      .max(limits.maxMessages)
      .refine((messages) => messages.at(-1)?.role === 'user', {
        message: 'the last message must have role "user"',
      }),
  });
}

export type ChatRequest = z.output<ReturnType<typeof buildChatRequestSchema>>;
export type ChatMessage = ChatRequest['messages'][number];
