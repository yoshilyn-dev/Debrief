import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, expect, it, vi } from 'vitest';

import { createAsks } from '../chats/createAsks';
import { createChats } from '../chats/createChats';
import { createHistory } from '../chats/createHistory';
import type { createClaude } from '../claude/createClaude';
import { createMakers } from '../createMakers';
import { createProcesses } from '../createProcesses';

import { removePlugin } from './plugin';

const folder = mkdtempSync(join(tmpdir(), 'office-live-'));
const plugin = join(homedir(), '.gemini/config/plugins/debrief');
const wasOn = existsSync(plugin);
afterAll(async () => {
  if (!wasOn) await removePlugin(plugin);
  // Not in one go: `agy` could not end in the meantime.
  await rm(folder, { recursive: true, maxRetries: 10, retryDelay: 200 });
});

const start = async () => {
  const makers = await createMakers({
    claude: {
      models: async () => ({
        models: [],
        start: { model: 'sonnet', effort: 'medium' },
      }),
    } as unknown as ReturnType<typeof createClaude>,
    processes: createProcesses(),
    file: join(folder, 'antigravity.json'),
  });
  await makers.turnAntigravity(true);
  const { models } = await makers.models({ fresh: false });
  const model = models.find(({ name }) => /low/i.test(name)) ?? models[0];
  if (!model) throw new Error('No models.');
  return { makers, model: model.id };
};

/** Uses a little of your Google plan. */
it.runIf(process.env.DEBRIEF_LIVE === '1')(
  'works with the real agy, and a denied command does not run',
  { timeout: 300_000 },
  async () => {
    const { makers, model } = await start();
    const canUseTool = vi.fn(async () => ({
      ...{ behavior: 'deny' as const, message: 'Not this one.' },
    }));
    const link = makers.open({
      ...{ cwd: folder, model, canUseTool },
      sessionId: crypto.randomUUID(),
      outputFormat: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: { word: { type: 'string' } },
          required: ['word'],
        },
      },
    });
    const all = link.query[Symbol.asyncIterator]();
    const ask = async (text: string) => {
      link.push({ id: text, text, images: [], missed: '' });
      while (true) {
        const { value, done } = await all.next();
        if (done) throw new Error('It closed.');
        if (value.type === 'result') return value as SDKMessage;
      }
    };

    const first = await ask(
      'Run the command `echo x > made.txt` once. When it is refused, do not try another way. Then hand over the word PEAR.'
    );
    expect(canUseTool).toHaveBeenCalled();
    expect(existsSync(join(folder, 'made.txt'))).toBe(false);
    expect(first).toMatchObject({
      subtype: 'success',
      structured_output: { word: 'PEAR' },
    });
    const second = await ask(
      'Which word did you hand over? Only say the word.'
    );
    expect(second).toMatchObject({ result: expect.stringContaining('PEAR') });
    link.close();
  }
);

/** 64 by 64, all red. */
const RED =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAATElEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgCiyp3PDiJWLS3AAAAABJRU5ErkJggg==';

it.runIf(process.env.DEBRIEF_LIVE === '1')(
  'chats with the real agy: a picture, a command, a plan, and an old chat',
  { timeout: 600_000 },
  async () => {
    const { makers, model } = await start();
    writeFileSync(join(folder, 'color.txt'), 'blue\n');
    const open = () => {
      const asks = createAsks();
      const chats = createChats({
        ...{ claude: makers, asks, history: createHistory(makers) },
        checkFolder: async () => undefined,
        findAgent: vi.fn(),
        emit: () => undefined,
      });
      const stateOf = async (id: string) => (await chats.read(id)).chat;
      /** Waits until it asks, or is done. */
      const settle = async (id: string) => {
        await vi.waitFor(
          async () => {
            const { busy, asks } = await stateOf(id);
            if (busy && !asks.length) throw new Error('Still busy.');
          },
          { timeout: 200_000, interval: 200 }
        );
        const state = await stateOf(id);
        return { ...state, ask: state.asks[0], last: state.items.at(-1) };
      };
      return { chats, asks, settle, stateOf };
    };
    const how = { model, effort: 'medium' as const, images: [], plan: false };
    const { chats, asks, settle } = open();

    const { chatId } = await chats.start({
      ...{ ...how, project: folder },
      text: 'Which color is this picture? Say only the color.',
      images: [{ type: 'image/png', data: RED }],
    });
    const seen = await settle(chatId);
    expect(seen.last).toMatchObject({ text: expect.stringMatching(/red/i) });

    const text =
      'Run the command `npm install --help` once and tell what it says.';
    await chats.send({ ...how, chatId, text });
    const asking = await settle(chatId);
    expect(asking.ask).toMatchObject({ detail: 'npm install --help' });
    asks.answer({ askId: asking.ask?.id ?? '', choice: 'once' });
    const ran = await settle(chatId);
    expect(ran.last).toMatchObject({
      text: expect.stringMatching(/install/i),
    });

    const change = 'Change the word in color.txt to green.';
    await chats.send({ ...how, chatId, text: change, plan: true });
    const planned = await settle(chatId);
    expect(planned.ask).toMatchObject({ kind: 'plan' });
    const file = join(folder, 'color.txt');
    expect(readFileSync(file, 'utf8')).toBe('blue\n');
    asks.answer({ askId: planned.ask?.id ?? '', choice: 'once' });
    await settle(chatId);
    expect(readFileSync(file, 'utf8')).toContain('green');
    chats.closeAll();

    const later = open();
    const old = await later.stateOf(chatId);
    expect(old.items[0]).toMatchObject({ kind: 'you', images: 1 });
    const again = 'Which color did the picture have? Say only the color.';
    await later.chats.send({ ...how, chatId, text: again });
    const known = await later.settle(chatId);
    expect(known.last).toMatchObject({ text: expect.stringMatching(/red/i) });
    later.chats.closeAll();
  }
);
