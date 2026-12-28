/** `project man` finds `project-manager`. */
export const filterNames = (names: string[], text: string): string[] => {
  const plain = (one: string) => one.toLowerCase().replace(/[\s_-]+/g, ' ');
  const wanted = plain(text).trim();
  return names.filter((name) => plain(name).includes(wanted));
};
