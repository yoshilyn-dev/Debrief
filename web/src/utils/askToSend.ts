import type { VisibilitySchema } from '~shared/contract';

/** What you say yes to when others may read the repo. */
export const askToSend = (visibility: VisibilitySchema): string =>
  visibility === 'public'
    ? 'This repo is public, so everybody can read what you send.'
    : "Debrief doesn't know if this repo is public, so others may be able to read what you send.";
