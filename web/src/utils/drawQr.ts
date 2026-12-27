import createQr from 'qrcode-generator';

/** `path` fills the dark squares, on a field of `size` by `size`. */
export const drawQr = (text: string): { size: number; path: string } => {
  const qr = createQr(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const places = Array.from({ length: size }, (_, place) => place);
  const path = places
    .flatMap((y) =>
      places.filter((x) => qr.isDark(y, x)).map((x) => `M${x} ${y}h1v1h-1z`)
    )
    .join('');
  return { size, path };
};
