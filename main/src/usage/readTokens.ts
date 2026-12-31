import { z } from 'zod';

import { readMarked } from './readMarked';

const MARK = '"type":"assistant"';

const lineSchema = z
  .object({
    type: z.literal('assistant'),
    timestamp: z.iso.datetime(),
    cwd: z.string().min(1),
    message: z.object({
      id: z.string(),
      model: z.string(),
      usage: z.object({
        input_tokens: z.number(),
        cache_creation_input_tokens: z.number().nullish(),
        output_tokens: z.number(),
      }),
    }),
  })
  .transform(({ timestamp, cwd, message: { id, model, usage } }) => ({
    id,
    model,
    cwd,
    time: Date.parse(timestamp),
    // The same as a ticket counts: not what Claude reads again from its cache.
    tokens:
      usage.input_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      usage.output_tokens,
  }));
export type Spent = Omit<z.infer<typeof lineSchema>, 'cwd'> & {
  /** Null when nobody knows it. */
  cwd: string | null;
};

export const readTokens = (chat: Buffer): Spent[] =>
  readMarked(chat, MARK, lineSchema);
