import { describe, expect, it } from 'vitest';

import { fitHow } from './fitHow';

import type { HowSchema } from '~shared/contract';

const offered: Parameters<typeof fitHow<HowSchema>>[1] = {
  models: [
    {
      ...{ id: 'haiku', name: 'Haiku 5.5', about: '', maker: 'claude' },
      efforts: ['low', 'medium'],
    },
  ],
  start: { model: 'haiku', effort: 'low' },
};

describe('fitHow', () => {
  it('starts with what the main process suggests', () => {
    expect(fitHow(null, offered)).toEqual(offered.start);
  });
  it('keeps the last choice and fits its effort', () => {
    expect(fitHow({ model: 'haiku', effort: 'max' }, offered)).toEqual({
      model: 'haiku',
      effort: 'medium',
    });
  });
  it('drops a model that is gone', () => {
    expect(fitHow({ model: 'old', effort: 'max' }, offered)).toEqual(
      offered.start
    );
  });
  it('has nothing without a model and a start', () => {
    const none = { models: [], start: null };
    expect(fitHow({ model: 'haiku', effort: 'low' }, none)).toBeNull();
  });
});
