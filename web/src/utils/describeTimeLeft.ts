export const describeTimeLeft = (left: number): string => {
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const rest = String(seconds % 60).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${rest} left`;
};
