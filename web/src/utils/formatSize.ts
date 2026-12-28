const STEP = 1024;

export const formatSize = (bytes: number): string => {
  if (bytes < STEP) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  const kilobytes = Math.round(bytes / STEP);
  if (kilobytes < STEP) return `${kilobytes} KB`;
  return `${Number((bytes / STEP / STEP).toFixed(1))} MB`;
};
