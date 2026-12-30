import { readAgent } from '~shared/agents/readAgent';
import type { AgentSchema } from '~shared/board';

const SKILLS =
  'These are your skills, already loaded. Follow them in all you do here. Where they differ from your job above, your job wins.';

/** What Claude Code gets to run an agent, from its saved text. */
export const toDefinition = (
  { source, description }: AgentSchema,
  skills: string,
  own: string[]
) => {
  const { job, reads, tools, denied, servers } = readAgent(source);
  const files = reads.map((path) => `- ${path}`).join('\n');
  return {
    description,
    prompt: [
      job,
      skills && `${SKILLS}\n\n${skills}`,
      files && `Read first:\n${files}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    ...(tools && { tools: [...tools, 'AskUserQuestion', ...own] }),
    ...(denied.length && { disallowedTools: denied }),
    ...(servers.length && { mcpServers: servers }),
  };
};
