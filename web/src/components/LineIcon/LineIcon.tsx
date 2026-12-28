const PATHS = {
  cross: 'm2 2 8 8m0-8-8 8',
  tick: 'M1.5 6.5 4.5 9.5 10.5 2.5',
  person:
    'M6 1a2.4 2.4 0 1 0 0 4.8A2.4 2.4 0 0 0 6 1M1.5 11c.2-2.2 2-3.4 4.5-3.4s4.3 1.2 4.5 3.4',
};

export const LineIcon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox='0 0 12 12' aria-hidden='true'>
    <path d={PATHS[name]} />
  </svg>
);
