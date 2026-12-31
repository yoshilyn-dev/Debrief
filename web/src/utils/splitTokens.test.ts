import { expect, it } from 'vitest';

import { splitTokens } from './splitTokens';

const day = {
  day: '2026-12-25',
  tokens: 10,
  projects: { shop: 6, blog: 2 },
  gemini: { tokens: 5, projects: { shop: 4 } },
};

it('splits a whole day', () => {
  expect(splitTokens(day)).toEqual({ claude: 5, gemini: 5 });
});

it.each([
  ['shop', { claude: 2, gemini: 4 }],
  ['blog', { claude: 2, gemini: 0 }],
  ['web', { claude: 0, gemini: 0 }],
])('splits the part of %s', (project, parts) => {
  expect(splitTokens(day, project)).toEqual(parts);
});
