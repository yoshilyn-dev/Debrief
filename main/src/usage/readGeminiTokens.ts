import { z } from 'zod';

import { readMarked } from './readMarked';

import { ANTIGRAVITY } from '~shared/makers';

const MARK = '"type":"PLANNER_RESPONSE"';

const lineSchema = z.object({
  type: z.literal('PLANNER_RESPONSE'),
  step_index: z.number(),
  created_at: z.iso.datetime(),
  model: z.string().nullish(),
  response_id: z.string().nullish(),
  input_tokens: z.number(),
  output_tokens: z.number(),
});

export const readGeminiTokens = (chat: Buffer, conversation: string) =>
  readMarked(chat, MARK, lineSchema).map((line) => ({
    id: line.response_id || `${conversation}-${line.step_index}`,
    model: ANTIGRAVITY + (line.model || 'Gemini'),
    conversation,
    time: Date.parse(line.created_at),
    // Without what it reads again from its cache, which is a number of its own.
    tokens: line.input_tokens + line.output_tokens,
  }));
