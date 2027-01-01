const ICONS = {
  you: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5',
  board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v12h-4z',
  talk: 'M4 5h16v11H10l-4 4v-4H4z',
  chats: 'M3 4h13v9H9l-3 3v-3H3zM19 9h2v8h-2v3l-3-3h-5',
  send: 'M12 19V5M6 11l6-6 6 6',
  pause: 'M9 6v12M15 6v12',
  resume: 'M8 5l11 7-11 7z',
  back: 'M15 5l-7 7 7 7',
};

export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg viewBox='0 0 24 24' aria-hidden='true'>
    <path d={ICONS[name]} />
  </svg>
);
