export const USAGE_MAKERS = [
  { id: 'claude', maker: 'claude', name: 'Claude' },
  { id: 'gemini', maker: 'antigravity', name: 'Gemini' },
] as const;
export type UsageMaker = (typeof USAGE_MAKERS)[number];
