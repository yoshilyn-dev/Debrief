export const USAGE_MAKERS = [
  { id: 'claude', name: 'Claude' },
  { id: 'gemini', name: 'Gemini' },
] as const;
export type UsageMaker = (typeof USAGE_MAKERS)[number];
