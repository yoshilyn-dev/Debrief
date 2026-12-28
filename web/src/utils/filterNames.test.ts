import { expect, it } from 'vitest';

import { filterNames } from './filterNames';

const names = ['project-manager', 'Reviewer', 'web_design'];

it('finds a name by any part of it, with or without dashes', () => {
  expect(filterNames(names, 'project man')).toEqual(['project-manager']);
  expect(filterNames(names, 'REV')).toEqual(['Reviewer']);
  expect(filterNames(names, 'web-d')).toEqual(['web_design']);
  expect(filterNames(names, 'x')).toEqual([]);
});
it('shows all of them while you typed nothing', () => {
  expect(filterNames(names, ' ')).toEqual(names);
});
