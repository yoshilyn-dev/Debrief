import { z } from 'zod';

import type { SavedLine } from '../chats/readLines';

import { countPictures, cutInstructions } from './instructions';
import type { Talk } from './openAntigravity';
import { readJson } from './readJson';
import { translateStep } from './translateStep';

const lineSchema = z.object({
  step_index: z.number(),
  source: z.string(),
  type: z.string(),
  status: z.string().default('DONE'),
  created_at: z.string(),
  content: z.string().default(''),
  error: z.string().default(''),
  exit_code: z.number().default(0),
  tool_calls: z
    .array(
      z.object({
        name: z.string(),
        args: z.record(z.string(), z.unknown()).default({}),
      })
    )
    .default([]),
});
type Line = z.infer<typeof lineSchema>;

const REQUEST = /^<USER_REQUEST>\n([\s\S]*)\n<\/USER_REQUEST>/;
const TIMES = /^Created At: .*\n(Completed At: .*\n)?/;
const REFUSED = /^tool call denied by pre-tool hook: /;

const readRequest = (content: string) => {
  const told = (content.match(REQUEST)?.[1] ?? content).trim();
  const text = cutInstructions(told);
  const pictures = Array(countPictures(told)).fill({ type: 'image' });
  return pictures.length ? [...pictures, { type: 'text', text }] : text;
};

const readResult = (line: Line, id: string) => ({
  type: 'tool_result',
  tool_use_id: id,
  is_error: !['DONE', 'RUNNING'].includes(line.status) || line.exit_code !== 0,
  content:
    line.error.replace(REFUSED, '') || line.content.replace(TIMES, '').trim(),
});

/** A saved conversation of `agy`, in the form Claude Code saves its own. */
export const readTranscript = (
  text: string,
  { conversation, project }: Pick<Talk, 'conversation' | 'project'>
): SavedLine[] => {
  // Steps taken at the same time are saved in the order they were done.
  const lines = text
    .split('\n')
    .flatMap((line) => readJson(lineSchema, line) ?? [])
    .toSorted((a, b) => a.step_index - b.step_index);
  let calls: string[] = [];

  return lines.flatMap((line): SavedLine[] => {
    const uuid = `${conversation}-${line.step_index}`;
    const save = (type: 'user' | 'assistant', content: unknown) => [
      { type, uuid, timestamp: line.created_at, message: { content } },
    ];
    if (line.type === 'USER_INPUT') {
      return save('user', readRequest(line.content));
    }
    if (line.source !== 'MODEL') return [];
    if (line.type !== 'PLANNER_RESPONSE') {
      const id = calls.shift();
      return id ? save('user', [readResult(line, id)]) : [];
    }
    const steps = line.tool_calls.map(({ name, args }, i) => {
      const step = translateStep(name, args, project);
      return {
        type: 'tool_use',
        id: `${uuid}-step-${i}`,
        name: step?.tool ?? name,
        input: step?.input ?? args,
      };
    });
    calls = steps.map(({ id }) => id);
    const said = line.content.trim();
    return save('assistant', [
      ...(said ? [{ type: 'text', text: said }] : []),
      ...steps,
    ]);
  });
};
