import { describe, expect, it } from 'vitest';

import { listModelOptions } from './listModelOptions';

import type { ModelSchema } from '~shared/contract';

const model = (id: string, maker: ModelSchema['maker']): ModelSchema => ({
  ...{ id, name: id, about: '', efforts: [], maker },
});
const claude = [model('sonnet', 'claude'), model('opus', 'claude')];
const google = [model('antigravity/A', 'antigravity')];

const readTitles = (models: ModelSchema[]) =>
  listModelOptions(models).map((option) =>
    'title' in option ? option.title : ''
  );

describe('listModelOptions', () => {
  it('has a heading above the first model of each maker', () => {
    expect(readTitles([...claude, ...google])).toEqual([
      ...['Claude', '', 'Antigravity'],
    ]);
  });
  it('has no heading when all are from one maker', () => {
    expect(readTitles(claude)).toEqual(['', '']);
  });
});
