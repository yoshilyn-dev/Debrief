import { expect, it } from 'vitest';

import { pickServers } from './pickServers';

it('gives only the names of servers from you or the project', () => {
  const secret = { config: { command: 'x', env: { KEY: 'abc' } }, error: 'k' };
  const all = [
    { name: 'web', source: 'project', scope: 'project', ...secret },
    { name: 'files', source: 'local', ...secret },
    { name: 'mine', scope: 'user', ...secret },
    { name: 'mine', source: 'project' },
    { name: 'claude.ai Gmail', source: 'claudeai', scope: 'claudeai' },
    { name: 'added', source: 'plugin', scope: 'user' },
    { name: 'app', source: 'sdk' },
    { name: 'https://key@example.com', source: 'user' },
    { name: 'nowhere' },
  ];
  expect(pickServers(all)).toEqual(['files', 'mine', 'web']);
});
