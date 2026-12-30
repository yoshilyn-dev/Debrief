import { joinWords } from './joinWords';

import type { RouteSchema } from '~shared/board';

type Route = Pick<RouteSchema, 'name' | 'blocks'>;

/** Which workflows you change when you archive this agent. */
export const describeUse = (routes: Route[], agent: string): string => {
  const names = routes
    .filter(({ blocks }) => blocks.some((block) => block.agent === agent))
    .map(({ name }) => name);
  if (!names.length) return 'No workflow uses it.';
  return names.length === 1
    ? `The workflow ${names[0]} uses it.`
    : `The workflows ${joinWords(names)} use it.`;
};
