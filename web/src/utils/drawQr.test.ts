import { describe, expect, it } from 'vitest';

import { drawQr } from './drawQr';

describe('drawQr', () => {
  const { size, path } = drawQr('https://my-pc.example.ts.net:8443/#code');
  const isDark = (x: number, y: number) => path.includes(`M${x} ${y}h`);

  it('has a size that fits a QR code', () => {
    expect((size - 17) % 4).toBe(0);
  });
  it('draws the three corners that a camera looks for', () => {
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ] as const) {
      expect([
        isDark(x, y),
        isDark(x + 1, y + 1),
        isDark(x + 3, y + 3),
      ]).toEqual([true, false, true]);
    }
    expect(isDark(size - 1, size - 1) && isDark(size - 4, size - 4)).toBe(
      false
    );
  });
  it('is another drawing for another code', () => {
    expect(drawQr('https://my-pc.example.ts.net:8443/#other').path).not.toBe(
      path
    );
  });
});
