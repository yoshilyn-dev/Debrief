import {
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const FAR_ENOUGH = 5;
const EDGE = 40;
/** In pixels per millisecond. */
const SCROLL_SPEED = 0.6;

/** An agent goes on a step, or off it on the shelf. A skill goes on an agent. */
export type Card =
  | { kind: 'agent'; agent: string; from: string | null; onShelf?: true }
  | { kind: 'skill'; skill: string };
type Point = { x: number; y: number };
type Drag = {
  card: Card;
  element: Element;
  width: number;
  /** Where the card is that you took it from. */
  home: Point;
  start: Point;
  at: Point;
  over: string | null;
  moving: boolean;
};
type Held = Pick<Drag, 'card' | 'over' | 'width'>;

const findTarget = (card: Card, { x, y }: Point) => {
  const under = document.elementFromPoint(x, y);
  if (card.kind === 'skill') {
    const agent = under?.closest<HTMLElement>('[data-agent-card]');
    return agent?.dataset.agentCard ?? null;
  }
  const step = under?.closest<HTMLElement>('[data-step]')?.dataset.step ?? null;
  // From the shelf back to the shelf is no change.
  return step === '' && card.onShelf ? null : step;
};

const scrollAlong = ({ element, at: { x, y } }: Drag, by: number) => {
  const box = element.closest('.team')?.querySelector('.team-scroll');
  const steps = box?.querySelector('.team-steps');
  if (!box || !steps) return;
  const { left, right, top, bottom } = box.getBoundingClientRect();
  if (y < top || y > bottom) return;
  if (x > right - EDGE) steps.scrollBy(by, 0);
  if (x < left + EDGE) steps.scrollBy(-by, 0);
  if (y > bottom - EDGE) box.scrollBy(0, by);
  if (y < top + EDGE) box.scrollBy(0, -by);
};

/** The click right after a drag, if there is one, belongs to the drag. */
const swallowClick = () => {
  const swallow = (click: Event) => click.stopPropagation();
  addEventListener('click', swallow, true);
  setTimeout(() => removeEventListener('click', swallow, true));
};

/** `onDrop` says whether something changed. If not, the card flies back. */
export const useDrag = (onDrop: (card: Card, target: string) => boolean) => {
  const drag = useRef<Drag | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const isHeld = held !== null;

  const place = () => {
    if (!drag.current || !ghost.current) return;
    const { home, start, at } = drag.current;
    const x = home.x + at.x - start.x;
    const y = home.y + at.y - start.y;
    ghost.current.style.transform = `translate(${x}px, ${y}px)`;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: the copy is there from now on
  useLayoutEffect(place, [isHeld]);

  const look = (now: Drag) => {
    const { card, at, width } = now;
    const over = findTarget(card, at);
    if (!now.moving || over !== now.over) setHeld({ card, over, width });
    drag.current = { ...now, over, moving: true };
  };
  // Also while the mouse is still, so you can wait at an edge.
  useEffect(() => {
    if (!isHeld) return;
    let last: number | null = null;
    const scroll = (time: number) => {
      const now = drag.current;
      if (now?.moving) {
        scrollAlong(now, (time - (last ?? time)) * SCROLL_SPEED);
        look(now);
      }
      last = time;
      frame = requestAnimationFrame(scroll);
    };
    let frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  });

  const goHome = ({ home }: Drag) => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!ghost.current || still) return setHeld(null);
    const transform = `translate(${home.x}px, ${home.y}px)`;
    const flight = ghost.current.animate([{}, { transform }], {
      duration: 220,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'forwards',
    });
    flight.onfinish = () => drag.current || setHeld(null);
  };

  useEffect(() => {
    if (!isHeld) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !drag.current) return;
      event.stopPropagation();
      goHome(drag.current);
      drag.current = null;
    };
    addEventListener('keydown', cancel, true);
    return () => removeEventListener('keydown', cancel, true);
  });

  const start = (card: Card, event: PointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    // The menu of a picker is not in the card, but React sends its events here.
    const isOnCard = event.currentTarget.contains(target);
    if (event.button || !isOnCard || target.closest('.picker')) return;
    // At once, because a fast mouse is gone before the first move.
    event.currentTarget.setPointerCapture(event.pointerId);
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    const at = { x: event.clientX, y: event.clientY };
    setHeld(null);
    drag.current = {
      ...{ card, element: event.currentTarget, width },
      ...{ home: { x: left, y: top }, start: at, at },
      over: null,
      moving: false,
    };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (!now) return;
    const at = { x: event.clientX, y: event.clientY };
    const far = Math.hypot(at.x - now.start.x, at.y - now.start.y);
    if (!now.moving && far < FAR_ENOUGH) return;
    look({ ...now, at });
    place();
  };
  const end = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    drag.current = null;
    if (!now?.moving) return;
    swallowClick();
    const { card, over } = now;
    const isUp = event.type === 'pointerup' && over !== null;
    if (isUp && onDrop(card, over)) setHeld(null);
    else goHome(now);
  };

  const follow = (card: Card) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => start(card, event),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  });
  return { held, ghost, follow };
};
