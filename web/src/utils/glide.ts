import { createArc } from './createArc';

export type Places = Map<string, DOMRect>;

const SLIDE = { duration: 800, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
export const JUMP_TAKES = 700;

const findAll = (box: HTMLElement, selector: string) => [
  ...box.querySelectorAll<HTMLElement>(selector),
];

export const findPlaces = (box: HTMLElement): Places =>
  new Map(
    findAll(box, '[data-key]').map((element) => [
      element.dataset.key ?? '',
      element.getBoundingClientRect(),
    ])
  );

const measureAway = (element: HTMLElement, before: DOMRect) => {
  const now = element.getBoundingClientRect();
  return { x: before.left - now.left, y: before.top - now.top };
};
const isAway = ({ x, y }: { x: number; y: number }) =>
  Math.abs(x) > 1 || Math.abs(y) > 1;

/** Added to a slide that still goes on, so that one never stops or jumps. */
const move = (element: HTMLElement, points: string[], timing: object) =>
  element.animate(
    points.map((transform) => ({ transform })),
    {
      ...timing,
      composite: element.getAnimations().length ? 'add' : 'replace',
    }
  );

export const glide = (box: HTMLElement, before: Places) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const moved = new Set<Element>();
  for (const ticket of findAll(box, '.ticket')) {
    const was = before.get(ticket.dataset.key ?? '');
    const row = ticket.parentElement;
    if (!row) continue;
    if (!was) {
      // Wider than the card, or it would cut what sticks out of it.
      row.animate(
        [{ clipPath: 'inset(-50px -50px 100%)' }, { clipPath: 'inset(-50px)' }],
        { duration: 420, easing: SLIDE.easing }
      );
      continue;
    }
    const away = measureAway(ticket, was);
    if (!isAway(away)) continue;
    moved.add(row);
    move(row, [`translate(${away.x}px, ${away.y}px)`, 'none'], SLIDE);
  }

  // After the tickets, because an agent rides along on the one it stands on.
  for (const pal of findAll(box, '.pal')) {
    const was = before.get(pal.dataset.key ?? '');
    const away = was && measureAway(pal, was);
    const row = pal.closest('.slot');
    // The text above it can change too, and that is no reason to jump.
    if (!away || !isAway(away) || !row || !moved.has(row)) continue;
    move(pal, createArc(away.x, away.y), { duration: JUMP_TAKES });
    row.animate([{ zIndex: 5 }, { zIndex: 5 }], { duration: JUMP_TAKES });
  }
};
