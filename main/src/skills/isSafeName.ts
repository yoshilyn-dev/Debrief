const FORBIDDEN = /[<>:"|?*/\\\p{Cc}]|[. ]$/u;
/** Windows keeps these for devices, also with an extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(\..*)?$/i;

/** One folder name that stays one, so it cannot lead anywhere else. */
export const isSafeName = (name: string): boolean =>
  !!name && !FORBIDDEN.test(name) && !RESERVED.test(name);
