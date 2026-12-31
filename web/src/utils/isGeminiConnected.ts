import type { RequestResult } from '~shared/contract';

export const isGeminiConnected = (
  account: RequestResult['geminiAccount'] | undefined
): boolean => Boolean(account?.isSignedIn && account.isOn);
