import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { SERVERS } from './plugin';
import type { Step } from './translateStep';

const questionsSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        header: z.string().describe('One or two words.'),
        multiSelect: z.boolean().default(false),
        options: z
          .array(z.object({ label: z.string(), description: z.string() }))
          .min(2)
          .max(4),
      })
    )
    .min(1)
    .max(4),
});
const planSchema = z.object({ plan: z.string().min(1) });
const INPUTS: Record<string, z.ZodType<Record<string, unknown>>> = {
  AskUserQuestion: questionsSchema,
  ExitPlanMode: planSchema,
};

const toInput = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input' }) as { type: 'object' };
const toKey = (tool: string, input: unknown) =>
  `${tool} ${JSON.stringify(INPUTS[tool]?.safeParse(input).data)}`;

const say = (text: string, isError = false) => ({
  content: [{ type: 'text' as const, text }],
  isError,
});

const describeAnswers = ({ answers }: Record<string, unknown>) => {
  const all = Object.entries((answers ?? {}) as Record<string, unknown>);
  const lines = all.map(([question, answer]) => `"${question}": "${answer}"`);
  return `The user answered:\n${lines.join('\n')}`;
};

/**
 * The tools Claude has by itself, and `agy` has not. `agy` stops waiting for a
 * tool after three minutes, but not for the guard. So you are asked there, and
 * the tool only passes on what you said.
 */
export const createTools = ({ outputFormat }: Options) => {
  const answered = new Map<string, string>();
  let handed: { value: unknown } | undefined;

  const handOver = (input: unknown) => {
    const schema = outputFormat?.schema;
    if (!schema) return say('There is nothing to hand over here.', true);
    const { error } = z.fromJSONSchema(schema).safeParse(input);
    if (error) {
      const wanted = JSON.stringify(schema);
      return say(
        `Not handed over. ${z.prettifyError(error)}\nIt has to follow this schema: ${wanted}`,
        true
      );
    }
    handed = { value: input };
    return say('Handed over. You are done, so end your turn now.');
  };

  const create = () => {
    const server = new Server(
      { name: 'debrief', version: '1' },
      { capabilities: { tools: {} } }
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        ...(outputFormat
          ? [
              {
                name: 'hand_over',
                description: 'Hand over your result, once, when you are done.',
                inputSchema: outputFormat.schema as { type: 'object' },
              },
            ]
          : []),
        {
          name: 'ask_user',
          description: 'Ask the user something, and wait for the answer.',
          inputSchema: toInput(questionsSchema),
        },
        {
          name: 'show_plan',
          description:
            'Only while you are planning: show the plan to the user, who then says whether you may start.',
          inputSchema: toInput(planSchema),
        },
      ],
    }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      const input = params.arguments ?? {};
      if (params.name === 'hand_over') return handOver(input);
      const tool =
        params.name === 'ask_user' ? 'AskUserQuestion' : 'ExitPlanMode';
      const answer = answered.get(toKey(tool, input));
      return answer ? say(answer) : say('The user did not answer.', true);
    });
    return server;
  };

  return {
    create,
    /** What a question or a plan has to look like before you see it. */
    check: (step: Step): Step | string => {
      const read = INPUTS[step.tool]?.safeParse(step.input);
      if (!read) return step;
      if (read.error) return z.prettifyError(read.error);
      return { ...step, input: read.data };
    },
    keep: ({ tool, input }: Step, updated: Record<string, unknown>) => {
      const text =
        tool === 'AskUserQuestion'
          ? describeAnswers(updated)
          : 'The user agrees with the plan. You may start now.';
      answered.set(toKey(tool, input), text);
    },
    readHanded: () => handed?.value,
    /** What you said after a hand-over can change it, so it starts over. */
    forget: () => {
      handed = undefined;
    },
  };
};

/** `agy` does not say this by itself, and reads its tools only when told. */
export const describeTools = ({ outputFormat, mcpServers }: Options) =>
  [
    `To ask the user something, use the tool ask_user of the MCP server ${SERVERS.debrief}. A command that takes long tells you by itself when it is done, so do not check on it.`,
    mcpServers?.office &&
      `The tools send_message and, when you review, mark_check are in the MCP server ${SERVERS.office}.`,
    outputFormat &&
      `When you are done, hand over your result with the tool hand_over of the MCP server ${SERVERS.debrief}. That is what is meant by structured output. Only that counts, not what you write. Its input follows this JSON schema:\n${JSON.stringify(outputFormat.schema)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
