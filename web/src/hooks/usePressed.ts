import { useEffect } from 'react';

const TAPPABLE = 'a, button, select, .option, .phone-field, input';
/** A quick tap would be over before you see it. */
const SHOWN_FOR = 120;

/** A phone waits with `:active` until it knows that you don't scroll. */
export const usePressed = () => {
  useEffect(() => {
    let pressed: Element | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const release = () => {
      clearTimeout(timer);
      pressed?.removeAttribute('data-pressed');
      pressed = null;
    };
    const press = ({ target }: PointerEvent) => {
      release();
      if (!(target instanceof Element) || target.closest(':disabled')) return;
      pressed = target.closest('.option') ?? target.closest(TAPPABLE);
      pressed?.setAttribute('data-pressed', '');
    };
    const lift = () => {
      clearTimeout(timer);
      timer = setTimeout(release, SHOWN_FOR);
    };

    document.addEventListener('pointerdown', press);
    document.addEventListener('pointerup', lift);
    document.addEventListener('pointercancel', release);
    return () => {
      release();
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerup', lift);
      document.removeEventListener('pointercancel', release);
    };
  }, []);
};
