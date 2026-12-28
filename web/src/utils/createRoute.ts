import type { FlowSchema, RouteSchema } from '~shared/board';
import { draftRoute } from '~shared/routes/draftRoute';
import { toSlug } from '~shared/toSlug';

export type Draft = Parameters<typeof draftRoute>[0];

const TEXTS: Record<Draft, { name: string; about: string }> = {
  feature: { name: 'Full team', about: 'New things and bigger changes' },
  quick: {
    name: 'Builder and reviewer',
    about: 'Small changes where it is clear what to do',
  },
  question: {
    name: 'Research',
    about: 'Questions about the project. Nothing gets changed',
  },
  empty: { name: 'My workflow', about: '' },
};

/** A second one of the same kind gets a number, so you can tell them apart. */
export const createRoute = (
  draft: Draft,
  flow: Pick<FlowSchema, 'steps' | 'routes'>
): RouteSchema => {
  const { name: usual, about } = TEXTS[draft];
  const taken = new Set(flow.routes.map(({ name }) => name));
  let name = usual;
  for (let i = 2; taken.has(name); i += 1) name = `${usual} ${i}`;
  const ids = flow.routes.map(({ id }) => id);
  return { ...draftRoute(draft, flow), id: toSlug(name, ids), name, about };
};
