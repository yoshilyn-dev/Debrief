/** `folder` is inside `project` and always has `/` between its parts. */
export const joinFolder = (project: string, folder: string): string => {
  if (!folder) return project;
  const mark = project.includes('\\') ? '\\' : '/';
  const start = project.endsWith(mark) ? project : project + mark;
  return start + folder.replaceAll('/', mark);
};
