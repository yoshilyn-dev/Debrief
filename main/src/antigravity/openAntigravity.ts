import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

import type {
  Options,
  PermissionMode,
  SDKMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { makeTitle } from '../chats/makeTitle';
import type { Link } from '../claude/createClaude';
import type { createProcesses } from '../createProcesses';

import { createChannel } from './createChannel';
import { createPictures } from './createPictures';
import { createTools, describeTools } from './createTools';
import { decideStep } from './decideStep';
import { addInstructions, namePictures } from './instructions';
import { type Decision, openBridge } from './openBridge';
import { readJson } from './readJson';
import { type Step, translateStep } from './translateStep';

import { ANTIGRAVITY } from '~shared/makers';

export type Talk = {
  conversation: string;
  transcript: string;
  project: string;
  title: string;
  model: string;
  agent?: string;
};

type Props = {
  options: Options;
  isOwnCopy: boolean;
  processes: Pick<ReturnType<typeof createProcesses>, 'add' | 'end'>;
  env: NodeJS.ProcessEnv;
  /** Looks whether it may start, and says with what. Fails when it may not. */
  prepare: () => Promise<{ program: string; args: string[] }>;
  findTalk: (chatId: string) => Promise<Talk | undefined>;
  saveTalk: (chatId: string, talk: Talk) => Promise<void>;
  /** Called when it starts to work, and what it gives when it is done. */
  onWork: () => () => void;
};
type Message = Parameters<Link['push']>[0];
type Call = { id: string; step: Step; problem?: string; isAllowed: boolean };

const START_PATIENCE = 60_000;
const END_PATIENCE = 5000;
const LAST_WORDS = 600;
const PLANNING =
  'You are planning now. Only read, and change nothing. Show your plan with the tool show_plan, and start once the user agrees.';
const NOT_HANDED =
  'You ended without handing over. When you are done, hand over now with the tool hand_over. When you are not, finish the work first.';
const UNGUARDED =
  'Antigravity started without the plugin of Debrief, so it was stopped. Turn it off and on again in Setup.';
const FAILED = /^(Duration: .*\n)?Command exited with code (?!0\b)/;

const usageSchema = z.object({
  input_tokens: z.number(),
  output_tokens: z.number(),
  cache_read_tokens: z.number().default(0),
});
const eventSchema = z.union([
  z.object({ event: z.literal('init'), conversation_id: z.string().min(1) }),
  z.object({
    event: z.literal('step_update'),
    step_update: z.object({
      step_index: z.number(),
      state: z.string(),
      step_type: z.string(),
      text_delta: z.string().default(''),
      usage: usageSchema.optional(),
      tool_info: z
        .object({
          output: z.string().default(''),
          error: z.object({ message: z.string() }).optional(),
        })
        .optional(),
    }),
  }),
  z.object({
    event: z.literal('result'),
    result: z.object({
      status: z.string(),
      response: z.string().default(''),
      error: z.string().default(''),
    }),
  }),
]);
type StepUpdate = Extract<
  z.infer<typeof eventSchema>,
  { event: 'step_update' }
>['step_update'];

const hookSchema = z.object({
  stepIdx: z.number().default(0),
  conversationId: z.string(),
  transcriptPath: z.string().default(''),
  toolCall: z.object({
    id: z.string().default(''),
    name: z.string(),
    args: z.record(z.string(), z.unknown()).default({}),
  }),
});

const findTranscript = (conversation: string) =>
  join(
    ...[homedir(), '.gemini/antigravity-cli/brain', conversation],
    '.system_generated/logs/transcript_full.jsonl'
  );
const toText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Runs `agy` like Claude Code runs: with the same options, and messages in the
 * same form. Each turn is one `agy`, that goes on in the same conversation.
 */
export const openAntigravity = (props: Props): Link => {
  const { options, isOwnCopy, processes, env, prepare } = props;
  const folder = options.cwd ?? homedir();
  const chatId = options.sessionId ?? options.resume ?? randomUUID();
  const isSaved = options.persistSession !== false;
  const definition = options.agents?.[options.agent ?? ''];
  const maxTurns = options.maxTurns ?? Number.POSITIVE_INFINITY;
  const channel = createChannel<SDKMessage>();
  const tools = createTools(options);
  const pictures = createPictures();
  const waiting: Message[] = [];
  let model = options.model ?? '';
  let mode: PermissionMode = options.permissionMode ?? 'default';
  let talk: Talk | undefined;
  let hasPrompt = !!options.resume;
  let hasTools = false;
  let isClosed = false;
  let words = '';
  let answers = 0;
  let turn: { stop: (reason: string) => void } | undefined;

  const send = (message: Record<string, unknown>) =>
    channel.send({
      uuid: randomUUID(),
      session_id: chatId,
      parent_tool_use_id: null,
      ...message,
    } as unknown as SDKMessage);
  const sendAssistant = (content: unknown[], usage?: unknown) =>
    send({
      type: 'assistant',
      message: { id: randomUUID(), role: 'assistant', model, content, usage },
    });
  const sendFailure = (problem: string, subtype = 'error_during_execution') =>
    send({ type: 'result', subtype, is_error: true, errors: [problem] });

  const setMode = (next: PermissionMode) => {
    mode = next;
    send({ type: 'system', subtype: 'status', permissionMode: next });
  };

  const save = async (next: Talk) => {
    talk = next;
    if (isSaved) await props.saveTalk(chatId, next);
  };

  const write = (
    { text, missed }: Message,
    isReminder: boolean,
    files: string[]
  ) => {
    const parts = [
      !hasPrompt && definition?.prompt,
      !hasTools && describeTools(options),
      mode === 'plan' && PLANNING,
      isReminder && NOT_HANDED,
      namePictures(files),
    ].filter((part): part is string => !!part);
    hasPrompt = true;
    hasTools = true;
    const said = [missed, text].filter(Boolean).join('\n\n');
    return addInstructions(parts, isReminder ? '' : said);
  };

  /** Gives what it said last when it still has to hand over. */
  const run = async (
    message: Message,
    reminded?: string
  ): Promise<string | undefined> => {
    const abort = new AbortController();
    const calls = new Map<number, Call>();
    const seen = new Set<number>();
    const shown = new Set<number>();
    const servers = new Map<string, { close: () => Promise<void> }>();
    let said = '';
    let unhanded: string | undefined;
    const stopped: { reason?: string; subtype?: string } = {};
    let child: ChildProcess | undefined;
    let isDone = false;
    let tellGuarded = () => {};
    const guarded = new Promise<void>((resolve) => {
      tellGuarded = resolve;
    });

    const kill = () => {
      if (child?.pid && child.exitCode === null) {
        // It can have ended by itself in the meantime.
        processes.end(child).catch(() => undefined);
      }
    };
    const stop = (reason: string, subtype?: string) => {
      if (!stopped.reason) Object.assign(stopped, { reason, subtype });
      abort.abort();
      kill();
    };
    turn = { stop };

    const show = (index: number) => {
      const call = calls.get(index);
      if (!call || !seen.has(index) || shown.has(index)) return;
      shown.add(index);
      const { tool: name, input } = call.step;
      sendAssistant([{ type: 'tool_use', id: call.id, name, input }]);
    };

    const judge = async (call: Call, transcript: string): Promise<Decision> => {
      const deny = (reason: string): Decision => {
        call.problem = reason;
        return { decision: 'deny', reason };
      };
      const step = tools.check(call.step);
      if (typeof step === 'string') return deny(step);
      const { signal } = abort;
      const verdict = await decideStep({
        ...{ options, folder, isOwnCopy, mode, step, transcript, signal },
        stepId: call.id,
      });
      if (verdict.behavior === 'deny') {
        if (verdict.interrupt) stop(verdict.message);
        return deny(verdict.message);
      }
      if (stopped.reason) return deny('Stopped.');
      if (['AskUserQuestion', 'ExitPlanMode'].includes(step.tool)) {
        tools.keep(step, verdict.updatedInput ?? {});
      }
      for (const update of verdict.updatedPermissions ?? []) {
        if (update.type === 'setMode') setMode(update.mode);
      }
      call.isAllowed = true;
      return { decision: 'allow' };
    };

    const onStep = async (raw: unknown): Promise<Decision> => {
      const { data } = hookSchema.safeParse(raw);
      if (!data || stopped.reason)
        return { decision: 'deny', reason: 'Stopped.' };
      const { stepIdx, conversationId, transcriptPath, toolCall } = data;
      if (conversationId !== talk?.conversation) {
        const reason = 'Helpers do not work in Debrief. Do it yourself.';
        return { decision: 'deny', reason };
      }
      if (transcriptPath && transcriptPath !== talk.transcript) {
        await save({ ...talk, transcript: transcriptPath });
      }
      const { name, args } = toolCall;
      const step = translateStep(name, args, folder);
      const call: Call = {
        id: toolCall.id || randomUUID(),
        step: step ?? { tool: name, input: args },
        isAllowed: false,
      };
      calls.set(stepIdx, call);
      show(stepIdx);
      if (!step) {
        call.problem = `Debrief does not allow the tool ${name}, or not in this way. Go on without it. To ask the user something, use ask_user.`;
        return { decision: 'deny', reason: call.problem };
      }
      try {
        return await judge(call, transcriptPath);
      } catch (error) {
        call.problem = toText(error);
        return { decision: 'deny', reason: call.problem };
      }
    };

    const onServer = async (name: string, socket: Socket) => {
      const office = options.mcpServers?.office;
      const server =
        name === 'debrief'
          ? tools.create()
          : office && 'instance' in office
            ? office.instance
            : undefined;
      if (!server) return socket.destroy();
      try {
        await servers.get(name)?.close();
        servers.set(name, server);
        await server.connect(new StdioServerTransport(socket, socket));
        socket.resume();
        if (name === 'debrief') tellGuarded();
      } catch {
        socket.destroy();
      }
    };

    const endStep = (update: StepUpdate) => {
      const { step_index: index, state, tool_info: info } = update;
      const call = calls.get(index);
      const isRefused = state !== 'DONE';
      if (!isRefused && !call?.isAllowed) return stop(UNGUARDED);
      if (!call) return;
      const output = info?.error?.message ?? info?.output ?? '';
      send({
        type: 'user',
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: call.id,
              is_error: isRefused || FAILED.test(output),
              content: call.problem ?? output,
            },
          ],
        },
      });
    };

    const takeStep = (update: StepUpdate) => {
      const { step_index: index, state, step_type: type } = update;
      if (type === 'tool') {
        seen.add(index);
        show(index);
        if (state === 'DONE' || state === 'ERROR') endStep(update);
        return;
      }
      if (type !== 'agent_response') return;
      const { text_delta: text, usage } = update;
      said += text;
      if (text) {
        const delta = { type: 'text_delta', text };
        const event = { type: 'content_block_delta', index: 0, delta };
        send({ type: 'stream_event', event });
      }
      if (state !== 'DONE') return;
      sendAssistant(
        said.trim() ? [{ type: 'text', text: said.trim() }] : [],
        usage && {
          input_tokens: usage.input_tokens,
          output_tokens: usage.output_tokens,
          cache_read_input_tokens: usage.cache_read_tokens,
        }
      );
      said = '';
      answers += 1;
      if (answers > maxTurns) stop('Too many turns.', 'error_max_turns');
    };

    const take = async (line: string) => {
      // New versions can say more than we know.
      const data = readJson(eventSchema, line);
      if (!data || stopped.reason || isDone) return;
      if (data.event === 'init') {
        const conversation = data.conversation_id;
        if (talk && talk.conversation !== conversation) {
          return stop('Antigravity could not go on in this chat.');
        }
        await save({
          transcript: findTranscript(conversation),
          project: folder,
          title: makeTitle(message.text),
          agent: options.agent,
          ...talk,
          ...{ conversation, model },
        });
        send({ type: 'system', subtype: 'init', model });
      } else if (data.event === 'step_update') {
        takeStep(data.step_update);
      } else {
        const { status, response, error } = data.result;
        isDone = true;
        if (status !== 'SUCCESS') {
          sendFailure(error || 'Antigravity had a problem.');
          return;
        }
        const handed = tools.readHanded();
        const mayRemind = reminded === undefined && !waiting.length;
        if (options.outputFormat && !handed && mayRemind) {
          unhanded = response;
          return;
        }
        send({
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: response.trim() || reminded || '',
          structured_output: handed,
        });
      }
    };

    const { program, args } = await prepare();
    if (options.resume && !talk) {
      talk = await props.findTalk(options.resume);
      if (!talk) throw new Error('This chat with Antigravity is gone.');
    }
    const files =
      reminded === undefined ? await pictures.save(message.images) : [];
    const seeing = pictures.findFolder();
    if (stopped.reason) throw new Error('Stopped.');
    tools.forget();
    const bridge = await openBridge({ onStep, onServer });
    try {
      // On the command line, other programs could read what you ask.
      child = processes.add(
        spawn(
          program,
          [
            ...[...args, '--no-server', '--disable-slash-commands'],
            ...['--input-format', 'stream-json'],
            ...['--output-format', 'stream-json'],
            ...['--model', model.slice(ANTIGRAVITY.length)],
            ...(talk ? ['--conversation', talk.conversation] : []),
            ...(seeing ? ['--add-dir', seeing] : []),
          ],
          { cwd: folder, env: { ...env, ...bridge.env }, windowsHide: true }
        )
      );
      const { stdin, stdout, stderr } = child;
      if (!stdin || !stdout || !stderr) throw new Error('No way to talk.');
      // It can end while we write to it. Its own end already tells that.
      stdin.on('error', () => {});
      stderr.setEncoding('utf8').on('data', (part) => {
        words = (words + part).slice(-LAST_WORDS);
      });
      const ended = once(child, 'exit');
      ended.catch(() => undefined);
      const reading = (async () => {
        for await (const line of createInterface({ input: stdout })) {
          if (line.trim()) await take(line);
        }
      })();
      reading.catch((error) => stop(toText(error)));

      // Its guard comes with the same plugin, so without that it gets no work.
      const wait = new AbortController();
      await Promise.race([
        guarded,
        ended,
        sleep(START_PATIENCE, undefined, { signal: wait.signal })
          .then(() => stop(UNGUARDED))
          .catch(() => undefined),
      ]);
      wait.abort();
      // It can be stopped before there was anything to end.
      if (stopped.reason) kill();
      else if (child.exitCode === null) {
        const toUser = (content: unknown) => ({ role: 'user', content });
        const asked = {
          event: 'user',
          message: toUser(write(message, reminded !== undefined, files)),
        };
        stdin.end(`${JSON.stringify(asked)}\n`);
        const { id: uuid, text } = message;
        if (reminded === undefined) {
          const shown = files.map(() => ({ type: 'image' }));
          const said = shown.length ? [...shown, { type: 'text', text }] : text;
          send({ type: 'user', uuid, message: toUser(said) });
        }
      }
      const grace = setInterval(() => {
        if (isDone) kill();
      }, END_PATIENCE);
      await ended.finally(() => clearInterval(grace));
      // A program it left behind can keep its output open.
      await Promise.race([
        reading,
        sleep(END_PATIENCE, undefined, { ref: false }),
      ]);
      if (!isDone && !stopped.reason) {
        sendFailure(
          ['Antigravity closed before it was done.', words.trim()]
            .filter(Boolean)
            .join('\n')
        );
      } else if (!isDone && stopped.reason) {
        sendFailure(stopped.reason, stopped.subtype);
      }
    } finally {
      abort.abort();
      await Promise.allSettled([...servers.values()].map((s) => s.close()));
      bridge.close();
    }
    if (unhanded === undefined || !stopped.reason) return unhanded;
    sendFailure(stopped.reason, stopped.subtype);
  };

  let isRunning = false;
  const work = async () => {
    if (isRunning) return;
    isRunning = true;
    while (waiting.length && !isClosed) {
      const message = waiting.shift();
      if (!message) break;
      const finish = props.onWork();
      answers = 0;
      try {
        const said = await run(message);
        if (said !== undefined) await run(message, said);
      } catch (error) {
        sendFailure(toText(error));
      }
      turn = undefined;
      finish();
    }
    isRunning = false;
    if (!isClosed) return;
    pictures.clear();
    channel.end();
  };

  return {
    query: Object.assign(channel.all, {
      interrupt: async () => {
        turn?.stop('Stopped.');
        return undefined;
      },
      setModel: async (next?: string) => {
        if (!next?.startsWith(ANTIGRAVITY)) {
          throw new Error('Start a new chat to use a model from Claude.');
        }
        model = next;
      },
      // The level is in the name of the model.
      applyFlagSettings: async () => undefined,
      setPermissionMode: async (next: PermissionMode) => {
        setMode(next);
        return undefined;
      },
    }),
    push: (message) => {
      waiting.push(message);
      work();
    },
    lastWords: () => words.trim(),
    checkPlan: async () => {
      await prepare();
    },
    close: () => {
      isClosed = true;
      turn?.stop('Stopped.');
      pictures.clear();
      if (!isRunning) channel.end();
    },
  };
};
