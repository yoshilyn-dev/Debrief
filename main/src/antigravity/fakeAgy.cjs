// For tests: looks like `agy`, and really runs the plugin. A message is a list
// of steps in JSON. What it did is in its answer. The steps in `later` wait for
// a message without any.
const { execSync, spawn } = require('node:child_process');
const {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

const [, , plugin, ...args] = process.argv;
const read = (name) => JSON.parse(readFileSync(join(plugin, name), 'utf8'));
const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

// `calls` says what ran. A test ends the login by writing `yes` or `no` in
// `login-ends`, and `signed-in` is there while you are signed in.
const beside = (name) => join(plugin, '..', name);
const signIn = () => {
  appendFileSync(beside('calls'), `${args.join(' ')}\n`);
  if (args.includes('--status')) {
    process.exit(existsSync(beside('signed-in')) ? 0 : 1);
  }
  setInterval(() => {
    if (!existsSync(beside('login-ends'))) return;
    const isYes = readFileSync(beside('login-ends'), 'utf8') === 'yes';
    if (isYes) writeFileSync(beside('signed-in'), '');
    process.exit(isYes ? 0 : 1);
  }, 20);
};

// A test writes another list in `models`. An empty one is a failure.
if (args.includes('models')) {
  // Not in `calls`, which tests compare exactly.
  appendFileSync(beside('model-runs'), 'models\n');
  process.stdout.write('Fetching available models...\n');
  process.stdout.write(
    existsSync(beside('models'))
      ? readFileSync(beside('models'), 'utf8')
      : 'fake-high\tFake 1 (High)\nfake-low\tFake 1 (Low)\n'
  );
  process.exit(0);
}

// A test writes what it prints in `quota`. Without it, it fails.
if (args.includes('usage')) {
  appendFileSync(beside('calls'), `${args.join(' ')}\n`);
  if (!existsSync(beside('quota'))) process.exit(1);
  process.stdout.write(readFileSync(beside('quota'), 'utf8'));
  process.exit(0);
}

const at = args.indexOf('--conversation');
const conversation = at < 0 ? `talk-${process.pid}` : args[at + 1];
const memory = join(plugin, `../${conversation}.json`);
const past = existsSync(memory) ? JSON.parse(readFileSync(memory)) : [];

const parseSteps = (content) => {
  try {
    return JSON.parse(content.split('\n').at(-1));
  } catch {
    return null;
  }
};
const readSteps = (content) =>
  parseSteps(content) ??
  past.flatMap(parseSteps).findLast((step) => step?.later)?.later ??
  [];

const startServer = (name) => {
  const { command, args, env } = read('mcp_config.json').mcpServers[name];
  const child = spawn(command, args, { env: { ...process.env, ...env } });
  const waiting = new Map();
  let id = 0;
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message.result ?? message.error);
  });
  const ask = (method, params) =>
    new Promise((resolve) => {
      id += 1;
      waiting.set(id, resolve);
      const message = { jsonrpc: '2.0', id, method, params };
      child.stdin.write(`${JSON.stringify(message)}\n`);
    });
  return { ask, child };
};

const runHook = (step, stepIdx) => {
  const [{ hooks }] = read('hooks.json').debrief.PreToolUse;
  const toolCall = { id: `call-${stepIdx}`, name: step.name, args: step.args };
  const input = { conversationId: conversation, stepIdx, toolCall };
  const said = execSync(hooks[0].command, { input: JSON.stringify(input) });
  return JSON.parse(said.toString());
};

const update = (step_update) => print({ event: 'step_update', step_update });

const main = async () => {
  const servers = {};
  for (const name of ['debrief', 'office']) {
    if (!existsSync(join(plugin, 'plugin.json'))) break;
    const server = startServer(name);
    servers[`debrief_${name}`] = server;
    const greeting = server.ask('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'fake', version: '1' },
    });
    // Without a team, nobody answers for the other one.
    if (name === 'debrief') await greeting;
  }
  print({ event: 'init', conversation_id: conversation });

  let line = '';
  for await (const part of process.stdin) line += part;
  const { content } = JSON.parse(line).message;
  const steps = readSteps(content).filter(({ later }) => !later);
  writeFileSync(memory, JSON.stringify([...past, content]));

  let index = past.length * 100;
  for (const step of steps) {
    index += 1;
    const about = { step_index: index, step_type: 'agent_response' };
    const usage = { input_tokens: 5, output_tokens: 2, cache_read_tokens: 9 };
    update({ ...about, state: 'DONE', text_delta: `Step ${index}`, usage });
    index += 1;
    const tool = { step_index: index, step_type: 'tool' };
    update({ ...tool, state: 'ACTIVE' });
    const { decision, reason } = runHook(step, index);
    if (decision !== 'allow') {
      const error = { message: `denied by pre-tool hook: ${reason}` };
      update({ ...tool, state: 'ERROR', tool_info: { error } });
      continue;
    }
    const { ServerName, ToolName: name, Arguments } = step.args;
    const call = name && { name, arguments: Arguments };
    const answer = call && (await servers[ServerName].ask('tools/call', call));
    const output = answer ? answer.content[0].text : 'It ran.';
    update({ ...tool, state: 'DONE', tool_info: { output } });
  }
  index += 1;
  const last = { step_index: index, step_type: 'agent_response' };
  const response = `Message ${past.length + 1}`;
  update({ ...last, state: 'DONE', text_delta: response });
  print({ event: 'result', result: { status: 'SUCCESS', response } });
  for (const { child } of Object.values(servers)) child.kill();
  process.exit(0);
};

if (args.includes('login')) signIn();
else main();
