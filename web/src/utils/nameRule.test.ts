import { describe, expect, it } from 'vitest';

import { nameRule } from './nameRule';

describe('nameRule', () => {
  it('leaves out the folder that all rules are in', () => {
    expect(nameRule('.claude/rules/backend.md')).toBe('backend.md');
    expect(nameRule('.claude/rules/web/forms.md')).toBe('web/forms.md');
    expect(nameRule('AGENTS.md')).toBe('AGENTS.md');
  });
});
