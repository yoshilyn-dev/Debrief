import { useEffect, useState } from 'react';

const QUIET_FOR = 350;

/** The value once you stop typing. */
export const useSettled = (value: string): string => {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), QUIET_FOR);
    return () => clearTimeout(timer);
  }, [value]);

  return settled;
};
