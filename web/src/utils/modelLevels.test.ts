import { describe, expect, it } from 'vitest';

import { findGroup, fitVariant, readLevels } from './modelLevels';

import type { ModelSchema } from '~shared/contract';

const google = (name: string): ModelSchema => ({
  ...{ id: `antigravity/${name}`, name, about: '', efforts: [] },
  maker: 'antigravity',
});
const claude = (name: string): ModelSchema => ({
  ...{ id: name, name, about: '', maker: 'claude' },
  efforts: ['low', 'high'],
});
const HIGH = 'antigravity/Gemini 4 Hydrogen (High)';
const LOW = 'antigravity/Gemini 4 Hydrogen (low)';
const models = [
  ...[claude('Opus (High)'), claude('Opus (Low)')],
  google('Gemini 4 Hydrogen (High)'),
  google('Gemini 4 Hydrogen (Medium)'),
  google('Gemini 4 Hydrogen (low)'),
  ...[google('Fake (Thinking)'), google('Fake (High)'), google('Plain')],
];

describe('modelLevels', () => {
  it('makes one model of its levels, from low to high', () => {
    const now = readLevels(models, { model: HIGH, effort: 'low' });
    expect(findGroup(models, HIGH)?.name).toBe('Gemini 4 Hydrogen');
    expect(now.levels).toEqual(['low', 'medium', 'high']);
    expect(now.level).toBe('high');
    expect(now.change('low')).toEqual({ model: LOW });
  });
  it('knows the extra high level as Google writes it', () => {
    const low = 'antigravity/Gemini Hydrogen (Low)';
    const xhigh = 'antigravity/Gemini Hydrogen (XHigh)';
    const hydrogen = [
      google('Gemini Hydrogen (XHigh)'),
      google('Gemini Hydrogen (Low)'),
    ];
    const now = readLevels(hydrogen, { model: xhigh, effort: null });
    expect(now).toMatchObject({ levels: ['low', 'xhigh'], level: 'xhigh' });
    expect(now.change('low')).toEqual({ model: low });
    const lower = readLevels(hydrogen, { model: low, effort: null });
    expect(lower.change('xhigh')).toEqual({ model: xhigh });
  });
  it.each([
    'antigravity/Fake (Thinking)',
    'antigravity/Fake (High)',
    'antigravity/Plain',
    'Opus (High)',
    'gone',
  ])('leaves %s alone', (id) => {
    expect(findGroup(models, id)).toBeNull();
  });
  it('has no level for a model without levels', () => {
    const plain = { model: 'antigravity/Plain', effort: 'high' } as const;
    expect(readLevels(models, plain)).toMatchObject({
      ...{ levels: [], level: null },
    });
  });
  it('changes the effort of a Claude model', () => {
    const now = readLevels(models, { model: 'Opus (High)', effort: 'low' });
    expect(now).toMatchObject({ levels: ['low', 'high'], level: 'low' });
    expect(now.change('high')).toEqual({ effort: 'high' });
  });
  it('takes the nearest lower level, or else the lowest', () => {
    const variants = (['medium', 'high'] as const).map((level) => ({
      ...{ id: level, level },
    }));
    expect(fitVariant(variants, 'max')?.id).toBe('high');
    expect(fitVariant(variants, 'low')?.id).toBe('medium');
    expect(fitVariant(variants, null)?.id).toBe('medium');
  });
});
