import type { z } from 'zod';

/** Undefined when it is no JSON, or not in this form. */
export const readJson = <T>(schema: z.ZodType<T>, text: string) => {
  try {
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
};
