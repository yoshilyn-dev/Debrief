import { describe, expect, it } from 'vitest';

import { nameModel } from './nameModel';

describe('nameModel', () => {
  it.each([
    ['claude-haiku-5-5', 'Haiku 5.5'],
    ['claude-opus-5', 'Opus 5'],
    ['claude-haiku-4-5-20251001', 'Haiku 4.5'],
    ['antigravity/Gemini 4 Argon (High)', 'Gemini 4 Argon (High)'],
    ['antigravity/gemini-helium-low', 'Gemini Helium (Low)'],
    ['antigravity/gemini-4-hydrogen-medium', 'Gemini 4 Hydrogen (Medium)'],
    ['antigravity/claude-sonnet-5-5-medium', 'Claude Sonnet 5.5 (Medium)'],
    ['antigravity/gemini-3.1-pro', 'Gemini 3.1 Pro'],
    ['something', 'Something'],
  ])('turns %s into %s', (id, name) => {
    expect(nameModel(id)).toBe(name);
  });
});
