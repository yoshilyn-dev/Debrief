import { describe, expect, it } from 'vitest';

import { offerModels } from './offerModels';

import type { ModelSchema, RequestResult } from '~shared/contract';

const model = (id: string, maker: ModelSchema['maker']): ModelSchema => ({
  ...{ id, name: id, about: '', efforts: [], maker },
});
const sonnet = model('sonnet', 'claude');
const fake = model('antigravity/Fake', 'antigravity');
const start = { model: fake.id, effort: 'medium' } as const;
const claude = { model: 'sonnet', effort: 'medium' } as const;
const all: RequestResult['models'] = {
  ...{ models: [sonnet, fake], start, usual: fake.id },
  starts: { claude, antigravity: start },
};

describe('offerModels', () => {
  it('gives a new chat everything, and the default', () => {
    expect(offerModels(all)).toEqual({ models: [sonnet, fake], start });
  });
  it('gives an open chat only what its maker has', () => {
    expect(offerModels(all, 'claude')).toEqual({
      ...{ models: [sonnet], start: claude },
    });
  });
  it('has no start for an old Claude chat without Claude', () => {
    const starts = { claude: null, antigravity: start };
    const only = { ...all, models: [fake], starts };
    expect(offerModels(only, 'claude')).toEqual({ models: [], start: null });
  });
  it('has no start once Antigravity is off', () => {
    const starts = { claude, antigravity: null };
    const off = { ...all, models: [sonnet], starts };
    expect(offerModels(off, 'antigravity')).toEqual({
      ...{ models: [], start: null },
    });
  });
});
