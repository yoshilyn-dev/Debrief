import { describe, expect, it } from 'vitest';

import { listModelOptions } from './listModelOptions';

import type { ModelSchema } from '~shared/contract';

const model = (id: string, maker: ModelSchema['maker']): ModelSchema => ({
  ...{ id, name: id, about: '', efforts: [], maker },
});
const claude = [model('sonnet', 'claude'), model('opus', 'claude')];
const google = [model('antigravity/A', 'antigravity')];

const readTitles = (models: ModelSchema[]) =>
  listModelOptions(models, null, null).map((option) =>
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

  const levels = ['High', 'Medium', 'Low'].map((level) =>
    model(`Gemini 4 Hydrogen (${level})`, 'antigravity')
  );
  const read = (...now: [string | null, 'low' | 'high' | 'max' | null]) =>
    listModelOptions([...claude, ...levels], ...now).map(
      ({ value, name }) => [value, name] as const
    );
  const NAME = 'Gemini 4 Hydrogen';

  it('has a model with levels once, on its saved level', () => {
    const saved = 'Gemini 4 Hydrogen (Low)';
    expect(read(saved, 'high')).toEqual([
      ['sonnet', 'sonnet'],
      ['opus', 'opus'],
      [saved, NAME],
    ]);
  });
  it('has a model on extra high in the same row', () => {
    const saved = 'Gemini Hydrogen (XHigh)';
    const hydrogen = ['Gemini Hydrogen (Low)', saved].map((id) =>
      model(id, 'antigravity')
    );
    const options = listModelOptions(hydrogen, saved, null);
    expect(options.map(({ value, name }) => [value, name])).toEqual([
      [saved, 'Gemini Hydrogen'],
    ]);
  });
  it('takes the level of now, or else the middle one', () => {
    expect(read('opus', 'low').at(-1)).toEqual([`${NAME} (Low)`, NAME]);
    expect(read('opus', 'max').at(-1)).toEqual([`${NAME} (High)`, NAME]);
    expect(read(null, null).at(-1)).toEqual([`${NAME} (Medium)`, NAME]);
  });
});
