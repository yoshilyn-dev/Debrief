import { upgradeFlow } from '../board/upgradeFlow';
import { checkLimits } from '../oldSetups/readSetupFiles';
import type { Files } from '../skills/blobs';
import { checkTwins } from '../skills/readVersion';

import { checkAgentFile } from '~shared/agents/checkAgentFile';
import { readFrontmatter } from '~shared/agents/readFrontmatter';
import { agentNameSchema, flowSchema } from '~shared/board';
import { listProblems } from '~shared/routes/listProblems';

const AGENT = /^\.claude\/agents\/.+\.md$/;
const FLOW = '.claude/office.json';

type Agents = { path: string; text: string; name: string }[];

const listAgents = (files: Files): Agents =>
  [...files]
    .filter(([path]) => AGENT.test(path))
    .map(([path, bytes]) => {
      const text = bytes.toString('utf8');
      return { path, text, name: readFrontmatter(text).name ?? '' };
    });

const checkAgent = (agents: Agents, path: string) => {
  const agent = agents.find((one) => one.path === path);
  if (!agent) return '';
  const others = agents.filter((one) => one !== agent);
  return checkAgentFile(
    agent.text,
    others.map(({ name }) => name)
  );
};

const readFlow = (bytes: Buffer) => {
  try {
    const saved: unknown = JSON.parse(bytes.toString('utf8'));
    return flowSchema.safeParse(upgradeFlow(saved)).data ?? null;
  } catch {
    return null;
  }
};

/** By the id of the workflow, as another name for it is not a new problem. */
const listFlowProblems = (files: Files, agents: Agents, yours: string[]) => {
  const problems = new Map<string, string>();
  const bytes = files.get(FLOW);
  if (!bytes) return problems;
  const flow = readFlow(bytes);
  if (!flow) {
    return problems.set(FLOW, `The workflows in ${FLOW} can't be read.`);
  }
  const names = agents.map(({ name }) => name);
  const known = new Set(
    [...names, ...yours].filter((one) => agentNameSchema.safeParse(one).success)
  );
  for (const { id, name, ...route } of flow.routes) {
    for (const { agent } of route.blocks) {
      if (known.has(agent)) continue;
      problems.set(
        JSON.stringify([id, 'agent', agent]),
        `The workflow ${name} has a step for the agent ${agent}, and that agent is not there.`
      );
    }
    for (const problem of listProblems(route, flow.steps)) {
      problems.set(
        JSON.stringify([id, problem]),
        `The workflow ${name} does not work: ${problem}`
      );
    }
  }
  return problems;
};

/**
 * The first problem that `after` has and `before` did not, in a full sentence.
 * Null when there is none. `yours` are the names of your own agents, which are
 * there in every project.
 */
export const checkSetup = (
  before: Files,
  after: Files,
  yours: string[]
): string | null => {
  try {
    checkLimits([...after].map(([path, { length: size }]) => ({ path, size })));
    checkTwins([...after.keys()], 'setup');
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const old = listAgents(before);
  const now = listAgents(after);
  const isSame = (path: string) => {
    const bytes = after.get(path);
    return !!bytes && !!before.get(path)?.equals(bytes);
  };
  for (const { path } of now) {
    if (isSame(path)) continue;
    const problem = checkAgent(now, path);
    if (problem && problem !== checkAgent(old, path)) {
      return `${path}: ${problem}`;
    }
  }
  const known = listFlowProblems(before, old, yours);
  for (const [key, problem] of listFlowProblems(after, now, yours)) {
    if (!known.has(key)) return problem;
  }
  return null;
};
