import {
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const FAR_ENOUGH = 5;
const EDGE = 40;

/** An agent goes on a step, or beside all of them. A skill goes on an agent. */
export type Card =
  | { kind: 'agent'; agent: string; from: string | null }
  | { kind: 'skill'; skill: string };
type Point = { x: number; y: number };
type Drag = {
  card: Card;
  width: number;
  /** Where the card is that you took it from. */
  home: Point;
  start: Point;
  at: Point;
  over: string | null;
  moving: boolean;
};
type Held = Pick<Drag, 'card' | 'over' | 'width'>;

const findTarget = ({ kind }: Card, { x, y }: Point) => {
  const under = document.elementFromPoint(x, y);
  return kind === 'agent'
    ? under?.closest<HTMLElement>('[data-step]')?.dataset.step
    : under?.closest<HTMLElement>('[data-agent-card]')?.dataset.agentCard;
};

const scrollAlong = (card: Element, { x, y }: Point) => {
  const box = card.closest('.team')?.querySelector('.team-scroll');
  const steps = box?.querySelector('.team-steps');
  if (!box || !steps) return;
  const { left, right, top, bottom } = box.getBoundingClientRect();
  if (y < top || y > bottom) return;
  if (x > right - EDGE) steps.scrollBy(EDGE / 3, 0);
  if (x < left + EDGE) steps.scrollBy(-EDGE / 3, 0);
  if (y > bottom - EDGE) box.scrollBy(0, EDGE / 3);
  if (y < top + EDGE) box.scrollBy(0, -EDGE / 3);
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
      ...{ card, width, home: { x: left, y: top }, start: at, at },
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
    scrollAlong(event.currentTarget, at);
    const { card, width } = now;
    const over = findTarget(card, at) ?? null;
    if (!now.moving || over !== now.over) setHeld({ card, over, width });
    drag.current = { ...now, at, over, moving: true };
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
