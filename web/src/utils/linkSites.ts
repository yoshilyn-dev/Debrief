import { splitLinks } from './splitLinks';

type Piece = { text: string; href: string | null };

/** Such as `tailscale.com/download`. Without a path it could be a file name. */
const SITE =
  /((?<![\w./\\@:-])(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?\/(?:[^\s"'<>()[\]]*[^\s"'<>()[\].,;:!?])?)/i;

/** Finds full addresses, and the ones where `https://` was left out. */
export const linkSites = (text: string): Piece[] =>
  splitLinks(text)
    .flatMap((part, index): Piece[] =>
      index % 2
        ? [{ text: part, href: part }]
        : part.split(SITE).map((piece, place) => ({
            text: piece,
            href: place % 2 ? `https://${piece}` : null,
          }))
    )
    .filter((piece) => piece.text);
