import { describe, expect, it } from 'vitest';

import { createRoute, type Draft } from './createRoute';

import type { RouteSchema } from '~shared/board';
import { USUAL_STEPS as steps } from '~shared/steps';

const add = (routes: RouteSchema[], draft: Draft = 'empty') => [
  ...routes,
  createRoute(draft, { steps, routes }),
];

describe('createRoute', () => {
  it('gives a second one a number', () => {
    const routes = add(add(add([])));
    expect(routes.map(({ name }) => name)).toEqual([
      ...['My workflow', 'My workflow 2', 'My workflow 3'],
    ]);
    expect(routes.map(({ id }) => id)).toEqual([
      ...['my-workflow', 'my-workflow-2', 'my-workflow-3'],
    ]);
  });
  it('names each one after what you chose', () => {
    const routes = add(add(add([], 'feature'), 'quick'), 'question');
    expect(routes.map(({ id, name }) => [id, name])).toEqual([
      ['full-team', 'Full team'],
      ['builder-and-reviewer', 'Builder and reviewer'],
      ['research', 'Research'],
    ]);
    expect(routes.every(({ about }) => about)).toBe(true);
  });
});
