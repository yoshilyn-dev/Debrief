import type { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk';

import { toDefinition } from '../agents/toDefinition';

import { MOST_TURNS } from '~shared/agents/mostTurns';
import { readAgent } from '~shared/agents/readAgent';
import type { AgentSchema } from '~shared/board';

const ALWAYS = ['Read', 'Glob', 'Grep', 'AskUserQuestion'];
const WEB = ['WebFetch', 'WebSearch'];
const ONLY_READS =
  'This is a test chat that only reads, so nothing may change and no other tools work. Say what you would do instead.';

/** How an agent runs in a test chat: from its saved text, and only reading. */
export const describeTrial = (agent: AgentSchema, skills: string) => {
  const { tools: chosen, denied, maxTurns } = readAgent(agent.source);
  const web = WEB.filter((tool) => chosen?.includes(tool) ?? true);
  const tools = [...ALWAYS, ...web].filter((tool) => !denied.includes(tool));
  const { mcpServers: _, ...definition } = toDefinition(agent, skills, []);

  const guard: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    if (tools.includes(input.tool_name)) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: ONLY_READS,
      },
    };
  };

  const options: Options = {
    agent: agent.name,
    agents: { [agent.name]: { ...definition, tools } },
    tools,
    ...(agent.model !== 'inherit' && { model: agent.model }),
    ...(agent.effort && { effort: agent.effort }),
    maxTurns: maxTurns ?? MOST_TURNS,
    strictMcpConfig: true,
    persistSession: false,
  };
  return { options, guard };
};
