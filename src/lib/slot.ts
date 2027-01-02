import type { Artwork, ArtworkPicture } from "./types";

/** Most extra pictures one frame can hold, besides the main one and the "show when hovered" one. */
export const MAX_EXTRA_PICTURES = 7;

/**
 * One picture of a painting's slot, shaped like an artwork so it can be framed, measured and
 * enlarged by the same code as any painting. It keeps the painting's title, address and frame.
 */
function asArtwork(art: Artwork, picture: ArtworkPicture, alt: string): Artwork {
  const { id, ...files } = picture;
  return { ...art, ...files, id: `${art.id}:${id}`, alt_text: alt };
}

export interface SlotPictures {
  /** The main picture first, then the others, in the order they take turns. */
  rotation: Artwork[];
  /** Shown only while the mouse is over the painting. */
  hover: Artwork | null;
  /** Everything in the slot, as shown in the viewing room. */
  all: Artwork[];
}

/** Every picture hanging in a painting's slot. Works before the picture_slots migration is run, too. */
export function slotPictures(art: Artwork): SlotPictures {
  if (art.placeholder) return { rotation: [art], hover: null, all: [art] };
  const extras = Array.isArray(art.extra_images) ? art.extra_images : [];
  const rotation = [art, ...extras.map((p, i) => asArtwork(art, p, `${art.title}, picture ${i + 2}`))];
  const hover = art.hover_image ? asArtwork(art, art.hover_image, `${art.title}, another view`) : null;
  return { rotation, hover, all: hover ? [...rotation, hover] : rotation };
}
