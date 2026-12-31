import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import bridge from './bridge.cjs?raw';

const SCRIPT = 'bridge.cjs';
/** In seconds. A step waits this long for your answer. */
const PATIENCE = 24 * 60 * 60;
const DENIAL =
  '{"decision":"deny","reason":"The guard of Debrief did not start."}';

/** `agy` puts the name of the plugin in front of the name of a server. */
export const SERVERS = { debrief: 'debrief_debrief', office: 'debrief_office' };

const listFiles = (folder: string) => {
  const script = join(folder, SCRIPT);
  const run = `"${process.execPath}" "${script}" hook`;
  // `agy` goes on when a hook breaks, so then the command itself says no.
  const orDeny = `if defined DEBRIEF_PIPE (echo ${DENIAL}) else (echo {})`;
  const command = `set "ELECTRON_RUN_AS_NODE=1"&& ${run} || ${orDeny}`;
  const hooks = [{ type: 'command', command, timeout: PATIENCE }];
  const toServer = (name: string) => ({
    command: process.execPath,
    args: [script, 'mcp', name],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  });
  const toText = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  return {
    [SCRIPT]: bridge,
    'hooks.json': toText({
      debrief: { PreToolUse: [{ matcher: '*', hooks }] },
    }),
    'mcp_config.json': toText({
      mcpServers: {
        debrief: toServer('debrief'),
        office: toServer('office'),
      },
    }),
    // The last one, as this is what makes the folder a plugin.
    'plugin.json': toText({ name: 'debrief' }),
  };
};

/** The path of Debrief can change, so it is looked at before every turn. */
export const writePlugin = async (folder: string) => {
  await mkdir(folder, { recursive: true });
  for (const [name, text] of Object.entries(listFiles(folder))) {
    const file = join(folder, name);
    const now = await readFile(file, 'utf8').catch(() => null);
    if (now !== text) await writeFile(file, text);
  }
};

/** An `agy` that is just closing can hold the folder for a moment. */
export const removePlugin = (folder: string) =>
  rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
